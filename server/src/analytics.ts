import type { Db } from './db.js';
import { QUOTA_COUNTED_SQL } from './limits.js';
import { PROFILES, type InstrumentId } from './searchProfiles.js';

/** 使用紀錄：訪客、搜尋、點擊（時間一律以 UTC 寫入） */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isVisitorId = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);

/** 使用紀錄裡的樂器（events.instrument）；只接受認得的值，其他一律當沒給 */
export const isInstrumentId = (v: unknown): v is InstrumentId =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(PROFILES, v);

export type ClientEventType = 'page_view' | 'video_select' | 'link_click';
export const CLIENT_EVENT_TYPES = new Set<ClientEventType>(['page_view', 'video_select', 'link_click']);

export interface SearchLog {
  visitorId?: string;
  userAgent?: string;
  query: string;
  /** 這次搜尋用的樂器設定（searchProfiles.ts） */
  instrument: InstrumentId;
  page: number;
  resultCount?: number;
  midiCount?: number;
  cached?: boolean;
  errorCode?: string;
  durationMs: number;
}

export interface ClientEvent {
  visitorId?: string;
  userAgent?: string;
  type: ClientEventType;
  /** 網站目前的樂器模式（前端只在進站事件帶） */
  instrument?: InstrumentId;
  videoId?: string;
  url?: string;
}

/** 驗證 IANA 時區名稱（例如 Asia/Taipei），不合法回 null */
export function normalizeTimeZone(tz: unknown): string | null {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return null;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: tz }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

export class Analytics {
  constructor(
    private db: Db,
    private retentionDays = 400,
  ) {}

  /** 使用者要求刪除自己的紀錄（隱私權政策承諾 7 天內，這裡是即時） */
  deleteVisitor(visitorId: string) {
    return this.db.exec(async (p) => {
      const e = await p.query(`DELETE FROM events WHERE visitor_id = $1`, [visitorId]);
      await p.query(`UPDATE reports SET visitor_id = NULL WHERE visitor_id = $1`, [visitorId]);
      const v = await p.query(`DELETE FROM visitors WHERE id = $1`, [visitorId]);
      return { events: e.rowCount ?? 0, visitor: (v.rowCount ?? 0) > 0 };
    });
  }

  /** 每天清除超過保存期限的使用紀錄；結案超過一年的檢舉清除聯絡方式 */
  startRetention(intervalMs = 24 * 60 * 60_000) {
    const run = () =>
      this.db.write(async (p) => {
        const e = await p.query(`DELETE FROM events WHERE created_at < now() - make_interval(days => $1)`, [
          this.retentionDays,
        ]);
        await p.query(`DELETE FROM visitors WHERE last_seen_at < now() - make_interval(days => $1)`, [this.retentionDays]);
        // YouTube API 政策：API 資料（影片 ID、說明中的連結）保存不得超過 30 天，
        // 所以使用紀錄超過 30 天後只保留事件種類與時間（仍可計算人數與次數）
        await p.query(
          `UPDATE events SET video_id = NULL, url = NULL
            WHERE (video_id IS NOT NULL OR url IS NOT NULL) AND created_at < now() - interval '30 days'`,
        );
        await p.query(
          `UPDATE reports SET contact = NULL WHERE contact IS NOT NULL AND resolved_at < now() - interval '365 days'`,
        );
        if (e.rowCount) console.info(`[retention] 已刪除 ${e.rowCount} 筆超過 ${this.retentionDays} 天的使用紀錄`);
      });
    setTimeout(run, 120_000).unref();
    setInterval(run, intervalMs).unref();
  }

  private async touchVisitor(pool: import('pg').Pool, visitorId: string | undefined, userAgent?: string) {
    if (!visitorId) return null;
    await pool.query(
      `INSERT INTO visitors (id, user_agent) VALUES ($1, $2)
       ON CONFLICT (id) DO UPDATE SET last_seen_at = now(), user_agent = EXCLUDED.user_agent`,
      [visitorId, userAgent?.slice(0, 300) ?? null],
    );
    return visitorId;
  }

