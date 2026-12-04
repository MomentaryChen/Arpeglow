import type { FastifyBaseLogger } from 'fastify';
import { TtlCache } from './cache.js';
import type { Db } from './db.js';
import type { SearchResponse } from './youtube.js';

/**
 * 搜尋結果快取（兩層）
 *   L1：程式記憶體，短時間（預設 5 分鐘），擋熱門關鍵字的重複查詢
 *   L2：PostgreSQL search_cache 表，長時間（預設 24 小時），重啟 / 部署後仍保留
 * 另外：同一個 key 同時有多個請求時只打一次 YouTube（in-flight 合併）。
 *
 * payload 以 jsonb 儲存，Postgres 對超過約 2 KB 的值會自動壓縮（TOAST），不用自己 gzip。
 * YouTube API 政策：資料保存不得超過 30 天未更新，所以 TTL 上限鎖在 30 天。
 */

export type CachedSearch = Omit<SearchResponse, 'cached'>;
/** memory/database = 快取命中；shared = 搭上別人正在進行的同一個查詢；null = 這次真的打了 YouTube */
export type CacheSource = 'memory' | 'database' | 'shared' | null;

const MAX_TTL_MIN = 30 * 24 * 60;
const L2_READ_TIMEOUT_MS = 1500;

export function normalizeQuery(q: string): string {
  return q.trim().toLowerCase().replace(/\s+/g, ' ');
}

export class SearchCache {
  private l1: TtlCache<CachedSearch>;
  private l2TtlMs: number;
  private inflight = new Map<string, Promise<CachedSearch>>();

  constructor(
    private db: Db,
    private log: FastifyBaseLogger,
    opts: { memoryTtlMinutes: number; dbTtlMinutes: number; memoryMaxEntries?: number },
  ) {
    const dbTtl = Math.max(1, Math.min(MAX_TTL_MIN, opts.dbTtlMinutes));
    this.l2TtlMs = dbTtl * 60_000;
    this.l1 = new TtlCache(Math.max(0, opts.memoryTtlMinutes) * 60_000, opts.memoryMaxEntries ?? 500);
  }

  /** 資料格式改變時遞增版本，舊版快取自然失效 */
  static readonly VERSION = 'v3';

  key(query: string, pageToken?: string) {
    return `${SearchCache.VERSION}:${normalizeQuery(query)}|${pageToken ?? ''}`;
  }

  /**
   * 取得搜尋結果：L1 → L2 → fetcher（YouTube）。
   * fetcher 成功後寫回 L1 + L2；L2 讀寫失敗都不影響搜尋。
   * beforeFetch 只在「這個請求真的要打 YouTube」時呼叫（快取命中、搭便車都不會），
   * 用來檢查配額與頻率限制；它丟出的錯誤只影響這個請求，不會傳給其他等待中的請求。
   */
  async get(
    query: string,
    pageToken: string | undefined,
    fetcher: () => Promise<CachedSearch>,
    beforeFetch?: () => void,
  ): Promise<{ value: CachedSearch; source: CacheSource }> {
    const key = this.key(query, pageToken);

    const mem = this.l1.get(key);
    if (mem) return { value: mem, source: 'memory' };

    const fromDb = await this.readL2(key);
    if (fromDb) {
      this.l1.set(key, fromDb.value, fromDb.remainingMs);
      return { value: fromDb.value, source: 'database' };
    }

    // 同一個 key 正在向 YouTube 查詢時，等同一個結果，不重複花配額
    const existing = this.inflight.get(key);
    if (existing) return { value: await existing, source: 'shared' };
    {
      beforeFetch?.();
      const pending = fetcher()
        .then((value) => {
          this.l1.set(key, value);
          this.writeL2(key, normalizeQuery(query), pageToken, value);
          return value;
        })
        .finally(() => this.inflight.delete(key));
      this.inflight.set(key, pending);
      return { value: await pending, source: null };
    }
  }

  private async readL2(key: string): Promise<{ value: CachedSearch; remainingMs: number } | null> {
    return this.db.read(async (p) => {
      const r = await p.query({
        text: `UPDATE search_cache SET hit_count = hit_count + 1, last_hit_at = now()
                WHERE cache_key = $1 AND expires_at > now()
            RETURNING payload, expires_at`,
        values: [key],
        query_timeout: L2_READ_TIMEOUT_MS, // 快取讀太慢就直接問 YouTube
      } as any);
      if (r.rowCount === 0) return null;
      const row = r.rows[0];
      return { value: row.payload as CachedSearch, remainingMs: new Date(row.expires_at).getTime() - Date.now() };
    });
  }

  private writeL2(key: string, query: string, pageToken: string | undefined, value: CachedSearch) {
    this.db.write((p) =>
      p.query(
        `INSERT INTO search_cache (cache_key, query, page_token, payload, expires_at)
         VALUES ($1, $2, $3, $4::jsonb, now() + make_interval(secs => $5))
         ON CONFLICT (cache_key) DO UPDATE SET
           payload = EXCLUDED.payload, created_at = now(), expires_at = EXCLUDED.expires_at, hit_count = 0`,
        [key, query, pageToken ?? null, JSON.stringify(value), this.l2TtlMs / 1000],
      ),
    );
  }

  /** 清除快取：給 query 只清該關鍵字（所有分頁），不給則全部清除 */
  async purge(query?: string): Promise<{ memory: number; database: number | null }> {
    const nq = query ? normalizeQuery(query) : null;
    const prefix = `${SearchCache.VERSION}:${nq}|`;
    const memory = this.l1.deleteWhere((k) => nq === null || k.startsWith(prefix));
    const database = await this.db.read(async (p) => {
      const r = nq
        ? await p.query(`DELETE FROM search_cache WHERE query = $1`, [nq])
        : await p.query(`DELETE FROM search_cache`);
      return r.rowCount ?? 0;
    });
    return { memory, database };
  }

  async stats() {
    return this.db.read(async (p) => {
      const r = await p.query(
        `SELECT count(*)::int AS entries,
                count(*) FILTER (WHERE expires_at > now())::int AS live_entries,
                coalesce(sum(hit_count), 0)::int AS hits,
                pg_size_pretty(pg_total_relation_size('search_cache')) AS table_size
           FROM search_cache`,
      );
      return r.rows[0];
    });
  }

  /** 每小時刪除過期的快取 */
  startCleanup(intervalMs = 60 * 60_000) {
    const run = () =>
      this.db.write(async (p) => {
        const r = await p.query(`DELETE FROM search_cache WHERE expires_at <= now()`);
        if (r.rowCount) this.log.info(`[cache] 已清除 ${r.rowCount} 筆過期快取`);
      });
    setTimeout(run, 60_000).unref();
    setInterval(run, intervalMs).unref();
  }
}
