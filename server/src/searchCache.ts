import type { FastifyBaseLogger } from 'fastify';
import { TtlCache } from './cache.js';
import type { Db } from './db.js';
import type { SearchResponse } from './youtube.js';
import { PROFILES, type SearchProfile } from './searchProfiles.js';

/**
 * 搜尋結果快取（兩層）
 *   L1：程式記憶體，短時間（預設 5 分鐘），擋熱門關鍵字的重複查詢
 *   L2：PostgreSQL search_cache 表，長時間（預設 24 小時），重啟 / 部署後仍保留
 * 另外：同一個 key 同時有多個請求時只打一次 YouTube（in-flight 合併）。
 *
 * key 以「實際送給 YouTube 的查詢字串」為準（buildQuery 會自動補 " midi"），
 * 所以「卡農」與「卡農 midi」共用同一筆快取，不會各花一次配額。
 *
 * stale-while-revalidate：L2 過了新鮮期限（expires_at）但還在 30 天保存上限內時，
 * 先回傳舊資料，再於背景向 YouTube 更新（只扣全站每日配額，不算使用者的新搜尋次數）。
 *
 * payload 以 jsonb 儲存，Postgres 對超過約 2 KB 的值會自動壓縮（TOAST），不用自己 gzip。
 * YouTube API 政策：資料保存不得超過 30 天未更新，所以 TTL 上限鎖在 30 天。
 */

export type CachedSearch = Omit<SearchResponse, 'cached'>;
/**
 * memory/database = 快取命中；stale = 過期但仍在保存上限內的舊資料（背景更新中）；
 * shared = 搭上別人正在進行的同一個查詢；catalog = 快取沒有，改用本站 videos 表（站內搜尋）找到足夠結果；
 * null = 這次真的打了 YouTube
 */
export type CacheSource = 'memory' | 'database' | 'stale' | 'shared' | 'catalog' | null;

/**
 * 快取沒有時、打 YouTube 之前先試的本地來源（站內目錄搜尋）。
 * 回傳 null 表示結果不夠，改走 YouTube；丟錯或逾時也視為 null。
 */
export type LocalLookup = () => Promise<CachedSearch | null>;

/** 背景更新過期快取用的 hook（由呼叫端注入，SearchCache 不直接依賴配額模組） */
export interface RefreshHooks {
  /** 背景更新前呼叫，用來檢查並扣全站配額；丟錯就放棄這次更新，繼續提供舊資料 */
  beforeRefresh?: () => void;
  /** 背景更新成功後呼叫（例如寫入 videos 表） */
  onRefresh?: (value: CachedSearch) => void;
  /** 背景更新失敗時呼叫（例如 YouTube 回報配額用完） */
  onRefreshError?: (err: unknown) => void;
}

/** YouTube API 政策：資料保存不得超過 30 天未更新 */
const MAX_TTL_MIN = 30 * 24 * 60;
const MAX_AGE_SEC = MAX_TTL_MIN * 60;
const L2_READ_TIMEOUT_MS = 1500;
/** 站內目錄搜尋太慢就放棄，直接問 YouTube（與 L2 讀取同一個上限） */
const LOCAL_LOOKUP_TIMEOUT_MS = 1500;
/** L1 命中次數累積在記憶體，定期一次寫回 search_cache.hit_count */
const HIT_FLUSH_MS = 60_000;
const MAX_PENDING_HIT_KEYS = 1000;
/** 背景更新失敗後，同一個 key 這段時間內不再重試（避免 YouTube 出錯時每個請求都花一次全站配額） */
const REFRESH_FAIL_COOLDOWN_MS = 5 * 60_000;