  recordSearch(e: SearchLog) {
    this.db.write(async (pool) => {
      const vid = await this.touchVisitor(pool, e.visitorId, e.userAgent);
      await pool.query(
        `INSERT INTO events (visitor_id, type, query, instrument, page, result_count, midi_count, cached, error_code, duration_ms)
         VALUES ($1, 'search', $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          vid,
          e.query,
          e.instrument,
          e.page,
          e.resultCount ?? null,
          e.midiCount ?? null,
          e.cached ?? null,
          e.errorCode ?? null,
          e.durationMs,
        ],
      );
    });
  }

  recordClientEvent(e: ClientEvent) {
    this.db.write(async (pool) => {
      const vid = await this.touchVisitor(pool, e.visitorId, e.userAgent);
      // YouTube 政策：「為兒童打造」的影片必須關閉追蹤，所以不記錄與它相關的互動
      await pool.query(
        `INSERT INTO events (visitor_id, type, video_id, url, instrument)
         SELECT $1, $2, $3, $4, $5
          WHERE $3::text IS NULL OR NOT EXISTS (SELECT 1 FROM videos WHERE id = $3 AND made_for_kids)`,
        [vid, e.type, e.videoId ?? null, e.url ?? null, e.instrument ?? null],
      );
    });
  }

  /**
   * 統計報表。時間戳記以 UTC 回傳；「每日」的切日依 tz（預設 UTC），
   * 前端會帶使用者瀏覽器的時區進來。
   * instrument：熱門 / 沒有結果的關鍵字只看這個樂器的搜尋（null = 全部）；兩份清單都依「關鍵字 + 樂器」分組，
   * 加 instrument 欄位以前的舊紀錄 instrument 是 null。
   */
  stats(days: number, tz = 'UTC', instrument: InstrumentId | null = null) {
    return this.db.read(async (p) => {
      const [totals, daily, topQueries, zeroQueries, topVideos] = await Promise.all([
        p.query(
          `SELECT
             now() AS generated_at,
             (SELECT count(*) FROM visitors)::int AS visitors_all_time,
             (SELECT count(DISTINCT visitor_id) FROM events
               WHERE created_at >= date_trunc('day', now(), $1))::int AS visitors_today,
             (SELECT count(*) FROM events WHERE type = 'search'
               AND created_at >= date_trunc('day', now(), $1))::int AS searches_today,
             -- YouTube 配額在太平洋時間午夜重置，所以這個數字固定用太平洋時間切日；計算規則同 QuotaGuard
             (SELECT count(*) FROM events WHERE ${QUOTA_COUNTED_SQL}
               AND created_at >= date_trunc('day', now(), 'America/Los_Angeles'))::int AS youtube_search_calls_quota_day`,
          [tz],
        ),
        p.query(
          `SELECT to_char(date_trunc('day', created_at, $1) AT TIME ZONE $1, 'YYYY-MM-DD') AS date,
                  count(DISTINCT visitor_id)::int AS visitors,
                  count(*) FILTER (WHERE type = 'page_view')::int AS page_views,
                  count(*) FILTER (WHERE type = 'search')::int AS searches,
                  count(*) FILTER (WHERE type = 'video_select')::int AS video_selects,
                  count(*) FILTER (WHERE type = 'link_click')::int AS link_clicks
             FROM events
            WHERE created_at >= now() - make_interval(days => $2)
            GROUP BY 1 ORDER BY 1 DESC`,
          [tz, days],
        ),
        p.query(
          `SELECT lower(query) AS query, instrument, count(*)::int AS count, count(DISTINCT visitor_id)::int AS visitors,
                  max(created_at) AS last_searched_at
             FROM events WHERE type = 'search' AND page = 1 AND created_at >= now() - make_interval(days => $1)
              AND ($2::text IS NULL OR instrument = $2)
            GROUP BY 1, 2 ORDER BY 3 DESC, 1 LIMIT 20`,
          [days, instrument],
        ),
        p.query(
          `SELECT lower(query) AS query, instrument, count(*)::int AS count
             FROM events WHERE type = 'search' AND result_count = 0 AND created_at >= now() - make_interval(days => $1)
              AND ($2::text IS NULL OR instrument = $2)
            GROUP BY 1, 2 ORDER BY 3 DESC, 1 LIMIT 20`,
          [days, instrument],
        ),
        p.query(
          `SELECT e.video_id, v.title, count(*)::int AS selects
             FROM events e LEFT JOIN videos v ON v.id = e.video_id
            WHERE e.type = 'video_select' AND e.created_at >= now() - make_interval(days => $1)
            GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 20`,
          [days],
        ),
      ]);
      return {
        timezone: tz,
        days,
        instrument,
        totals: totals.rows[0],
        daily: daily.rows,
        topQueries: topQueries.rows,
        zeroResultQueries: zeroQueries.rows,
        topVideos: topVideos.rows,
      };
    });
  }
}
