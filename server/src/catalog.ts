import type pg from 'pg';
import type { FastifyBaseLogger } from 'fastify';
import type { Db } from './db.js';
import { buildQuery, fetchVideosByIds, PAGE_SIZE, sortRecommended, type SearchResponse, type VideoResult } from './youtube.js';
import { hanScriptVariants } from './hanFold.js';
import { queryTerms, scoreRelevance } from './relevance.js';

/**
 * 影片目錄：把搜尋結果存進 videos 表，供 Dashboard（精選、大家在看）使用。
 *
 * YouTube API Services 政策要求：未經授權的 API 資料不可保存超過 30 天而不更新。
 * 所以：
 *   - Dashboard 只顯示 30 天內更新過的資料
 *   - 定期刪除 30 天未更新的影片（精選除外）
 *   - 精選影片超過 7 天未更新會自動向 YouTube 重新抓取
 */

const RETENTION_DAYS = 30;
const FEATURED_REFRESH_DAYS = 7;
const DASHBOARD_LIMIT = 12;
const DASHBOARD_CACHE_MS = 60_000;

export interface DashboardVideo extends VideoResult {
  /** 精選備註（只有精選區塊有） */
  note?: string | null;
  /** 最近一次有人選這部影片的時間（UTC ISO） */
  lastSelectedAt?: string | null;
  selects?: number;
  linkClicks?: number;
}

export interface Dashboard {
  generatedAt: string;
  featured: DashboardVideo[];
  /** 近 7 天大家最常點開 / 點下載的影片 */
  trending: DashboardVideo[];
  /** 最近有人點開的影片 */
  recent: DashboardVideo[];
  /** 大家搜尋過、附 MIDI 連結的影片（依讚數） */
  searchedMidi: DashboardVideo[];
}

const VIDEO_COLUMNS = `
  v.id, v.title, v.channel_title, v.channel_id, v.thumbnail, v.published_at, v.duration,
  v.view_count, v.like_count, v.links, v.has_midi_link, v.has_download_link, v.mentions_midi,
  v.license_hint, v.youtube_cc, v.trusted_source, v.made_for_kids`;

/** 推薦順序（與 youtube.ts sortRecommended、web/src/sort.ts 相同，但 Dashboard 沒有搜尋相關度這一層）：授權明確 → 有 MIDI → 讚數 → 觀看數 */
const LICENSE_CLEAR = `(v.license_hint IS NOT NULL OR v.youtube_cc OR v.trusted_source)`;

// ---------- 站內搜尋（快取沒有時先查 videos 表，夠多就不打 YouTube） ----------

/**
 * 站內搜尋的回應用這個 nextPageToken 表示「下一步改問 YouTube 第一頁」。
 * 真正的 YouTube pageToken 只有英數字，不會跟它撞在一起。
 */
export const CATALOG_MORE_TOKEN = 'catalog:youtube';

/**
 * 站內搜尋只比對標題（videos 表沒有存影片說明），背後也沒有 YouTube 的排序，
 * 所以相關門檻比一般搜尋（0.5）嚴：至少 3/4 的關鍵詞要出現在標題裡。
 * 例：「告白氣球」拆成 告白/白氣/氣球，折成簡體後三個都要對上（「告白气球」也算）；「canon in d」要 canon 與 in 都在標題。
 */
export const CATALOG_RELEVANCE = 0.75;

/**
 * 至少要有幾部「相關且附 MIDI 連結」的影片（套用封鎖清單之後）才直接回傳站內結果。
 * 本站的搜尋結果預設開在「有 MIDI 連結」篩選，8 部大約是一個畫面；
 * 少於這個數量時，使用者很可能還得按「載入更多」，不如直接問 YouTube 拿 50 筆。
 */
export const CATALOG_MIN_MIDI = 8;

/** SQL 預篩最多取幾筆候選，再在程式裡算相關度（與 YouTube 結果用同一套 relevance.ts） */
const CATALOG_CANDIDATES = 400;

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * 預篩用的 LIKE 樣式。繁簡不同形的詞同時帶上原字與折合後的各種寫法，
 * 這樣「告白氣球」才查得到標題「告白气球」（反過來也行）。仍是有限個樣式，配上 30 天與 LIMIT。
 */
function likePatterns(terms: string[]): string[] {
  const seen = new Set<string>();
  const patterns: string[] = [];
  for (const term of terms) {
    for (const variant of hanScriptVariants(term)) {
      const pattern = `%${escapeLike(variant)}%`;
      if (seen.has(pattern)) continue;
      seen.add(pattern);
      patterns.push(pattern);
    }
  }
  return patterns;
}

/**
 * 從候選影片挑出站內搜尋結果；不夠門檻回傳 null（改問 YouTube）。
 * filter 是封鎖清單，門檻在過濾之後才算，避免被封鎖的影片讓結果看起來足夠。
 */