export function normalizeQuery(q: string): string {
  return q.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * 快取看的樂器設定：key 的命名空間、查詢範本版本與查詢字串。
 * 鋼琴的 cacheNamespace 是 null，key 與以前逐字相同；其他樂器的 key 多一段「樂器:」。
 * templateTag：後台改過查詢範本時多一段「@版本:」（比對時忽略的字改了，查詢字串不變但相關度會變，
 * 所以不能只靠查詢字串）；範本等於程式預設時是 null，key 與以前逐字相同，部署不會讓既有快取失效。
 */
export type CacheScope = Pick<SearchProfile, 'cacheNamespace' | 'buildQuery'> & Partial<Pick<SearchProfile, 'templateTag'>>;

/** 沒指定樂器 = 鋼琴（原本的行為）；呼叫時才讀，範本改了會跟著換 */
const pianoScope = (): CacheScope => PROFILES.piano;

/** 快取 key 與 search_cache.query 欄位用的查詢字串：實際送給 YouTube 的查詢，再正規化 */
export function cacheQuery(input: string, scope: CacheScope = pianoScope()): string {
  return normalizeQuery(scope.buildQuery(input));
}

export class SearchCache {
  private l1: TtlCache<CachedSearch>;
  private l2TtlMs: number;
  private inflight = new Map<string, Promise<CachedSearch>>();
  /** 尚未寫回資料庫的 L1 命中次數（cache_key → 次數） */
  private pendingHits = new Map<string, number>();
  /** 背景更新失敗的 key → 可以再重試的時間 */
  private refreshRetryAt = new TtlCache<true>(REFRESH_FAIL_COOLDOWN_MS, 500);

  constructor(
    private db: Db,
    private log: FastifyBaseLogger,
    opts: { memoryTtlMinutes: number; dbTtlMinutes: number; memoryMaxEntries?: number },
  ) {
    const dbTtl = Math.max(1, Math.min(MAX_TTL_MIN, opts.dbTtlMinutes));
    this.l2TtlMs = dbTtl * 60_000;
    this.l1 = new TtlCache(Math.max(0, opts.memoryTtlMinutes) * 60_000, opts.memoryMaxEntries ?? 500);
  }

  /**
   * 資料格式改變時遞增版本，舊版快取自然失效。
   * v5：每頁從 30 筆改成 50 筆（舊快取裡的 nextPageToken 是以 30 筆分頁取得的，混用會漏掉或重複影片）
   */
  static readonly VERSION = 'v5';

  key(query: string, pageToken?: string, scope: CacheScope = pianoScope()) {
    const ns = scope.cacheNamespace ? `${scope.cacheNamespace}:` : '';
    const tpl = scope.templateTag ? `@${scope.templateTag}:` : '';
    return `${SearchCache.VERSION}:${ns}${tpl}${cacheQuery(query, scope)}|${pageToken ?? ''}`;
  }

  /**
   * 取得搜尋結果：L1 → L2 → fetcher（YouTube）。
   * fetcher 成功後寫回 L1 + L2；L2 讀寫失敗都不影響搜尋。
   * beforeFetch 只在「這個請求真的要打 YouTube」時呼叫（快取命中、舊資料、搭便車都不會），
   * 用來檢查配額與頻率限制；它丟出的錯誤只影響這個請求，不會傳給其他等待中的請求。
   * L2 只剩過期資料時直接回傳（source = 'stale'），並在背景更新；背景更新只呼叫 refresh.beforeRefresh。
   * local（只用在第一頁）：L1/L2/in-flight 都沒有時，打 YouTube 之前先試站內目錄；
   * 有結果就回傳（source = 'catalog'），不寫入 L1/L2（目錄資料的 30 天期限以 videos.updated_at 為準，不能被重設）。
   * scope：樂器的搜尋設定（見 searchProfiles.ts），決定 key 的命名空間；沒給 = 鋼琴。
   */
  async get(
    query: string,
    pageToken: string | undefined,
    fetcher: () => Promise<CachedSearch>,
    beforeFetch?: () => void,
    refresh?: RefreshHooks,
    local?: LocalLookup,
    scope: CacheScope = pianoScope(),
  ): Promise<{ value: CachedSearch; source: CacheSource }> {
    const key = this.key(query, pageToken, scope);
    const storedQuery = cacheQuery(query, scope);

    const mem = this.l1.get(key);
    if (mem) {
      this.recordHit(key);
      return { value: mem, source: 'memory' };
    }

    const fromDb = await this.readL2(key);
    if (fromDb && fromDb.remainingMs > 0) {
      this.l1.set(key, fromDb.value, fromDb.remainingMs);
      return { value: fromDb.value, source: 'database' };
    }
    if (fromDb) {
      // 過期但還在保存上限內：先回舊資料，背景更新（舊資料不放進 L1，下一個請求才會再檢查是否已更新）
      this.revalidate(key, storedQuery, pageToken, fetcher, refresh);
      return { value: fromDb.value, source: 'stale' };
    }

    // 同一個 key 正在向 YouTube 查詢時，等同一個結果，不重複花配額
    const existing = this.inflight.get(key);
    if (existing) return { value: await existing, source: 'shared' };

    if (local && !pageToken) {
      const fromCatalog = await this.lookupLocal(local);
      if (fromCatalog) return { value: fromCatalog, source: 'catalog' };
      // 查目錄（最多 1.5 秒）期間，別的請求可能已打完 YouTube（寫進 L1）或正在打：用它的結果，不重複花配額
      const done = this.l1.get(key);
      if (done) {
        this.recordHit(key);
        return { value: done, source: 'memory' };
      }
      const started = this.inflight.get(key);
      if (started) return { value: await started, source: 'shared' };
    }
    {
      beforeFetch?.();
      const pending = fetcher()
        .then((value) => {
          this.l1.set(key, value);
          this.writeL2(key, storedQuery, pageToken, value);
          return value;
        })
        .finally(() => this.inflight.delete(key));
      this.inflight.set(key, pending);
      return { value: await pending, source: null };
    }
  }

  /**
   * 背景更新過期的快取；同一個 key 已在查詢時不重複，配額不足（beforeRefresh 丟錯）就放棄，
   * 剛失敗過的 key 冷卻一段時間再重試
   */
  private revalidate(
    key: string,
    storedQuery: string,
    pageToken: string | undefined,
    fetcher: () => Promise<CachedSearch>,
    hooks: RefreshHooks | undefined,
  ) {
    if (this.inflight.has(key) || this.refreshRetryAt.get(key)) return;
    try {
      hooks?.beforeRefresh?.();
    } catch {
      return; // 配額用完：繼續提供舊資料
    }
    const pending = fetcher()
      .then((value) => {
        this.l1.set(key, value);
        this.writeL2(key, storedQuery, pageToken, value);
        try {
          hooks?.onRefresh?.(value);
        } catch (err) {
          this.log.warn({ err }, '[cache] 背景更新後續處理失敗');
        }
        return value;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, pending);
    pending.catch((err) => {
      this.refreshRetryAt.set(key, true);
      this.log.warn({ err: err instanceof Error ? err.message : err }, '[cache] 背景更新過期快取失敗，繼續提供舊資料');
      try {
        hooks?.onRefreshError?.(err);
      } catch {
        /* 忽略 */
      }
    });
  }

  /** 站內目錄搜尋：丟錯或超過時限都當作沒有結果，絕不讓搜尋失敗 */
  private async lookupLocal(local: LocalLookup): Promise<CachedSearch | null> {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        local(),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), LOCAL_LOOKUP_TIMEOUT_MS);
        }),
      ]);
    } catch (err) {
      this.log.warn({ err: err instanceof Error ? err.message : err }, '[cache] 站內目錄搜尋失敗，改問 YouTube');
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /** L1 命中只累積在記憶體，由 flushHits 定期寫回；絕不拖慢搜尋 */
  private recordHit(key: string) {
    if (!this.db.enabled) return;
    const n = this.pendingHits.get(key);
    if (n !== undefined) this.pendingHits.set(key, n + 1);
    else if (this.pendingHits.size < MAX_PENDING_HIT_KEYS) this.pendingHits.set(key, 1);
  }

  /** 把累積的 L1 命中次數一次寫回 search_cache（fire-and-forget） */
  flushHits() {
    if (this.pendingHits.size === 0) return;
    const keys = [...this.pendingHits.keys()];
    const counts = [...this.pendingHits.values()];
    this.pendingHits.clear();
    this.db.write((p) =>
      p.query(
        `UPDATE search_cache s SET hit_count = s.hit_count + h.n, last_hit_at = now()
           FROM unnest($1::text[], $2::int[]) AS h(k, n)
          WHERE s.cache_key = h.k`,
        [keys, counts],
      ),
    );
  }

  /** remainingMs ≤ 0 表示已過新鮮期限（但還在 30 天保存上限內） */
  private async readL2(key: string): Promise<{ value: CachedSearch; remainingMs: number } | null> {
    return this.db.read(async (p) => {
      const r = await p.query({
        text: `UPDATE search_cache SET hit_count = hit_count + 1, last_hit_at = now()
                WHERE cache_key = $1 AND created_at > now() - make_interval(secs => $2)
            RETURNING payload, expires_at`,
        values: [key, MAX_AGE_SEC],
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

  /** 清除快取：給 query 只清該關鍵字（所有樂器、所有分頁），不給則全部清除 */
  async purge(query?: string): Promise<{ memory: number; database: number | null }> {
    const scopes: CacheScope[] = Object.values(PROFILES);
    const queries = query ? [...new Set(scopes.map((s) => cacheQuery(query, s)))] : null;
    // key 的結尾是「|分頁 token」，第一頁的 key 就是所有分頁共用的前綴
    const prefixes = query ? scopes.map((s) => this.key(query, undefined, s)) : null;
    const memory = this.l1.deleteWhere((k) => prefixes === null || prefixes.some((pre) => k.startsWith(pre)));
    const database = await this.db.read(async (p) => {
      const r = queries
        ? await p.query(`DELETE FROM search_cache WHERE query = ANY($1)`, [queries])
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

  /**
   * 每小時刪除超過 30 天保存上限的快取，以及舊版 key 的快取。
   * 過了新鮮期限但還在上限內的保留下來，供 stale-while-revalidate 使用。
   * 另外每分鐘把 L1 命中次數寫回資料庫。
   */
  startCleanup(intervalMs = 60 * 60_000) {
    const run = () =>
      this.db.write(async (p) => {
        const r = await p.query(
          `DELETE FROM search_cache
            WHERE created_at <= now() - make_interval(secs => $1) OR cache_key NOT LIKE $2`,
          [MAX_AGE_SEC, `${SearchCache.VERSION}:%`],
        );
        if (r.rowCount) this.log.info(`[cache] 已清除 ${r.rowCount} 筆過期快取`);
      });
    setTimeout(run, 60_000).unref();
    setInterval(run, intervalMs).unref();
    setInterval(() => this.flushHits(), HIT_FLUSH_MS).unref();
  }
}
