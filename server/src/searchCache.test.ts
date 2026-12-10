import assert from 'node:assert/strict';
import { describe, mock, test } from 'node:test';
import type { FastifyBaseLogger } from 'fastify';
import type { Db } from './db.js';
import { SearchCache, cacheQuery, type CachedSearch } from './searchCache.js';

/** 假的 search_cache 資料列（時間以毫秒存） */
interface Row {
  query: string;
  page_token: string | null;
  payload: string;
  created_at: number;
  expires_at: number;
  hit_count: number;
}

/** 只實作 SearchCache 用到的 SQL；read/write 介面與 Db 相同 */
class FakeDb {
  rows = new Map<string, Row>();
  readonly enabled = true;
  private pool = {
    query: async (q: string | { text: string; values: unknown[] }, vals?: unknown[]) => {
      const text = typeof q === 'string' ? q : q.text;
      const values = (typeof q === 'string' ? vals : q.values) ?? [];
      const now = Date.now();
      if (text.includes('SET hit_count = hit_count + 1')) {
        const [key, maxAgeSec] = values as [string, number];
        const row = this.rows.get(key);
        if (!row || row.created_at <= now - maxAgeSec * 1000) return { rowCount: 0, rows: [] };
        row.hit_count++;
        return { rowCount: 1, rows: [{ payload: JSON.parse(row.payload), expires_at: new Date(row.expires_at) }] };
      }
      if (text.includes('INSERT INTO search_cache')) {
        const [key, query, pageToken, payload, secs] = values as [string, string, string | null, string, number];
        this.rows.set(key, {
          query,
          page_token: pageToken,
          payload,
          created_at: now,
          expires_at: now + secs * 1000,
          hit_count: 0,
        });
        return { rowCount: 1, rows: [] };
      }
      if (text.includes('unnest(')) {
        const [keys, counts] = values as [string[], number[]];
        keys.forEach((k, i) => {
          const row = this.rows.get(k);
          if (row) row.hit_count += counts[i];
        });
        return { rowCount: keys.length, rows: [] };
      }
      if (text.includes('DELETE FROM search_cache WHERE query')) {
        let n = 0;
        const targets = Array.isArray(values[0]) ? values[0] : [values[0]];
        for (const [k, r] of this.rows) if (targets.includes(r.query) && this.rows.delete(k)) n++;
        return { rowCount: n, rows: [] };
      }
      throw new Error(`FakeDb 不支援的 SQL：${text}`);
    },
  };
  async read<T>(fn: (pool: any) => Promise<T>): Promise<T | null> {
    return fn(this.pool);
  }
  write(fn: (pool: any) => Promise<unknown>): void {
    void fn(this.pool);
  }
}

const log = { info() {}, warn() {}, error() {} } as unknown as FastifyBaseLogger;
const result = (tag: string): CachedSearch => ({ items: [], nextPageToken: tag }) as unknown as CachedSearch;
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};

function setup() {
  const db = new FakeDb();
  const cache = new SearchCache(db as unknown as Db, log, { memoryTtlMinutes: 5, dbTtlMinutes: 60 });
  return { db, cache };
}

/** 回傳可控制何時完成的 fetcher，並記錄呼叫次數 */
function deferredFetcher() {
  let resolve!: (v: CachedSearch) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<CachedSearch>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  const f = Object.assign(
    () => {
      f.calls++;
      return promise;
    },
    { calls: 0, resolve, reject },
  );
  return f;
}

function countingFetcher(tag = 'fresh') {
  const f = Object.assign(
    async () => {
      f.calls++;
      return result(tag);
    },
    { calls: 0 },
  );
  return f;
}

/** 把某筆快取改成「已過新鮮期限」，created 為建立多久前（毫秒） */
function makeStale(db: FakeDb, key: string, createdAgoMs = 2 * 3_600_000) {
  const row = db.rows.get(key)!;
  row.created_at = Date.now() - createdAgoMs;
  row.expires_at = Date.now() - 1000;
}

describe('SearchCache key', () => {
  test('以實際送給 YouTube 的查詢正規化', () => {
    const { cache } = setup();
    assert.equal(cacheQuery('卡農'), '卡農 midi');
    assert.equal(cache.key('卡農'), cache.key('  卡農   MIDI '));
    assert.equal(cache.key('Canon'), cache.key('canon midi'));
    assert.equal(cache.key('canon synthesia'), `${SearchCache.VERSION}:canon synthesia|`);
    assert.notEqual(cache.key('卡農'), cache.key('卡農', 'PAGE2'));
    assert.ok(cache.key('x').startsWith('v5:'));
  });
});

