import type { FastifyBaseLogger } from 'fastify';
import type { Db } from './db.js';
import type { ExtractedLink } from './links.js';
import { parseVideoId, type VideoResult } from './youtube.js';
import { bestTier } from './sheetTiers.js';

/**
 * 檢舉與下架
 *   - 使用者檢舉只會寫進 reports，絕不自動封鎖（避免被濫用來下架別人的內容）
 *   - 管理者可以從檢舉一鍵封鎖，也可以直接封鎖（例如收到 Email 下架通知）
 *   - 封鎖在「回應時」過濾，所以快取裡的舊結果、Dashboard、精選都會立即生效
 *   - 封鎖清單常駐記憶體，每 60 秒從資料庫同步（多台 instance 也會一致），資料庫掛掉時沿用上次的清單
 */

export type BlockKind = 'video' | 'channel' | 'url' | 'host';
export const BLOCK_KINDS = new Set<BlockKind>(['video', 'channel', 'url', 'host']);

export type ReportReason = 'copyright' | 'broken' | 'inappropriate' | 'other';
export const REPORT_REASONS = new Set<ReportReason>(['copyright', 'broken', 'inappropriate', 'other']);

/** 網址正規化：小寫主機、去掉 www.、#hash 與結尾斜線，讓比對不受小差異影響 */
export function normalizeUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (!/^https?:$/.test(u.protocol)) return null;
    u.hash = '';
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const path = u.pathname.replace(/\/+$/, '');
    return `${host}${path}${u.search}`;
  } catch {
    return null;
  }
}

export function normalizeHost(raw: string): string | null {
  const s = raw.trim().toLowerCase();
  const host = /^https?:\/\//.test(s) ? (() => { try { return new URL(s).hostname; } catch { return ''; } })() : s;
  const h = host.replace(/^www\./, '').replace(/\/.*$/, '');
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(h) ? h : null;
}

/** 依種類正規化封鎖值；不合法回 null */
export function normalizeBlockValue(kind: BlockKind, raw: string): string | null {
  switch (kind) {
    case 'video':
      return parseVideoId(raw);
    case 'channel': {
      const m = raw.trim().match(/(UC[\w-]{22})/);
      return m ? m[1] : null;
    }
    case 'url':
      return normalizeUrl(raw);
    case 'host':
      return normalizeHost(raw);
  }
}

export class Blocklist {
  private sets: Record<BlockKind, Set<string>> = {
    video: new Set(),
    channel: new Set(),
    url: new Set(),
    host: new Set(),
  };
  private loadedOnce = false;

  constructor(
    private db: Db,
    private log: FastifyBaseLogger,
  ) {}

  /** 資料庫有設定但封鎖清單從沒成功載入過 → 不能保證過濾，應拒絕新的 YouTube 查詢 */
  get unsafe(): boolean {
    return this.db.enabled && !this.loadedOnce;
  }

  /** 回應前呼叫：清單從沒載入過就先試著載入一次；回傳 false 表示無法保證過濾 */
  async ensureLoaded(): Promise<boolean> {
    if (!this.unsafe) return true;
    await this.reload();
    return !this.unsafe;
  }

  get size() {
    return Object.values(this.sets).reduce((n, s) => n + s.size, 0);
  }

  async reload(): Promise<boolean> {
    const rows = await this.db.read(async (p) => (await p.query(`SELECT kind, value FROM blocklist`)).rows);
    if (!rows) return false;
    const next: Record<BlockKind, Set<string>> = { video: new Set(), channel: new Set(), url: new Set(), host: new Set() };
    for (const r of rows) next[r.kind as BlockKind]?.add(r.value);
    this.sets = next;
    if (!this.loadedOnce) this.log.info(`[moderation] 封鎖清單已載入（${rows.length} 筆）`);
    this.loadedOnce = true;
    return true;
  }

  startSync(intervalMs = 60_000) {
    void this.reload();
    setInterval(() => void this.reload(), intervalMs).unref();
  }

  private linkBlocked(l: Pick<ExtractedLink, 'url' | 'host'>): boolean {
    if (this.sets.host.size) {
      for (const h of this.sets.host) if (l.host === h || l.host.endsWith('.' + h)) return true;
    }
    if (this.sets.url.size) {
      const n = normalizeUrl(l.url);
      if (n && this.sets.url.has(n)) return true;
    }
    return false;
  }

  /** 單一網址是否被封鎖（依網址或網域） */
  isUrlBlocked(url: string): boolean {
    let host = '';
    try {
      host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
    } catch {
      return false;
    }
    return this.linkBlocked({ url, host } as ExtractedLink);
  }