export function pickCatalogResults(
  input: string,
  candidates: VideoResult[],
  filter: (items: VideoResult[]) => VideoResult[] = (x) => x,
): Omit<SearchResponse, 'cached'> | null {
  const terms = queryTerms(input);
  if (terms.length === 0) return null;
  const relevant = candidates
    .map((v) => ({ ...v, ...scoreRelevance(terms, v.title, '') }))
    .filter((v) => (v.relevance ?? 0) >= CATALOG_RELEVANCE)
    .map((v) => ({ ...v, relevant: true }));
  const items = sortRecommended(filter(relevant)).slice(0, PAGE_SIZE);
  if (items.filter((v) => v.hasMidiLink).length < CATALOG_MIN_MIDI) return null;
  return { query: buildQuery(input), items, nextPageToken: CATALOG_MORE_TOKEN };
}

const num = (v: unknown) => (v == null ? null : Number(v));

function rowToVideo(r: any): DashboardVideo {
  return {
    id: r.id,
    title: r.title,
    channelTitle: r.channel_title ?? '',
    channelId: r.channel_id ?? '',
    publishedAt: r.published_at ? new Date(r.published_at).toISOString() : '',
    thumbnail: r.thumbnail ?? '',
    duration: r.duration,
    viewCount: num(r.view_count),
    likeCount: num(r.like_count),
    links: r.links ?? [],
    hasMidiLink: r.has_midi_link,
    hasDownloadLink: r.has_download_link,
    mentionsMidi: r.mentions_midi,
    licenseHint: r.license_hint ?? null,
    youtubeCreativeCommons: Boolean(r.youtube_cc),
    trustedSource: Boolean(r.trusted_source),
    madeForKids: Boolean(r.made_for_kids),
    ...(r.note !== undefined && { note: r.note }),
    ...(r.last_selected_at !== undefined && {
      lastSelectedAt: r.last_selected_at ? new Date(r.last_selected_at).toISOString() : null,
    }),
    ...(r.selects !== undefined && { selects: Number(r.selects) }),
    ...(r.link_clicks !== undefined && { linkClicks: Number(r.link_clicks) }),
  };
}

const empty = (): Dashboard => ({
  generatedAt: new Date().toISOString(),
  featured: [],
  trending: [],
  recent: [],
  searchedMidi: [],
});

async function upsert(pool: pg.Pool, items: VideoResult[]) {
  if (items.length === 0) return;
  await pool.query(
    `INSERT INTO videos (id, title, channel_title, channel_id, thumbnail, published_at, duration,
                         view_count, like_count, has_midi_link, has_download_link, mentions_midi, links,
                         license_hint, youtube_cc, trusted_source, made_for_kids)
     SELECT x.id, x.title, x."channelTitle", x."channelId", x.thumbnail, NULLIF(x."publishedAt", '')::timestamptz,
            x.duration, x."viewCount", x."likeCount", x."hasMidiLink", x."hasDownloadLink", x."mentionsMidi",
            COALESCE(x.links, '[]'::jsonb), x."licenseHint", COALESCE(x."youtubeCreativeCommons", false),
            COALESCE(x."trustedSource", false), COALESCE(x."madeForKids", false)
       FROM jsonb_to_recordset($1::jsonb) AS x(
            id text, title text, "channelTitle" text, "channelId" text, thumbnail text, "publishedAt" text,
            duration text, "viewCount" bigint, "likeCount" bigint, "hasMidiLink" boolean,
            "hasDownloadLink" boolean, "mentionsMidi" boolean, links jsonb,
            "licenseHint" text, "youtubeCreativeCommons" boolean, "trustedSource" boolean, "madeForKids" boolean)
     ON CONFLICT (id) DO UPDATE SET
       title = EXCLUDED.title, channel_title = EXCLUDED.channel_title, channel_id = EXCLUDED.channel_id,
       thumbnail = EXCLUDED.thumbnail, published_at = EXCLUDED.published_at, duration = EXCLUDED.duration,
       view_count = EXCLUDED.view_count, like_count = EXCLUDED.like_count, has_midi_link = EXCLUDED.has_midi_link,
       has_download_link = EXCLUDED.has_download_link, mentions_midi = EXCLUDED.mentions_midi,
       links = EXCLUDED.links, license_hint = EXCLUDED.license_hint, youtube_cc = EXCLUDED.youtube_cc,
       trusted_source = EXCLUDED.trusted_source, made_for_kids = EXCLUDED.made_for_kids, updated_at = now()`,
    [JSON.stringify(items)],
  );
}

export class Catalog {
  private dashboardCache: { at: number; value: Dashboard } | null = null;

  constructor(private db: Db, private log: FastifyBaseLogger, private apiKey?: string) {}

