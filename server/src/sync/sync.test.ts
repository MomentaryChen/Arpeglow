import { randomBytes } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import { songKey } from '@arpeglow/midi-core/songLibrary';
import { hashBytes } from '@arpeglow/midi-core/songKey';
import type { ChangesPage, RemoteItem } from '@arpeglow/midi-core/sync/types';
import { Db } from '../db.js';
import { errorHandler } from '../errors.js';
import { ajvOptions, allowEmptyJsonBody } from '../http.js';
import { RateLimiter } from '../limits.js';
import { loadAccountConfig } from '../account/config.js';
import { registerAccountRoutes } from '../account/routes.js';
import { createAccountService, type AccountService } from '../account/service.js';
import { AccountStore } from '../account/store.js';
import type { RouteDeps } from '../routes/deps.js';
import { registerSyncRoutes, type SyncRouteOptions } from '../routes/sync.js';
import { BLOB_EXPORT_CHUNK, exportLines } from './export.js';
import { apiRateLimitHook } from './index.js';
import { Semaphore } from './semaphore.js';
import { SyncStore, writeAccepted } from './store.js';

/**
 * 雲端同步 API 的測試（docs/account-sync-design.md §7、§12）。
 *
 * 第一組不需要資料庫（閘門、版本規則、沒登入、CSRF）。第二組要 TEST_DATABASE_URL（或 DATABASE_URL），例如
 *   TEST_DATABASE_URL=postgres://yt2midi:yt2midi@localhost:5433/yt2midi pnpm --filter ./server test
 * 資料庫是共用的：帳號用隨機的 stub subject（t-<run>-…），結束時只刪自己建立的帳號（sync_items、練習人跟著 cascade）。
 */

const DB_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const ORIGIN = 'https://app.test';
const RUN = randomBytes(4).toString('hex');
const MB = 1024 * 1024;

const silent = { info() {}, warn() {}, error() {}, fatal() {}, debug() {}, trace() {}, child: () => silent } as unknown as FastifyBaseLogger;

const limiters = (over: Partial<Record<string, RateLimiter>> = {}) =>
  ({
    authStart: new RateLimiter(1000, 60_000),
    authCallback: new RateLimiter(1000, 60_000),
    syncWrite: new RateLimiter(100_000, 60_000),
    syncBlob: new RateLimiter(100_000, 60_000),
    syncRead: new RateLimiter(100_000, 60_000),
    ...over,
  }) as unknown as RouteDeps['limits'];

async function buildApp(db: Db, account: AccountService, opts: SyncRouteOptions & { limits?: RouteDeps['limits']; apiLimit?: RateLimiter } = {}) {
  const a = Fastify({ ajv: ajvOptions });
  allowEmptyJsonBody(a);
  a.setErrorHandler(errorHandler);
  if (opts.apiLimit) a.addHook('onRequest', apiRateLimitHook(opts.apiLimit, account));
  const deps = { db, account, limits: opts.limits ?? limiters() } as unknown as Pick<RouteDeps, 'db' | 'account' | 'limits'>;
  registerAccountRoutes(a, deps);
  registerSyncRoutes(a, deps, opts);
  await a.ready();
  return a;
}

// ---------- 不需要資料庫 ----------

describe('Semaphore', () => {
  test('同時最多 size 個；放掉後交給排隊的；release 重複呼叫只算一次', async () => {
    const s = new Semaphore(2, { waitMs: 1000, maxQueue: 4 });
    const r1 = (await s.acquire())!;
    const r2 = (await s.acquire())!;
    assert.equal(s.inUse, 2);
    const third = s.acquire();
    assert.equal(s.waiting, 1);
    r1();
    r1();
    const r3 = await third;
    assert.ok(r3);
    assert.equal(s.inUse, 2);
    r2();
    r3!();
    assert.equal(s.inUse, 0);
  });

  test('等太久或隊伍滿了回 null', async () => {
    const s = new Semaphore(1, { waitMs: 20, maxQueue: 1 });
    const r = (await s.acquire())!;
    const waiting = s.acquire();
    assert.equal(await s.acquire(), null, '隊伍滿了');
    assert.equal(await waiting, null, '逾時');
    assert.equal(s.waiting, 0);
    r();
    assert.equal(s.inUse, 0);
  });
});