describe('SearchCache.get', () => {
  test('「卡農」與「卡農 midi」共用快取，只打一次 YouTube', async () => {
    const { db, cache } = setup();
    const fetcher = countingFetcher();
    let checks = 0;
    const r1 = await cache.get('卡農', undefined, fetcher, () => checks++);
    const r2 = await cache.get('卡農 MIDI', undefined, fetcher, () => checks++);
    assert.equal(r1.source, null);
    assert.equal(r2.source, 'memory');
    assert.equal(fetcher.calls, 1);
    assert.equal(checks, 1, 'beforeFetch 只在真的打 YouTube 時呼叫');
    await settle();
    assert.equal(db.rows.get(cache.key('卡農'))?.query, '卡農 midi');
  });

  test('L1 沒有時讀 L2，且不呼叫 beforeFetch', async () => {
    const { db, cache } = setup();
    await cache.get('song', undefined, countingFetcher());
    await settle();
    // 新的 instance 模擬重啟：L1 是空的
    const cache2 = new SearchCache(db as unknown as Db, log, { memoryTtlMinutes: 5, dbTtlMinutes: 60 });
    const fetcher = countingFetcher();
    const r = await cache2.get('song', undefined, fetcher, () => assert.fail('不應呼叫 beforeFetch'));
    assert.equal(r.source, 'database');
    assert.equal(fetcher.calls, 0);
    const again = await cache2.get('song', undefined, fetcher);
    assert.equal(again.source, 'memory', 'L2 命中會回填 L1');
  });

  test('同時進來的相同查詢合併成一次', async () => {
    const { cache } = setup();
    const fetcher = deferredFetcher();
    let checks = 0;
    const p1 = cache.get('a', undefined, fetcher, () => checks++);
    const p2 = cache.get('A midi', undefined, fetcher, () => checks++);
    await settle();
    fetcher.resolve(result('x'));
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.deepEqual([r1.source, r2.source].sort(), ['shared', null].sort());
    assert.equal(fetcher.calls, 1);
    assert.equal(checks, 1);
  });

  test('beforeFetch 丟錯：這個請求失敗、不打 YouTube', async () => {
    const { cache } = setup();
    const fetcher = countingFetcher();
    await assert.rejects(
      cache.get('b', undefined, fetcher, () => {
        throw new Error('LIMIT');
      }),
      /LIMIT/,
    );
    assert.equal(fetcher.calls, 0);
    // 沒有殘留的 in-flight，下一個請求可以正常查詢
    const r = await cache.get('b', undefined, fetcher);
    assert.equal(r.source, null);
  });

  test('超過 30 天的資料視為沒有快取', async () => {
    const { db, cache } = setup();
    db.rows.set(cache.key('old'), {
      query: 'old midi',
      page_token: null,
      payload: JSON.stringify(result('ancient')),
      created_at: Date.now() - 31 * 86_400_000,
      expires_at: Date.now() - 30 * 86_400_000,
      hit_count: 0,
    });
    const fetcher = countingFetcher('new');
    const r = await cache.get('old', undefined, fetcher);
    assert.equal(r.source, null);
    assert.equal((r.value as any).nextPageToken, 'new');
  });
});