  /** 搜尋結果寫入 videos 表（fire-and-forget，不影響搜尋速度） */
  saveVideos(items: VideoResult[]) {
    this.db.write((pool) => upsert(pool, items));
  }

  /**
   * 站內搜尋：在 videos 表找標題含使用者關鍵詞的影片，夠多（見 pickCatalogResults）就回傳，否則 null。
   * - YouTube API 政策：只用 30 天內從 YouTube 更新過的資料（updated_at），精選影片也一樣
   * - 這裡回傳的資料不會再寫回 videos 或 search_cache，30 天的期限不會被重設
   * - 資料庫停用、掛掉或查詢逾時都回 null，由呼叫端改問 YouTube
   * - SQL 只用 LIKE 預篩（任一關鍵詞出現在標題）。漢字會同時比對原字與繁簡折合後的寫法，
   *   避免「告白氣球」在進 relevance 之前就被簡體標題濾掉；對上越多關鍵詞的排越前面
   *   （「let it go」的 %it% 會命中很多標題，不能讓它們把真正的結果擠出候選上限），
   *   相關度在程式裡用 relevance.ts 判斷；
   *   有 pg_trgm 索引時（migration 002）3 個字以上的關鍵詞可以走索引，沒有時就是掃表，videos 只留 30 天，資料量不大
   */
  async search(
    input: string,
    filter?: (items: VideoResult[]) => VideoResult[],
  ): Promise<Omit<SearchResponse, 'cached'> | null> {
    const terms = queryTerms(input);
    if (terms.length === 0 || !this.db.enabled) return null;
    const rows = await this.db.read(async (p) => {
      const r = await p.query({
        text: `SELECT ${VIDEO_COLUMNS}
                 FROM videos v
                WHERE v.updated_at >= now() - make_interval(days => ${RETENTION_DAYS})
                  AND lower(v.title) LIKE ANY($1::text[])
                ORDER BY (SELECT count(*) FROM unnest($1::text[]) AS t(p) WHERE lower(v.title) LIKE t.p) DESC,
                         v.has_midi_link DESC, v.like_count DESC NULLS LAST
                LIMIT $2`,
        values: [likePatterns(terms), CATALOG_CANDIDATES],
        query_timeout: 1500,
      } as any);
      return r.rows.map(rowToVideo);
    });
    if (!rows) return null;
    return pickCatalogResults(input, rows, filter);
  }

  /** 公開 Dashboard。資料庫停用或掛掉時回傳空清單 */
  async dashboard(): Promise<Dashboard> {
    if (this.dashboardCache && Date.now() - this.dashboardCache.at < DASHBOARD_CACHE_MS) {
      return this.dashboardCache.value;
    }
    const result = await this.db.read(async (p) => {
      const fresh = `v.updated_at >= now() - make_interval(days => ${RETENTION_DAYS})`;
      const [featured, trending, recent, searchedMidi] = await Promise.all([
        p.query(
          `SELECT ${VIDEO_COLUMNS}, f.note
             FROM featured_videos f JOIN videos v ON v.id = f.video_id
            WHERE ${fresh}
            ORDER BY f.sort_order, f.created_at DESC LIMIT $1`,
          [DASHBOARD_LIMIT],
        ),
        p.query(
          `SELECT ${VIDEO_COLUMNS},
                  count(*) FILTER (WHERE e.type = 'video_select') AS selects,
                  count(*) FILTER (WHERE e.type = 'link_click') AS link_clicks,
                  max(e.created_at) AS last_selected_at
             FROM events e JOIN videos v ON v.id = e.video_id
            WHERE e.type IN ('video_select', 'link_click')
              AND e.created_at >= now() - interval '7 days' AND ${fresh}
            GROUP BY v.id
            ORDER BY count(*) FILTER (WHERE e.type = 'video_select')
                     + 2 * count(*) FILTER (WHERE e.type = 'link_click') DESC,
                     ${LICENSE_CLEAR} DESC, v.has_midi_link DESC, v.like_count DESC NULLS LAST
            LIMIT $1`,
          [DASHBOARD_LIMIT],
        ),
        p.query(
          `SELECT ${VIDEO_COLUMNS}, max(e.created_at) AS last_selected_at
             FROM events e JOIN videos v ON v.id = e.video_id
            WHERE e.type = 'video_select' AND ${fresh}
            GROUP BY v.id
            ORDER BY max(e.created_at) DESC LIMIT $1`,
          [DASHBOARD_LIMIT],
        ),
        p.query(
          `SELECT ${VIDEO_COLUMNS}
             FROM videos v
            WHERE v.has_midi_link AND ${fresh}
            ORDER BY ${LICENSE_CLEAR} DESC, v.like_count DESC NULLS LAST, v.view_count DESC NULLS LAST
            LIMIT $1`,
          [DASHBOARD_LIMIT],
        ),
      ]);
      return {
        generatedAt: new Date().toISOString(),
        featured: featured.rows.map(rowToVideo),
        trending: trending.rows.map(rowToVideo),
        recent: recent.rows.map(rowToVideo),
        searchedMidi: searchedMidi.rows.map(rowToVideo),
      } satisfies Dashboard;
    });
    const value = result ?? empty();
    // 資料庫不可用時只快取 10 秒，恢復後能較快顯示
    this.dashboardCache = { at: result ? Date.now() : Date.now() - DASHBOARD_CACHE_MS + 10_000, value };
    return value;
  }