describe('writeAccepted（§7.2）', () => {
  test('版本相同、不存在且 0、tombstone 且 0', () => {
    assert.equal(writeAccepted(null, 0), true);
    assert.equal(writeAccepted(null, 3), false);
    assert.equal(writeAccepted({ version: 5, deleted: false }, 5), true);
    assert.equal(writeAccepted({ version: 5, deleted: false }, 4), false);
    assert.equal(writeAccepted({ version: 5, deleted: false }, 0), false);
    assert.equal(writeAccepted({ version: 5, deleted: true }, 0), true);
    assert.equal(writeAccepted({ version: 5, deleted: true }, 5), true);
    assert.equal(writeAccepted({ version: 5, deleted: true }, 3), false);
  });
});

describe('同步路由（沒有資料庫）', () => {
  let app: FastifyInstance;
  before(async () => {
    const db = new Db(silent, undefined);
    const account = createAccountService({ db, config: loadAccountConfig({ PUBLIC_ORIGIN: ORIGIN, AUTH_STUB: '1' }), cookieSecure: true });
    app = await buildApp(db, account);
  });
  after(() => app.close());

  test('沒登入一律 401', async () => {
    const h = { origin: ORIGIN, 'content-type': 'application/json' };
    const cases = [
      { method: 'GET', url: '/api/sync/changes' },
      { method: 'PUT', url: '/api/sync/items/chordSheet/a', headers: h, payload: { baseVersion: 0, data: {} } },
      { method: 'DELETE', url: '/api/sync/items/chordSheet/a?baseVersion=1', headers: { origin: ORIGIN } },
      { method: 'PUT', url: '/api/sync/blobs/song/a', headers: { origin: ORIGIN, 'content-type': 'application/octet-stream' }, payload: Buffer.from('x') },
      { method: 'GET', url: '/api/sync/blobs/song/a' },
      { method: 'GET', url: '/api/account/export' },
    ] as const;
    for (const c of cases) {
      const r = await app.inject(c as never);
      assert.equal(r.statusCode, 401, `${c.method} ${c.url}: ${r.body}`);
      assert.equal(r.json().error, 'UNAUTHORIZED');
    }
  });

  test('CSRF：寫入沒有 Origin 403；Content-Type 不對 415（blob 路由才接受 octet-stream）', async () => {
    let r = await app.inject({ method: 'PUT', url: '/api/sync/items/chordSheet/a', payload: { baseVersion: 0, data: {} } });
    assert.equal(r.statusCode, 403);
    assert.equal(r.json().error, 'BAD_ORIGIN');
    r = await app.inject({ method: 'DELETE', url: '/api/sync/items/chordSheet/a?baseVersion=1', headers: { origin: 'https://evil.test' } });
    assert.equal(r.statusCode, 403);
    r = await app.inject({
      method: 'PUT',
      url: '/api/sync/items/chordSheet/a',
      headers: { origin: ORIGIN, 'content-type': 'application/octet-stream' },
      payload: Buffer.from('{}'),
    });
    assert.equal(r.statusCode, 415);
    r = await app.inject({
      method: 'PUT',
      url: '/api/sync/blobs/song/a',
      headers: { origin: ORIGIN, 'content-type': 'text/plain' },
      payload: 'x',
    });
    assert.equal(r.statusCode, 415);
  });
});

// ---------- PostgreSQL ----------