describe('SearchCache stale-while-revalidate', () => {
  async function staleSetup() {
    const { db, cache } = setup();
    await cache.get('song', undefined, countingFetcher('old'));
    await settle();
    makeStale(db, cache.key('song'));
    // 新 instance：L1 是空的，只剩 L2 的過期資料
    const c = new SearchCache(db as unknown as Db, log, { memoryTtlMinutes: 5, dbTtlMinutes: 60 });
    return { db, cache: c };
  }

  test('先回傳舊資料，背景更新後寫回 L1/L2 並呼叫 onRefresh', async () => {
    const { db, cache } = await staleSetup();
    const fetcher = countingFetcher('new');
    let refreshChecks = 0;
    const refreshed: CachedSearch[] = [];
    const r = await cache.get('song', undefined, fetcher, () => assert.fail('舊資料不應算使用者的新搜尋'), {
      beforeRefresh: () => refreshChecks++,
      onRefresh: (v) => refreshed.push(v),
    });
    assert.equal(r.source, 'stale');
    assert.equal((r.value as any).nextPageToken, 'old');
    await settle();
    assert.equal(fetcher.calls, 1);
    assert.equal(refreshChecks, 1);
    assert.equal(refreshed.length, 1);
    const row = db.rows.get(cache.key('song'))!;
    assert.ok(row.expires_at > Date.now(), 'L2 已更新為新鮮資料');
    assert.equal(JSON.parse(row.payload).nextPageToken, 'new');
    const next = await cache.get('song', undefined, fetcher);
    assert.equal(next.source, 'memory');
    assert.equal((next.value as any).nextPageToken, 'new');
  });

  test('同時多個請求只觸發一次背景更新', async () => {
    const { cache } = await staleSetup();
    const fetcher = deferredFetcher();
    let refreshChecks = 0;
    const hooks = { beforeRefresh: () => refreshChecks++ };
    const rs = await Promise.all([1, 2, 3].map(() => cache.get('song', undefined, fetcher, undefined, hooks)));
    assert.deepEqual(
      rs.map((r) => r.source),
      ['stale', 'stale', 'stale'],
    );
    assert.equal(fetcher.calls, 1);
    assert.equal(refreshChecks, 1);
    fetcher.resolve(result('new'));
    await settle();
  });

  test('使用者被限制（beforeFetch 會丟錯）時仍回傳舊資料', async () => {
    const { cache } = await staleSetup();
    const r = await cache.get(
      'song',
      undefined,
      countingFetcher('new'),
      () => {
        throw new Error('RATE_LIMITED_NEW_SEARCH');
      },
      {},
    );
    assert.equal(r.source, 'stale');
    assert.equal((r.value as any).nextPageToken, 'old');
  });

  test('全站配額用完（beforeRefresh 丟錯）：不打 YouTube，繼續提供舊資料', async () => {
    const { db, cache } = await staleSetup();
    const fetcher = countingFetcher('new');
    const hooks = {
      beforeRefresh: () => {
        throw new Error('QUOTA');
      },
    };
    const r = await cache.get('song', undefined, fetcher, undefined, hooks);
    assert.equal(r.source, 'stale');
    await settle();
    assert.equal(fetcher.calls, 0);
    assert.ok(db.rows.get(cache.key('song'))!.expires_at < Date.now(), 'L2 維持舊資料');
    const again = await cache.get('song', undefined, fetcher, undefined, hooks);
    assert.equal(again.source, 'stale');
  });

  test('背景更新失敗：呼叫 onRefreshError，冷卻期間不重試，之後才再更新', async () => {
    mock.timers.enable({ apis: ['Date'], now: Date.now() });
    try {
      const { cache } = await staleSetup();
      const errors: unknown[] = [];
      const failing = async () => {
        throw new Error('YT_DOWN');
      };
      const r = await cache.get('song', undefined, failing, undefined, { onRefreshError: (e) => errors.push(e) });
      assert.equal(r.source, 'stale');
      await settle();
      assert.equal(errors.length, 1);
      const fetcher = countingFetcher('new');
      let refreshChecks = 0;
      const hooks = { beforeRefresh: () => refreshChecks++ };
      const again = await cache.get('song', undefined, fetcher, undefined, hooks);
      assert.equal(again.source, 'stale');
      await settle();
      assert.equal(fetcher.calls, 0, '冷卻期間不重試，也不扣配額');
      assert.equal(refreshChecks, 0);
      mock.timers.tick(5 * 60_000 + 1);
      await cache.get('song', undefined, fetcher, undefined, hooks);
      await settle();
      assert.equal(fetcher.calls, 1, '冷卻結束後可以再次更新');
      assert.equal(refreshChecks, 1);
    } finally {
      mock.timers.reset();
    }
  });
});