  /**
   * 套用封鎖：移除被封鎖的影片 / 頻道；移除被封鎖的連結並重新計算標記。
   * 不修改傳入的物件（它們可能是快取共用的）。
   */
  apply<T extends VideoResult>(items: T[]): T[] {
    if (this.size === 0) return items;
    const out: T[] = [];
    for (const v of items) {
      if (this.sets.video.has(v.id) || this.sets.channel.has(v.channelId)) continue;
      const links = v.links.filter((l) => !this.linkBlocked(l));
      // 吉他 / 烏克麗麗搜尋的譜連結也套用同一份封鎖清單，並重新算最佳 tier
      const sheets = v.sheets?.filter((l) => !this.linkBlocked(l));
      const sheetsChanged = sheets !== undefined && sheets.length !== v.sheets!.length;
      if (links.length === v.links.length && !sheetsChanged) {
        out.push(v);
        continue;
      }
      out.push({
        ...v,
        links,
        hasMidiLink: links.some((l) => l.kind === 'midi'),
        hasDownloadLink: links.some((l) => l.kind === 'download'),
        trustedSource: links.some((l) => l.trusted && l.kind === 'midi'),
        ...(sheetsChanged ? { sheets, sheetTier: bestTier(Boolean(v.descriptionChords), sheets) } : {}),
      });
    }
    return out;
  }

  async add(kind: BlockKind, value: string, reason: string | null, reportId: number | null) {
    const row = await this.db.exec(async (p) => {
      const r = await p.query(
        `INSERT INTO blocklist (kind, value, reason, report_id) VALUES ($1, $2, $3, $4)
         ON CONFLICT (kind, value) DO UPDATE SET reason = COALESCE(EXCLUDED.reason, blocklist.reason)
         RETURNING id, kind, value, reason, report_id, created_at`,
        [kind, value, reason, reportId],
      );
      return r.rows[0];
    });
    this.sets[kind].add(value); // 立即生效，不等下一次同步
    return row;
  }

  /** 解除封鎖；回傳被刪除的 {kind, value}（稽核用），找不到回 null */
  async remove(id: number): Promise<{ kind: BlockKind; value: string } | null> {
    const row = await this.db.exec(async (p) => {
      const r = await p.query(`DELETE FROM blocklist WHERE id = $1 RETURNING kind, value`, [id]);
      return r.rows[0];
    });
    if (!row) return null;
    this.sets[row.kind as BlockKind]?.delete(row.value);
    return { kind: row.kind as BlockKind, value: row.value };
  }

  list() {
    return this.db.exec(async (p) => {
      const r = await p.query(
        `SELECT id, kind, value, reason, report_id, created_at FROM blocklist ORDER BY created_at DESC`,
      );
      return r.rows;
    });
  }
}

export interface NewReport {
  visitorId?: string;
  videoId: string;
  url?: string;
  reason: ReportReason;
  message?: string;
  contact?: string;
}

export class Reports {
  constructor(
    private db: Db,
    private blocklist: Blocklist,
    private log: FastifyBaseLogger,
  ) {}

  async create(r: NewReport): Promise<number> {
    const id = await this.db.exec(async (p) => {
      const res = await p.query(
        `INSERT INTO reports (visitor_id, video_id, url, reason, message, contact)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [r.visitorId ?? null, r.videoId, r.url ?? null, r.reason, r.message ?? null, r.contact ?? null],
      );
      return Number(res.rows[0].id);
    });
    this.log.warn({ reportId: id, reason: r.reason, videoId: r.videoId }, '[moderation] 收到新的檢舉');
    return id;
  }

  list(status: string, limit = 100) {
    return this.db.exec(async (p) => {
      const r = await p.query(
        `SELECT r.*, v.title, v.channel_title, v.channel_id
           FROM reports r LEFT JOIN videos v ON v.id = r.video_id
          WHERE ($1 = 'all' OR r.status = $1)
          ORDER BY r.created_at DESC LIMIT $2`,
        [status, limit],
      );
      return r.rows;
    });
  }

  /**
   * 結案：action = block 時封鎖（預設：有 url 就封鎖該連結，否則封鎖整部影片），dismiss = 駁回。
   * 同一部影片 / 連結的其他未結案檢舉也一併結案。
   */
  async resolve(id: number, action: 'block' | 'dismiss', note: string | null, block?: { kind: BlockKind; value: string }) {
    const report = await this.db.exec(async (p) => (await p.query(`SELECT * FROM reports WHERE id = $1`, [id])).rows[0]);
    if (!report) return null;

    let blocked = null;
    if (action === 'block') {
      const target =
        block ??
        (report.url
          ? { kind: 'url' as const, value: normalizeUrl(report.url) ?? report.url }
          : { kind: 'video' as const, value: report.video_id });
      blocked = await this.blocklist.add(target.kind, target.value, note ?? `report #${id}`, id);
    }
    const status = action === 'block' ? 'blocked' : 'dismissed';
    const closed = await this.db.exec(async (p) => {
      const r = await p.query(
        `UPDATE reports SET status = $2, resolution_note = $3, resolved_at = now()
          WHERE status = 'open' AND (id = $1 OR (video_id = $4 AND url IS NOT DISTINCT FROM $5))
          RETURNING id`,
        [id, status, note, report.video_id, report.url],
      );
      return r.rows.map((x) => Number(x.id));
    });
    return { status, closedReports: closed, blocked };
  }
}