describe('同步路由（PostgreSQL）', { skip: DB_URL ? false : '沒有 TEST_DATABASE_URL / DATABASE_URL' }, () => {
  let db: Db;
  let account: AccountService;
  let app: FastifyInstance;
  let n = 0;
  const QUOTAS = { accountBytes: 50 * MB, totalBytes: Number.MAX_SAFE_INTEGER };

  const sql = <T = Record<string, unknown>>(text: string, params: unknown[] = []) => db.exec(async (p) => (await p.query(text, params)).rows as T[]);

  /** 建立一個新帳號（隨機 stub subject）與 session，回傳 cookie 與帳號 id */
  async function newAccount(name = 'u') {
    const subject = `t-${RUN}-${name}-${++n}`;
    const { accountId } = await db.tx((c) => AccountStore.findOrCreateAccount(c, 'stub', subject, null));
    const token = await db.exec((p) => AccountStore.createSession(p, accountId, 'web'));
    return { accountId, cookie: `arpeglow_session=${token}` };
  }
  type Acc = Awaited<ReturnType<typeof newAccount>>;

  const put = (u: Acc, c: string, id: string, baseVersion: number, data: unknown, a = app) =>
    a.inject({ method: 'PUT', url: `/api/sync/items/${c}/${id}`, headers: { cookie: u.cookie, origin: ORIGIN }, payload: { baseVersion, data } as never });
  const del = (u: Acc, c: string, id: string, baseVersion: number, a = app) =>
    a.inject({ method: 'DELETE', url: `/api/sync/items/${c}/${id}?baseVersion=${baseVersion}`, headers: { cookie: u.cookie, origin: ORIGIN } });
  const putBlob = (u: Acc, c: string, id: string, bytes: Buffer, a = app) =>
    a.inject({
      method: 'PUT',
      url: `/api/sync/blobs/${c}/${id}`,
      headers: { cookie: u.cookie, origin: ORIGIN, 'content-type': 'application/octet-stream' },
      payload: bytes,
    });
  const getBlob = (u: Acc, c: string, id: string, a = app) => a.inject({ method: 'GET', url: `/api/sync/blobs/${c}/${id}`, headers: { cookie: u.cookie } });
  const changes = async (u: Acc, since = 0, limit?: number, a = app) => {
    const r = await a.inject({ method: 'GET', url: `/api/sync/changes?since=${since}${limit ? `&limit=${limit}` : ''}`, headers: { cookie: u.cookie } });
    assert.equal(r.statusCode, 200, r.body);
    return r.json() as ChangesPage;
  };
  const version = (r: { statusCode: number; body: string; json(): unknown }) => {
    assert.equal(r.statusCode, 200, r.body);
    return (r.json() as { version: number }).version;
  };
  const sheet = (title: string) => ({ title, text: '[C]la', instrument: 'guitar', createdAt: 1, updatedAt: 1 });
  const midi = (seed: string) => Buffer.from(`MThd-${seed}-${RUN}`);

  before(async () => {
    db = new Db(silent, DB_URL, 'test@sync-routes');
    assert.ok(await db.init(), '資料庫連不上或 migration 失敗');
    account = createAccountService({ db, config: loadAccountConfig({ PUBLIC_ORIGIN: ORIGIN, AUTH_STUB: '1' }), cookieSecure: true });
    app = await buildApp(db, account, { quotas: QUOTAS });
  });

  after(async () => {
    if (!db) return;
    await sql(`DELETE FROM accounts WHERE id IN (SELECT account_id FROM account_identities WHERE provider = 'stub' AND subject LIKE $1)`, [
      `t-${RUN}-%`,
    ]);
    await app?.close();
    await db.close();
  });

  test('migration 007 已套用：accounts 的三個欄位與 sync_items', async () => {
    const cols = await sql<{ c: string }>(
      `SELECT column_name AS c FROM information_schema.columns WHERE table_name = 'accounts' AND column_name LIKE 'sync_%' ORDER BY 1`,
    );
    assert.deepEqual(cols.map((r) => r.c), ['sync_bytes', 'sync_purged_seq', 'sync_seq']);
    const mig = await sql<{ name: string }>(`SELECT name FROM schema_migrations WHERE version = 7`);
    assert.equal(mig[0]?.name, '007_sync.sql');
    const idx = await sql(`SELECT 1 FROM pg_indexes WHERE indexname = 'sync_items_changes_idx'`);
    assert.equal(idx.length, 1);
  });

  test('版本：新增、更新、舊版本 409（帶目前的項目）、已存在卻送 0 也 409', async () => {
    const u = await newAccount();
    const v1 = version(await put(u, 'chordSheet', 's-1', 0, sheet('A')));
    assert.equal(v1, 1);
    const v2 = version(await put(u, 'chordSheet', 's-1', v1, sheet('B')));
    assert.equal(v2, 2);
    for (const base of [v1, 0, 99]) {
      const r = await put(u, 'chordSheet', 's-1', base, sheet('C'));
      assert.equal(r.statusCode, 409, `base ${base}`);
      const body = r.json() as { error: string; current: RemoteItem };
      assert.equal(body.error, 'CONFLICT');
      assert.equal(body.current.version, v2);
      assert.equal(body.current.deleted, false);
      assert.deepEqual(body.current.data, sheet('B'));
    }
    // 不存在卻送 baseVersion > 0：409，current 是 version 0 的 tombstone
    const missing = await put(u, 'chordSheet', 's-2', 5, sheet('X'));
    assert.equal(missing.statusCode, 409);
    const cur = (missing.json() as { current: RemoteItem }).current;
    assert.deepEqual([cur.id, cur.version, cur.deleted, cur.data], ['s-2', 0, true, null]);
  });

  test('只能新增或刪除的 collection：重送 baseVersion 0 回 200 與原本的 version，內容不變；jsonb 不接受的內容 400', async () => {
    const u = await newAccount();
    const data = { kind: 'video', ref: 'r', title: 'first', openedAt: 1 };
    const v = version(await put(u, 'history', 'h-retry', 0, data));
    assert.equal(version(await put(u, 'history', 'h-retry', 0, { ...data, title: 'second' })), v);
    const page = await changes(u);
    assert.equal(page.items.length, 1);
    assert.equal((page.items[0].data as { title: string }).title, 'first');
    // chordSheet 不一樣：已存在送 0 是衝突（上面的測試）
    const bad = await app.inject({
      method: 'PUT',
      url: '/api/sync/items/chordSheet/s-sur',
      headers: { cookie: u.cookie, origin: ORIGIN, 'content-type': 'application/json' },
      payload: '{"baseVersion":0,"data":{"title":"\\ud83d"}}',
    });
    assert.equal(bad.statusCode, 400, bad.body);
    assert.equal(bad.json().error, 'INVALID_REQUEST');
  });

  test('changes：依 version、cursor、limit 與 more；帳號之間互不可見（同一個 id 是兩列）', async () => {
    const u = await newAccount();
    const other = await newAccount();
    for (let i = 0; i < 3; i++) version(await put(u, 'history', `h-${i}`, 0, { kind: 'video', ref: `v${i}`, title: 't', openedAt: i }));
    version(await put(other, 'history', 'h-0', 0, { kind: 'video', ref: 'other', title: 'o', openedAt: 0 }));
    const p1 = await changes(u, 0, 2);
    assert.deepEqual(p1.items.map((i) => i.id), ['h-0', 'h-1']);
    assert.equal(p1.cursor, 2);
    assert.equal(p1.more, true);
    assert.equal(p1.resync, false);
    const p2 = await changes(u, p1.cursor, 2);
    assert.deepEqual(p2.items.map((i) => i.id), ['h-2']);
    assert.equal(p2.more, false);
    const p3 = await changes(u, p2.cursor);
    assert.deepEqual(p3, { items: [], cursor: p2.cursor, more: false, resync: false });
    const o = await changes(other);
    assert.equal(o.items.length, 1);
    assert.equal((o.items[0].data as { ref: string }).ref, 'other');
    const item = p1.items[0];
    assert.equal(item.collection, 'history');
    assert.equal(item.hasBlob, false);
    assert.equal(item.blobSize, 0);
    assert.match(item.updatedAt, /Z$/);
  });

  test('刪除：留下 tombstone；版本不符 409；重送 200；不存在 404；tombstone 用 0 可以復活', async () => {
    const u = await newAccount();
    const v1 = version(await put(u, 'chordSheet', 's-del', 0, sheet('A')));
    assert.equal((await del(u, 'chordSheet', 's-del', v1 + 5)).statusCode, 409);
    const v2 = version(await del(u, 'chordSheet', 's-del', v1));
    assert.ok(v2 > v1);
    assert.equal(version(await del(u, 'chordSheet', 's-del', v1)), v2, '已經刪除：重送回同一個 version');
    assert.equal((await del(u, 'chordSheet', 'nope', 0)).statusCode, 404);
    const page = await changes(u);
    assert.deepEqual(page.items.map((i) => [i.id, i.deleted, i.data]), [['s-del', true, null]]);
    // tombstone：舊的 baseVersion 409，0 可以復活
    const stale = await put(u, 'chordSheet', 's-del', v1, sheet('B'));
    assert.equal(stale.statusCode, 409);
    assert.equal((stale.json() as { current: RemoteItem }).current.deleted, true);
    const v3 = version(await put(u, 'chordSheet', 's-del', 0, sheet('again')));
    assert.ok(v3 > v2);
    const live = await changes(u, v2);
    assert.deepEqual(live.items.map((i) => [i.id, i.deleted]), [['s-del', false]]);
  });

  test('blob：先寫 meta；雜湊不符 400 HASH_MISMATCH；上傳後 version + 1、hasBlob；重送不變；下載原樣', async () => {
    const u = await newAccount();
    const bytes = midi('song');
    const key = songKey(bytes);
    assert.equal((await putBlob(u, 'song', key, bytes)).statusCode, 404, 'meta 還沒寫');
    const v1 = version(await put(u, 'song', key, 0, { title: 'S', addedAt: 1 }));
    const bad = await putBlob(u, 'song', key, Buffer.concat([bytes, Buffer.from('!')]));
    assert.equal(bad.statusCode, 400);
    assert.equal(bad.json().error, 'HASH_MISMATCH');
    const v2 = version(await putBlob(u, 'song', key, bytes));
    assert.equal(v2, v1 + 1);
    assert.equal(version(await putBlob(u, 'song', key, bytes)), v2, '一樣的 blob：不變');
    const item = (await changes(u, v1)).items[0];
    assert.equal(item.hasBlob, true);
    assert.equal(item.blobSize, bytes.length);
    const g = await getBlob(u, 'song', key);
    assert.equal(g.statusCode, 200);
    assert.equal(g.headers['content-type'], 'application/octet-stream');
    assert.ok(g.rawPayload.equals(bytes));
    // meta 更新保留 blob
    version(await put(u, 'song', key, v2, { title: 'S2', addedAt: 1 }));
    assert.ok((await getBlob(u, 'song', key)).rawPayload.equals(bytes));
    // 其他帳號拿不到
    const other = await newAccount();
    assert.equal((await getBlob(other, 'song', key)).statusCode, 404);
    // 沒有 blob 的 collection、不認得的 collection
    assert.equal((await putBlob(u, 'chordSheet', 'x', bytes)).statusCode, 404);
    assert.equal((await put(u, 'nope', 'x', 0, {})).statusCode, 404);
    assert.equal((await put(u, 'chordSheet', 'bad%2Fid', 0, {})).statusCode, 400);

    const tab = Buffer.from(`tab-${RUN}`);
    const tabId = hashBytes(tab);
    version(await put(u, 'tabFile', tabId, 0, { name: 't.gp', kind: 'tab', addedAt: 1 }));
    // TAB 檔用 hashBytes 檢查：拿 songKey 當 id 一定不符
    const wrongFn = await putBlob(u, 'tabFile', songKey(tab), tab);
    assert.equal(wrongFn.statusCode, 400);
    assert.equal(wrongFn.json().error, 'HASH_MISMATCH');
    version(await putBlob(u, 'tabFile', tabId, tab));

    // 刪除後 blob 跟著消失；復活的項目要重新上傳
    const cur = (await changes(u)).items.find((i) => i.id === tabId)!;
    version(await del(u, 'tabFile', tabId, cur.version));
    assert.equal((await getBlob(u, 'tabFile', tabId)).statusCode, 404);
    version(await put(u, 'tabFile', tabId, 0, { name: 't.gp', kind: 'tab', addedAt: 1 }));
    const back = (await changes(u)).items.find((i) => i.id === tabId)!;
    assert.equal(back.hasBlob, false);
  });

  test('sync_bytes 與 /api/account/me 的 usage.bytes 等於所有項目的 data + blob', async () => {
    const u = await newAccount();
    const bytes = midi('usage');
    const key = songKey(bytes);
    const data = { title: 'U', addedAt: 1 };
    version(await put(u, 'song', key, 0, data));
    version(await putBlob(u, 'song', key, bytes));
    const v = version(await put(u, 'chordSheet', 's-u', 0, sheet('U')));
    const expected = Buffer.byteLength(JSON.stringify(data)) + bytes.length + Buffer.byteLength(JSON.stringify(sheet('U')));
    const me = await app.inject({ method: 'GET', url: '/api/account/me', headers: { cookie: u.cookie } });
    assert.equal(me.json().usage.bytes, expected);
    const sum = await sql<{ n: number }>(`SELECT sum(size)::int AS n FROM sync_items WHERE account_id = $1`, [u.accountId]);
    assert.equal(sum[0].n, expected);
    version(await del(u, 'chordSheet', 's-u', v));
    const after = await sql<{ b: string }>(`SELECT sync_bytes AS b FROM accounts WHERE id = $1`, [u.accountId]);
    assert.equal(Number(after[0].b), expected - Buffer.byteLength(JSON.stringify(sheet('U'))));
  });

  test('上限：data 太大 413 PAYLOAD_TOO_LARGE；帳號容量 413 QUOTA_EXCEEDED；全站容量只擋 blob（507 STORAGE_FULL）', async () => {
    const u = await newAccount();
    const big = await put(u, 'chordPractice', 'p-big', 0, { title: 'x'.repeat(5000), instrument: 'guitar', startedAt: 1 });
    assert.equal(big.statusCode, 413);
    assert.equal(big.json().error, 'PAYLOAD_TOO_LARGE');

    const small = await buildApp(db, account, { quotas: { accountBytes: 300, totalBytes: Number.MAX_SAFE_INTEGER } });
    try {
      version(await put(u, 'chordSheet', 's-q1', 0, sheet('x'.repeat(100)), small));
      const over = await put(u, 'chordSheet', 's-q2', 0, sheet('y'.repeat(200)), small);
      assert.equal(over.statusCode, 413);
      assert.equal(over.json().error, 'QUOTA_EXCEEDED');
    } finally {
      await small.close();
    }

    const full = await buildApp(db, account, { quotas: { accountBytes: 50 * MB, totalBytes: 1 } });
    try {
      const bytes = midi('full');
      const key = songKey(bytes);
      version(await put(u, 'song', key, 0, { title: 'F', addedAt: 1 }, full));
      const r = await putBlob(u, 'song', key, bytes, full);
      assert.equal(r.statusCode, 507);
      assert.equal(r.json().error, 'STORAGE_FULL');
    } finally {
      await full.close();
    }
  });

  test('筆數：chordSheet 到上限 413 TOO_MANY_ITEMS；history 超過上限刪最舊的（變成 tombstone）', async () => {
    const u = await newAccount();
    // 直接塞 1,000 筆（每筆不同 version），再用 API 新增第 1,001 筆
    await sql(
      `INSERT INTO sync_items (account_id, collection, item_id, version, data, size)
       SELECT $1, 'chordSheet', 'bulk-' || g, g, '{}'::jsonb, 2 FROM generate_series(1, 1000) g`,
      [u.accountId],
    );
    await sql(`UPDATE accounts SET sync_seq = 1000, sync_bytes = 2000 WHERE id = $1`, [u.accountId]);
    const r = await put(u, 'chordSheet', 's-1001', 0, sheet('over'));
    assert.equal(r.statusCode, 413);
    assert.equal(r.json().error, 'TOO_MANY_ITEMS');
    // 已存在的照樣可以更新
    version(await put(u, 'chordSheet', 'bulk-5', 5, sheet('ok')));

    // history 上限 500：塞 500 筆（openedAt 1000…1499），再新增一筆較新的 → openedAt 最小的那筆變成 tombstone
    await sql(
      `INSERT INTO sync_items (account_id, collection, item_id, version, data, size)
       SELECT $1, 'history', 'h-' || g, 2000 + g, jsonb_build_object('kind', 'video', 'ref', 'r' || g, 'title', 't', 'openedAt', 1000 + g), 10
         FROM generate_series(0, 499) g`,
      [u.accountId],
    );
    await sql(`UPDATE accounts SET sync_seq = 3000, sync_bytes = sync_bytes + 5000 WHERE id = $1`, [u.accountId]);
    const v = version(await put(u, 'history', 'h-new', 0, { kind: 'video', ref: 'new', title: 'n', openedAt: 9999 }));
    const page = await changes(u, v - 1);
    assert.deepEqual(page.items.map((i) => [i.id, i.deleted]), [
      ['h-new', false],
      ['h-0', true],
    ]);
    const live = await sql<{ n: number }>(`SELECT count(*)::int AS n FROM sync_items WHERE account_id = $1 AND collection = 'history' AND NOT deleted`, [
      u.accountId,
    ]);
    assert.equal(live[0].n, 500);
    // 新的一筆本身就是最舊的：它立刻變成 tombstone，保留的仍是最新的 500 筆
    const v2 = version(await put(u, 'history', 'h-old', 0, { kind: 'video', ref: 'old', title: 'o', openedAt: 1 }));
    const p2 = await changes(u, v2 - 1);
    assert.deepEqual(p2.items.map((i) => [i.id, i.deleted]), [['h-old', true]]);
  });

  test('練習成績與段落熟練度：收得下、依 data.at 刪最舊的（不是依寫入順序）；熟練度可以改，舊版本 409；匯出看得到', async () => {
    const u = await newAccount();
    for (const [c, max] of [['rhythmScore', 5000], ['waitScore', 5000], ['sectionMastery', 1000]] as const) {
      // 先寫入的時間反而比較新：at = 上限 … 1
      const base = c === 'rhythmScore' ? 0 : c === 'waitScore' ? 10_000 : 20_000;
      await sql(
        `INSERT INTO sync_items (account_id, collection, item_id, version, data, size)
         SELECT $1, $2, 'b-' || g, $3 + g, jsonb_build_object('at', $4 + 1 - g), 10 FROM generate_series(1, $4) g`,
        [u.accountId, c, base, max],
      );
      await sql(`UPDATE accounts SET sync_seq = $2, sync_bytes = sync_bytes + $3 WHERE id = $1`, [u.accountId, base + max, max * 10]);
      const v = version(await put(u, c, 'new', 0, { at: 99_999 }));
      assert.deepEqual((await changes(u, v - 1)).items.map((i) => [i.collection, i.id, i.deleted]), [
        [c, 'new', false],
        [c, `b-${max}`, true],
      ]);
      // 只能新增的重送 baseVersion 0 不算衝突；熟練度要帶對的版本才能改
      assert.equal((await put(u, c, 'new', 0, { at: 100_000 })).statusCode, c === 'sectionMastery' ? 409 : 200);
    }
    const cur = (await changes(u, 21_000)).items.find((i) => i.id === 'new')!;
    version(await put(u, 'sectionMastery', 'new', cur.version, { at: 100_000 }));
    const r = await app.inject({ method: 'GET', url: '/api/account/export', headers: { cookie: u.cookie } });
    const items = r.body.trimEnd().split('\n').map((l) => JSON.parse(l)).filter((l) => l.type === 'syncItem' && l.id === 'new');
    assert.deepEqual(items.map((i) => [i.collection, i.data.at]), [['rhythmScore', 99_999], ['sectionMastery', 100_000], ['waitScore', 99_999]]);
  });

  test('resync：tombstone 清掉後舊的 cursor 要重拉；since = 0 不會 resync；cursor 比伺服器新也 resync', async () => {
    const u = await newAccount();
    const v1 = version(await put(u, 'chordSheet', 's-r1', 0, sheet('A')));
    version(await put(u, 'chordSheet', 's-r2', 0, sheet('B')));
    const vDel = version(await del(u, 'chordSheet', 's-r1', v1));
    // 只把自己的 tombstone 往回改到 401 天前，再只清這個帳號
    await sql(`UPDATE sync_items SET updated_at = now() - interval '401 days' WHERE account_id = $1 AND deleted`, [u.accountId]);
    assert.equal(await db.exec((p) => SyncStore.purgeTombstones(p, 400, u.accountId)), 1);
    const acc = await sql<{ p: string }>(`SELECT sync_purged_seq AS p FROM accounts WHERE id = $1`, [u.accountId]);
    assert.equal(Number(acc[0].p), vDel);
    assert.deepEqual(await changes(u, 1), { items: [], cursor: 0, more: false, resync: true });
    const full = await changes(u, 0);
    assert.equal(full.resync, false);
    assert.deepEqual(full.items.map((i) => i.id), ['s-r2']);
    assert.equal((await changes(u, vDel)).resync, false);
    assert.equal((await changes(u, vDel + 100)).resync, true, 'cursor 比 sync_seq 新（資料庫還原）');
    // 每日工作的預設呼叫（不限帳號、400 天）：跑得起來；共用資料庫裡不會有這麼舊的資料
    assert.ok((await db.exec((p) => SyncStore.purgeTombstones(p))) >= 0);
  });

  test('blob 閘門：兩個名額都被佔用時回 503 SERVER_BUSY + Retry-After；請求結束後放掉名額', async () => {
    const gate = new Semaphore(2, { waitMs: 30, maxQueue: 4 });
    const a = await buildApp(db, account, { gate, quotas: QUOTAS });
    try {
      const u = await newAccount();
      const bytes = midi('gate');
      const key = songKey(bytes);
      version(await put(u, 'song', key, 0, { title: 'G', addedAt: 1 }, a));
      const r1 = (await gate.acquire())!;
      const r2 = (await gate.acquire())!;
      for (const r of [await putBlob(u, 'song', key, bytes, a), await getBlob(u, 'song', key, a)]) {
        assert.equal(r.statusCode, 503);
        assert.equal(r.json().error, 'SERVER_BUSY');
        assert.ok(Number(r.headers['retry-after']) > 0);
      }
      r1();
      version(await putBlob(u, 'song', key, bytes, a));
      assert.equal(gate.inUse, 1, '上傳完已放掉名額');
      // 排隊中拿到名額
      const waiting = getBlob(u, 'song', key, a);
      r2();
      assert.equal((await waiting).statusCode, 200);
      assert.equal(gate.inUse, 0);
      // 錯誤（雜湊不符）也會放掉
      assert.equal((await putBlob(u, 'song', key, Buffer.from('zz'), a)).statusCode, 400);
      assert.equal(gate.inUse, 0);
    } finally {
      await a.close();
    }
  });

  test('限流：每個帳號分開計算，429 帶 Retry-After；全站 IP 限流跳過有 session 的 /api/sync', async () => {
    const a = await buildApp(db, account, {
      quotas: QUOTAS,
      limits: limiters({ syncWrite: new RateLimiter(2, 60_000), syncRead: new RateLimiter(1, 60_000) }),
      apiLimit: new RateLimiter(2, 60_000),
    });
    try {
      const u = await newAccount();
      const other = await newAccount();
      version(await put(u, 'history', 'rl-1', 0, { kind: 'video', ref: 'a', title: 't', openedAt: 1 }, a));
      version(await put(u, 'history', 'rl-2', 0, { kind: 'video', ref: 'b', title: 't', openedAt: 2 }, a));
      const r = await put(u, 'history', 'rl-3', 0, { kind: 'video', ref: 'c', title: 't', openedAt: 3 }, a);
      assert.equal(r.statusCode, 429);
      assert.equal(r.json().error, 'RATE_LIMITED');
      assert.ok(Number(r.headers['retry-after']) > 0);
      // 另一個帳號不受影響（全站 IP 限流也已經用掉 3 次，但有 session 的 /api/sync 不算）
      version(await put(other, 'history', 'rl-1', 0, { kind: 'video', ref: 'a', title: 't', openedAt: 1 }, a));
      await changes(u, 0, undefined, a);
      const read = await a.inject({ method: 'GET', url: '/api/sync/changes', headers: { cookie: u.cookie } });
      assert.equal(read.statusCode, 429);
      // 沒有 session：照 IP 限流（每分鐘 2 次）
      const anon = [];
      for (let i = 0; i < 3; i++) anon.push((await a.inject({ method: 'GET', url: '/api/sync/changes' })).statusCode);
      assert.deepEqual(anon, [401, 401, 429]);
    } finally {
      await a.close();
    }
  });

  test('匯出：NDJSON 串流，包含同步項目（blob 是 base64）、練習人與練習紀錄；不含 tombstone', async () => {
    const u = await newAccount();
    // 比一段還大的 TAB 檔：base64 分段接起來要能還原
    const tab = randomBytes(BLOB_EXPORT_CHUNK * 2 + 1234);
    const tabId = hashBytes(tab);
    version(await put(u, 'tabFile', tabId, 0, { name: 'big.gp', kind: 'tab', addedAt: 1 }));
    version(await putBlob(u, 'tabFile', tabId, tab));
    const v = version(await put(u, 'chordSheet', 's-x', 0, sheet('匯出')));
    version(await put(u, 'chordSheet', 's-gone', 0, sheet('gone')));
    version(await del(u, 'chordSheet', 's-gone', v + 1));
    const playerId = crypto.randomUUID();
    await sql(`INSERT INTO practice_players (id, visitor_id, nickname, account_id) VALUES ($1, $2, 'kid', $3)`, [playerId, crypto.randomUUID(), u.accountId]);
    await sql(
      `INSERT INTO practice_sessions (id, player_id, song_key, hand, start_step, steps, total_steps, clean_steps, correct, wrong, elapsed_ms)
       VALUES ($1, $2, 'k', 'both', 0, 1, 1, 1, 1, 0, 100)`,
      [crypto.randomUUID(), playerId],
    );

    const r = await app.inject({ method: 'GET', url: '/api/account/export', headers: { cookie: u.cookie } });
    assert.equal(r.statusCode, 200);
    assert.match(String(r.headers['content-type']), /^application\/x-ndjson/);
    assert.match(String(r.headers['content-disposition']), /^attachment; filename="arpeglow-export-\d{4}-\d{2}-\d{2}\.ndjson"$/);
    assert.equal(r.headers['content-length'], undefined, '串流，不是先組好整份');
    const lines = r.body.trimEnd().split('\n').map((l) => JSON.parse(l));
    assert.equal(lines[0].type, 'account');
    assert.equal(lines[0].account.id, u.accountId);
    const items = lines.filter((l) => l.type === 'syncItem');
    assert.deepEqual(items.map((i) => i.id).sort(), ['s-x', tabId].sort());
    const t = items.find((i) => i.id === tabId);
    assert.ok(Buffer.from(t.blob, 'base64').equals(tab));
    assert.equal(items.find((i) => i.id === 's-x').blob, null);
    assert.equal(items.find((i) => i.id === 's-x').data.title, '匯出');
    assert.deepEqual(lines.filter((l) => l.type === 'practicePlayer').map((l) => l.nickname), ['kid']);
    const s = lines.filter((l) => l.type === 'practiceSession');
    assert.equal(s.length, 1);
    assert.equal(s[0].playerId, playerId);
    assert.equal(s[0].songKey, 'k');

    // 分段送出：大 blob 不會變成一整塊字串
    const gate = new Semaphore(2);
    let chunks = 0;
    let max = 0;
    for await (const c of exportLines(db, u.accountId, gate)) {
      chunks++;
      max = Math.max(max, c.length);
    }
    assert.ok(chunks >= 8, `chunks ${chunks}`);
    assert.ok(max <= Math.ceil(BLOB_EXPORT_CHUNK / 3) * 4, `最大一段 ${max}`);
    assert.equal(gate.inUse, 0);

    // 閘門滿、隊伍也滿（acquire 立刻回 null）：匯出要真的等，不能卡死事件迴圈；名額放出來後完成
    const full = new Semaphore(1, { waitMs: 10_000, maxQueue: 0 });
    const held = (await full.acquire())!;
    setTimeout(held, 300);
    let n = 0;
    for await (const _ of exportLines(db, u.accountId, full)) n++;
    assert.ok(n >= 8);
    assert.equal(full.inUse, 0);
  });
});