describe('SearchCache 站內目錄（local）', () => {
  const catalogHit = async () => result('catalog');

  test('快取沒有時先查目錄：有結果就不打 YouTube、不扣額度、不寫入 L1/L2', async () => {
    const { db, cache } = setup();
    const fetcher = countingFetcher();
    const r = await cache.get('song', undefined, fetcher, () => assert.fail('不應呼叫 beforeFetch'), undefined, catalogHit);
    assert.equal(r.source, 'catalog');
    assert.equal((r.value as any).nextPageToken, 'catalog');
    await settle();
    assert.equal(fetcher.calls, 0);
    assert.equal(db.rows.size, 0, '目錄結果不寫入 L2（不能重設 30 天期限）');
    const again = await cache.get('song', undefined, fetcher, undefined, undefined, catalogHit);
    assert.equal(again.source, 'catalog', '也沒有寫入 L1');
  });

  test('目錄不夠（null）、丟錯：照常打 YouTube', async () => {
    const { cache } = setup();
    const fetcher = countingFetcher();
    let checks = 0;
    const r1 = await cache.get('a', undefined, fetcher, () => checks++, undefined, async () => null);
    assert.equal(r1.source, null);
    const r2 = await cache.get('b', undefined, fetcher, () => checks++, undefined, async () => {
      throw new Error('DB_DOWN');
    });
    assert.equal(r2.source, null);
    assert.equal(fetcher.calls, 2);
    assert.equal(checks, 2);
  });

  test('目錄查詢逾時（1.5 秒）：改打 YouTube', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      const { cache } = setup();
      const fetcher = countingFetcher();
      const p = cache.get('slow', undefined, fetcher, undefined, undefined, () => new Promise(() => {}));
      await settle();
      mock.timers.tick(1500);
      const r = await p;
      assert.equal(r.source, null);
      assert.equal(fetcher.calls, 1);
    } finally {
      mock.timers.reset();
    }
  });

  test('快取命中、載入更多（pageToken）都不查目錄', async () => {
    const { cache } = setup();
    let lookups = 0;
    const local = async () => {
      lookups++;
      return null;
    };
    await cache.get('hot', undefined, countingFetcher(), undefined, undefined, local);
    assert.equal(lookups, 1);
    assert.equal((await cache.get('hot', undefined, countingFetcher(), undefined, undefined, local)).source, 'memory');
    assert.equal((await cache.get('hot', 'PAGE2', countingFetcher(), undefined, undefined, local)).source, null);
    assert.equal(lookups, 1);
  });

  test('查目錄期間別的請求已開始打 YouTube：搭便車，只打一次', async () => {
    const { cache } = setup();
    const fetcher = deferredFetcher();
    let releaseLocal!: (v: null) => void;
    const slowLocal = () => new Promise<null>((res) => (releaseLocal = res));
    let checks = 0;
    const p1 = cache.get('c', undefined, fetcher, () => checks++, undefined, slowLocal);
    await settle();
    const p2 = cache.get('c', undefined, fetcher, () => checks++, undefined, async () => null);
    await settle();
    assert.equal(fetcher.calls, 1, '第二個請求先查完目錄、開始打 YouTube');
    releaseLocal(null);
    await settle();
    fetcher.resolve(result('x'));
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.deepEqual([r1.source, r2.source], ['shared', null]);
    assert.equal(fetcher.calls, 1);
    assert.equal(checks, 1);
  });

  test('查目錄期間別的請求已打完 YouTube（寫進 L1）：用 L1，不再打一次', async () => {
    const { cache } = setup();
    let releaseLocal!: (v: null) => void;
    const slowLocal = () => new Promise<null>((res) => (releaseLocal = res));
    const fetcher = countingFetcher();
    let checks = 0;
    const p1 = cache.get('d', undefined, fetcher, () => checks++, undefined, slowLocal);
    await settle();
    // 例如站內結果的「載入更多」：不查目錄，直接打 YouTube 並寫入 L1
    const r2 = await cache.get('d', undefined, fetcher, () => checks++);
    assert.equal(r2.source, null);
    releaseLocal(null);
    const r1 = await p1;
    assert.equal(r1.source, 'memory');
    assert.equal(fetcher.calls, 1);
    assert.equal(checks, 1);
  });
});

describe('SearchCache 命中計數與清除', () => {
  test('L1 命中累積後由 flushHits 寫回 hit_count', async () => {
    const { db, cache } = setup();
    await cache.get('hot', undefined, countingFetcher());
    await settle();
    await cache.get('hot', undefined, countingFetcher());
    await cache.get('hot midi', undefined, countingFetcher());
    assert.equal(db.rows.get(cache.key('hot'))!.hit_count, 0, '命中先累積在記憶體');
    cache.flushHits();
    await settle();
    assert.equal(db.rows.get(cache.key('hot'))!.hit_count, 2);
    cache.flushHits(); // 沒有累積時不做事
    await settle();
    assert.equal(db.rows.get(cache.key('hot'))!.hit_count, 2);
  });

  test('purge(「卡農」) 同時清掉「卡農 midi」的 L1 與 L2', async () => {
    const { db, cache } = setup();
    await cache.get('卡農 midi', undefined, countingFetcher());
    await cache.get('卡農', 'PAGE2', countingFetcher());
    await settle();
    assert.equal(db.rows.size, 2);
    const r = await cache.purge('卡農');
    assert.deepEqual(r, { memory: 2, database: 2 });
    const fetcher = countingFetcher();
    assert.equal((await cache.get('卡農 MIDI', undefined, fetcher)).source, null);
  });
});