  invalidateDashboard() {
    this.dashboardCache = null;
  }

  // ---------- 精選管理 ----------

  async listFeatured() {
    return this.db.exec(async (p) => {
      const r = await p.query(
        `SELECT ${VIDEO_COLUMNS}, f.note, f.sort_order, f.created_at AS featured_at, v.updated_at
           FROM featured_videos f JOIN videos v ON v.id = f.video_id
          ORDER BY f.sort_order, f.created_at DESC`,
      );
      return r.rows.map((row) => ({
        ...rowToVideo(row),
        sortOrder: row.sort_order,
        featuredAt: new Date(row.featured_at).toISOString(),
        updatedAt: new Date(row.updated_at).toISOString(),
      }));
    });
  }

  /** 加入（或更新）精選。videos 表沒有這部影片時，向 YouTube 抓取（1 unit） */
  async addFeatured(videoId: string, note: string | null, sortOrder: number) {
    await this.db.exec(async (p) => {
      const exists = await p.query(
        `SELECT 1 FROM videos WHERE id = $1 AND updated_at >= now() - make_interval(days => ${FEATURED_REFRESH_DAYS})`,
        [videoId],
      );
      if (exists.rowCount === 0) {
        if (!this.apiKey) throw new Error('YOUTUBE_API_KEY_MISSING');
        const [video] = await fetchVideosByIds([videoId], this.apiKey);
        if (!video) throw new Error('VIDEO_NOT_FOUND');
        await upsert(p, [video]);
      }
      await p.query(
        `INSERT INTO featured_videos (video_id, note, sort_order) VALUES ($1, $2, $3)
         ON CONFLICT (video_id) DO UPDATE SET note = EXCLUDED.note, sort_order = EXCLUDED.sort_order`,
        [videoId, note, sortOrder],
      );
    });
    this.invalidateDashboard();
  }

  async removeFeatured(videoId: string): Promise<boolean> {
    const removed = await this.db.exec(async (p) => {
      const r = await p.query(`DELETE FROM featured_videos WHERE video_id = $1`, [videoId]);
      return (r.rowCount ?? 0) > 0;
    });
    this.invalidateDashboard();
    return removed;
  }

  // ---------- 定期維護 ----------

  /** 刪除過期資料、更新精選影片。啟動後每 6 小時跑一次 */
  startMaintenance(intervalMs = 6 * 60 * 60_000) {
    const run = () => void this.maintain();
    setTimeout(run, 30_000).unref();
    setInterval(run, intervalMs).unref();
  }

  private async maintain() {
    const stale = await this.db.read(async (p) => {
      const del = await p.query(
        `DELETE FROM videos v
          WHERE v.updated_at < now() - make_interval(days => ${RETENTION_DAYS})
            AND NOT EXISTS (SELECT 1 FROM featured_videos f WHERE f.video_id = v.id)`,
      );
      if (del.rowCount) this.log.info(`[catalog] 已刪除 ${del.rowCount} 部超過 ${RETENTION_DAYS} 天未更新的影片`);
      const r = await p.query(
        `SELECT v.id FROM featured_videos f JOIN videos v ON v.id = f.video_id
          WHERE v.updated_at < now() - make_interval(days => ${FEATURED_REFRESH_DAYS})`,
      );
      return r.rows.map((x) => x.id as string);
    });
    if (!stale?.length || !this.apiKey) return;
    try {
      const fresh = await fetchVideosByIds(stale, this.apiKey);
      await this.db.exec((p) => upsert(p, fresh));
      // YouTube 已刪除或設為私人的影片：從精選移除
      const gone = stale.filter((id) => !fresh.some((v) => v.id === id));
      if (gone.length) {
        await this.db.exec((p) => p.query(`DELETE FROM videos WHERE id = ANY($1)`, [gone]));
      }
      this.log.info(`[catalog] 已更新 ${fresh.length} 部精選影片，移除 ${gone.length} 部已失效影片`);
      this.invalidateDashboard();
    } catch (err) {
      this.log.warn({ err: (err as Error).message }, '[catalog] 更新精選影片失敗');
    }
  }
}

