import { randomBytes } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import { songKey } from '@arpeglow/midi-core/songLibrary';
import type { ChangesPage } from '@arpeglow/midi-core/sync/types';
import { registerAdmin } from '../admin.js';
import { Audit } from '../audit.js';
import { AdminStore, SESSION_COOKIE } from '../auth.js';
import { Db } from '../db.js';
import { errorHandler } from '../errors.js';
import { ajvOptions, allowEmptyJsonBody } from '../http.js';
import { RateLimiter } from '../limits.js';
import type { RouteDeps } from '../routes/deps.js';
import { registerAdminAccountRoutes } from '../routes/adminAccounts.js';
import { registerSyncRoutes } from '../routes/sync.js';
import { Settings } from '../settings.js';
import { SyncStore } from '../sync/store.js';
import { loadAccountConfig } from './config.js';
import { registerNoticeRoutes } from './noticeRoutes.js';
import { registerAccountRoutes } from './routes.js';
import { createAccountService, type AccountService } from './service.js';

/**
 * 下架通知、停用帳號、站內通知（docs/account-sync-design.md §10.1）。
 * 真的 PostgreSQL、真的 registerAdmin hook（session + CSRF）、stub provider。
 *
 * 需要 TEST_DATABASE_URL（或 DATABASE_URL），例如
 *   TEST_DATABASE_URL=postgres://yt2midi:yt2midi@localhost:5433/yt2midi pnpm --filter ./server test
 * 資料庫是共用的：帳號用隨機的 stub subject、管理者用隨機帳號名稱，結束時只刪自己的資料（含稽核紀錄）。
 */

const DB_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const ORIGIN = 'https://app.test';
const RUN = randomBytes(4).toString('hex');
const ADMIN = `t-${RUN}-g9`;

const silent = { info() {}, warn() {}, error() {}, fatal() {}, debug() {}, trace() {}, child: () => silent } as unknown as FastifyBaseLogger;

describe('下架通知與停用帳號（PostgreSQL）', { skip: DB_URL ? false : '沒有 TEST_DATABASE_URL / DATABASE_URL' }, () => {
  let db: Db;
  let app: FastifyInstance;
  let account: AccountService;
  let adminCookie = '';

  type Res = { statusCode: number; headers: Record<string, unknown>; body: string; json: () => any };
  const sql = async <T = Record<string, any>>(text: string, params: unknown[] = []) => db.exec(async (p) => (await p.query(text, params)).rows as T[]);
  const cookieValue = (r: Res, name: string) => {
    const h = r.headers['set-cookie'];
    const all = h === undefined ? [] : Array.isArray(h) ? (h as string[]) : [String(h)];
    const c = all.find((s) => s.startsWith(`${name}=`));
    return c ? decodeURIComponent(c.slice(name.length + 1).split(';')[0]) : undefined;
  };
  const pathOf = (url: string) => {
    const u = new URL(url);
    return u.pathname + u.search + u.hash;
  };

  /** stub provider 完整登入；回傳最後一個導向網址（含 #signin=…）與 session token */
  async function signInFlow(name: string): Promise<{ location: string; token?: string }> {
    const start = (await app.inject({ method: 'GET', url: `/api/auth/stub/start?${new URLSearchParams({ subject: `t-${RUN}-${name}` })}` })) as Res;
    const flow = cookieValue(start, 'arpeglow_login')!;
    const auth = (await app.inject({ method: 'GET', url: pathOf(String(start.headers.location)) })) as Res;
    const cb = (await app.inject({ method: 'GET', url: pathOf(String(auth.headers.location)), headers: { cookie: `arpeglow_login=${flow}` } })) as Res;
    return { location: String(cb.headers.location), token: cookieValue(cb, 'arpeglow_session') };
  }
  async function signIn(name: string) {
    const { token, location } = await signInFlow(name);
    assert.ok(token, `登入失敗：${location}`);
    const me = await app.inject({ method: 'GET', url: '/api/account/me', headers: { cookie: `arpeglow_session=${token}` } });
    return { cookie: `arpeglow_session=${token}`, accountId: me.json().account.id as string };
  }
  type User = Awaited<ReturnType<typeof signIn>>;

  const put = (u: User, c: string, id: string, baseVersion: number, data: unknown) =>
    app.inject({ method: 'PUT', url: `/api/sync/items/${c}/${id}`, headers: { cookie: u.cookie, origin: ORIGIN }, payload: { baseVersion, data } as never });
  const changes = async (u: User, since = 0) => (await app.inject({ method: 'GET', url: `/api/sync/changes?since=${since}`, headers: { cookie: u.cookie } })).json() as ChangesPage;
  const admin = (method: 'GET' | 'POST', url: string, body?: unknown, o: { cookie?: string | null; origin?: string | null } = {}) => {
    const headers: Record<string, string> = {};
    if (o.cookie !== null) headers.cookie = o.cookie ?? adminCookie;
    if (o.origin !== null) headers.origin = o.origin ?? ORIGIN;
    if (body !== undefined) headers['content-type'] = 'application/json';
    return app.inject({ method, url, headers, payload: body === undefined ? undefined : JSON.stringify(body) });
  };
  const auditRows = (target: string) =>
    sql<{ action: string; actor: string; detail: any; ip: string | null }>(`SELECT action, actor, detail, ip FROM admin_audit WHERE target = $1 ORDER BY id`, [target]);
  const sheet = (title: string) => ({ title, text: '[C]la la', instrument: 'guitar', createdAt: 1, updatedAt: 1 });

  before(async () => {
    db = new Db(silent, DB_URL, 'test@takedown');
    assert.ok(await db.init(), '資料庫連不上或 migration 失敗');
    account = createAccountService({ db, config: loadAccountConfig({ PUBLIC_ORIGIN: ORIGIN, AUTH_STUB: '1' }), cookieSecure: true });
    const lim = () => new RateLimiter(100_000, 60_000);
    const deps = {
      db,
      account,
      limits: { authStart: lim(), authCallback: lim(), syncWrite: lim(), syncBlob: lim(), syncRead: lim() },
    } as unknown as RouteDeps;
    app = Fastify({ ajv: ajvOptions });
    allowEmptyJsonBody(app);
    app.setErrorHandler(errorHandler);
    // 與 index.ts 相同的順序
    registerAccountRoutes(app, deps);
    registerNoticeRoutes(app, deps);
    registerSyncRoutes(app, deps, { quotas: { accountBytes: 50 * 1024 * 1024, totalBytes: Number.MAX_SAFE_INTEGER } });
    registerAdmin(app, {
      db,
      audit: new Audit(db, 730),
      settings: new Settings(db),
      adminToken: '',
      trustProxy: false,
      cookieSecure: true,
      allowedOrigins: [ORIGIN],
      secrets: { youtubeApiKey: false, adminToken: false, database: true },
    });
    registerAdminAccountRoutes(app, deps);
    await app.ready();

    // 管理者：直接建帳號與 session（登入流程本身由 admin 的測試負責）
    const user = await db.exec((p) => AdminStore.createUser(p, ADMIN, 'x', 'test'));
    assert.ok(user);
    const token = await db.exec((p) => AdminStore.createSession(p, user!.id, null, null));
    adminCookie = `${SESSION_COOKIE}=${token}`;
  });

  after(async () => {
    if (!db) return;
    await sql(`DELETE FROM accounts WHERE id IN (SELECT account_id FROM account_identities WHERE provider IN ('stub', 'stub2') AND subject LIKE $1)`, [`t-${RUN}-%`]);
    await sql(`DELETE FROM admin_audit WHERE actor = $1`, [ADMIN]);
    await sql(`DELETE FROM admin_users WHERE username = $1`, [ADMIN]);
    await app?.close();
    await db.close();
  });

  test('管理 API：沒有 session 401；寫入沒有 Origin 403、Content-Type 不對 415', async () => {
    const id = '00000000-0000-4000-8000-000000000000';
    for (const [m, url, body] of [
      ['GET', `/api/admin/accounts/${id}`, undefined],
      ['POST', `/api/admin/accounts/${id}/takedown`, { items: [], reason: 'x' }],
      ['POST', `/api/admin/accounts/${id}/close`, { reason: 'x', confirm: 'CLOSE' }],
      ['POST', `/api/admin/accounts/${id}/lift`, { collection: 'chordSheet', id: 'a', reason: 'x' }],
    ] as const) {
      const r = await admin(m, url, body, { cookie: null });
      assert.equal(r.statusCode, 401, `${m} ${url}`);
    }
    // 網址編碼過的路徑一樣要驗證（比對到的路由）
    assert.equal((await admin('GET', `/api/%61dmin/accounts/${id}`, undefined, { cookie: null })).statusCode, 401);
    // 使用者的 session 不能用在管理 API
    const u = await signIn('csrf');
    assert.equal((await admin('GET', `/api/admin/accounts/${u.accountId}`, undefined, { cookie: u.cookie })).statusCode, 401);
    assert.equal((await admin('POST', `/api/admin/accounts/${id}/takedown`, { items: [], reason: 'x' }, { origin: null })).statusCode, 403);
    assert.equal((await admin('POST', `/api/admin/accounts/${id}/takedown`, { items: [], reason: 'x' }, { origin: 'https://evil.test' })).statusCode, 403);
    const r = await app.inject({
      method: 'POST',
      url: `/api/admin/accounts/${id}/takedown`,
      headers: { cookie: adminCookie, origin: ORIGIN, 'content-type': 'text/plain' },
      payload: 'x',
    });
    assert.equal(r.statusCode, 415);
  });

  test('查詢：只有 metadata（不含內容），瀏覽紀錄不列出；查詢也寫稽核', async () => {
    const u = await signIn('lookup');
    assert.equal((await put(u, 'chordSheet', 's-1', 0, sheet('月亮代表我的心'))).statusCode, 200);
    assert.equal((await put(u, 'history', 'h-1', 0, { kind: 'video', ref: 'abc', title: '私人瀏覽', openedAt: 1 })).statusCode, 200);
    const r = await admin('GET', `/api/admin/accounts/${u.accountId}`);
    assert.equal(r.statusCode, 200, r.body);
    const v = r.json();
    assert.equal(v.account.id, u.accountId);
    assert.deepEqual(v.account.identities.map((i: any) => i.provider), ['stub']);
    assert.equal(v.items.length, 1);
    assert.equal(v.items[0].collection, 'chordSheet');
    assert.equal(v.items[0].title, '月亮代表我的心');
    assert.ok(v.items[0].size > 0);
    assert.ok(!('data' in v.items[0]) && !r.body.includes('[C]la'), '不能回傳內容');
    assert.ok(!r.body.includes('私人瀏覽'), '瀏覽紀錄不給管理者看');
    const audit = await auditRows(`account:${u.accountId}`);
    assert.deepEqual(audit.map((a) => a.action), ['account.lookup']);
    assert.equal(audit[0].actor, ADMIN);

    assert.equal((await admin('GET', '/api/admin/accounts/not-a-uuid')).statusCode, 400);
    assert.equal((await admin('GET', '/api/admin/accounts/00000000-0000-4000-8000-000000000000')).json().error, 'ACCOUNT_NOT_FOUND');
  });

  test('下架：tombstone 出現在 changes、擋住再上傳（任何 baseVersion）、通知、稽核', async () => {
    const u = await signIn('takedown');
    const v1 = (await put(u, 'chordSheet', 's-bad', 0, sheet('侵權的譜'))).json().version;
    assert.equal((await put(u, 'chordSheet', 's-ok', 0, sheet('自己寫的'))).statusCode, 200);
    const midi = Buffer.from(`MThd-${RUN}-song`);
    const key = songKey(midi);
    assert.equal((await put(u, 'song', key, 0, { name: '別人的曲子.mid', addedAt: 1 })).statusCode, 200);
    const usageBefore = await db.exec((p) => SyncStore.usageBytes(p, u.accountId));

    // 缺原因、壞的項目
    assert.equal((await admin('POST', `/api/admin/accounts/${u.accountId}/takedown`, { items: [{ collection: 'chordSheet', id: 's-bad' }] })).json().error, 'REASON_REQUIRED');
    assert.equal((await admin('POST', `/api/admin/accounts/${u.accountId}/takedown`, { items: [{ collection: 'history', id: 'x' }], reason: 'r' })).json().error, 'INVALID_ITEMS');
    const missing = await admin('POST', `/api/admin/accounts/${u.accountId}/takedown`, { items: [{ collection: 'chordSheet', id: 'nope' }], reason: 'r' });
    assert.equal(missing.statusCode, 404);
    assert.equal(missing.json().error, 'ITEM_NOT_FOUND');

    const reason = '權利人 2026/12/16 來信通知（案號 T-1）';
    const r = await admin('POST', `/api/admin/accounts/${u.accountId}/takedown`, {
      items: [
        { collection: 'chordSheet', id: 's-bad' },
        { collection: 'song', id: key },
      ],
      reason,
    });
    assert.equal(r.statusCode, 200, r.body);
    assert.equal(r.json().removed, 2);

    // 其他裝置用 cursor 拉得到 tombstone
    const page = await changes(u, v1);
    const tomb = page.items.find((i) => i.id === 's-bad');
    assert.ok(tomb?.deleted && tomb.version > v1, '下架要以新的 version 出現在 changes');
    assert.ok(page.items.find((i) => i.id === key)?.deleted);
    assert.ok((await db.exec((p) => SyncStore.usageBytes(p, u.accountId))) < usageBefore, 'sync_bytes 要扣掉');

    // 舊裝置 adoption：baseVersion 0 也不能帶回來；知道 version 的也一樣
    for (const base of [0, v1, tomb!.version]) {
      const again = await put(u, 'chordSheet', 's-bad', base, sheet('侵權的譜'));
      assert.equal(again.statusCode, 451, `baseVersion ${base}: ${again.body}`);
      assert.equal(again.json().error, 'TAKEN_DOWN');
    }
    const blob = await app.inject({
      method: 'PUT',
      url: `/api/sync/blobs/song/${key}`,
      headers: { cookie: u.cookie, origin: ORIGIN, 'content-type': 'application/octet-stream' },
      payload: midi,
    });
    assert.equal(blob.statusCode, 451);
    // 其他項目照常
    assert.equal((await put(u, 'chordSheet', 's-new', 0, sheet('新的'))).statusCode, 200);
    // tombstone 400 天後被清掉也一樣擋住
    await sql(`UPDATE sync_items SET updated_at = now() - interval '500 days' WHERE account_id = $1 AND deleted`, [u.accountId]);
    await db.exec((p) => SyncStore.purgeTombstones(p, 400, u.accountId));
    assert.equal((await put(u, 'chordSheet', 's-bad', 0, sheet('侵權的譜'))).statusCode, 451);

    // 通知
    const me = (await app.inject({ method: 'GET', url: '/api/account/me', headers: { cookie: u.cookie } })).json();
    assert.equal(me.notices.unread, 1);
    const list = (await app.inject({ method: 'GET', url: '/api/account/notices', headers: { cookie: u.cookie } })).json();
    assert.equal(list.unread, 1);
    assert.equal(list.items[0].kind, 'takedown');
    assert.equal(list.items[0].body, reason);
    assert.deepEqual(
      list.items[0].refs.map((x: any) => [x.collection, x.title]).sort(),
      [
        ['chordSheet', '侵權的譜'],
        ['song', '別人的曲子.mid'],
      ],
    );

    // 稽核：一筆，記管理者、原因、項目
    const audit = (await auditRows(`account:${u.accountId}`)).filter((a) => a.action === 'account.takedown');
    assert.equal(audit.length, 1);
    assert.equal(audit[0].detail.reason, reason);
    assert.equal(audit[0].detail.items.length, 2);

    // 管理介面看到下架紀錄，項目清單裡沒有了
    const view = (await admin('GET', `/api/admin/accounts/${u.accountId}`)).json();
    assert.deepEqual(view.takedowns.map((t: any) => t.id).sort(), [key, 's-bad'].sort());
    assert.ok(!view.items.some((i: any) => i.id === 's-bad'));

    // 解除下架：可以再上傳，並通知使用者
    assert.equal((await admin('POST', `/api/admin/accounts/${u.accountId}/lift`, { collection: 'chordSheet', id: 's-bad' })).json().error, 'REASON_REQUIRED');
    const lift = await admin('POST', `/api/admin/accounts/${u.accountId}/lift`, { collection: 'chordSheet', id: 's-bad', reason: '反通知，權利人未起訴' });
    assert.equal(lift.statusCode, 204, lift.body);
    assert.equal((await put(u, 'chordSheet', 's-bad', 0, sheet('侵權的譜'))).statusCode, 200);
    assert.equal((await admin('POST', `/api/admin/accounts/${u.accountId}/lift`, { collection: 'chordSheet', id: 's-bad', reason: 'x' })).statusCode, 404);
    assert.ok((await auditRows(`account:${u.accountId}`)).some((a) => a.action === 'account.takedown_lift'));
  });

  test('錯誤：error 與中文 message 不變，附加 detail / params 給後台翻譯', async () => {
    const u = await signIn('errors');
    const call = async (action: string, body: object) => {
      const r = await admin('POST', `/api/admin/accounts/${u.accountId}/${action}`, body);
      return [r.statusCode, r.json()];
    };
    const item = { collection: 'chordSheet', id: 'nope' };
    assert.deepEqual(await call('takedown', { items: [item], reason: 'x'.repeat(1001) }), [
      400,
      { error: 'REASON_TOO_LONG', params: { max: 1000 }, message: '原因最多 1000 字' },
    ]);
    assert.deepEqual(await call('takedown', { items: [], reason: 'r' }), [
      400,
      { error: 'INVALID_ITEMS', detail: 'INVALID_ITEMS_COUNT', params: { max: 100 }, message: 'items 需要 1–100 筆 { collection, id }' },
    ]);
    assert.deepEqual(await call('takedown', { items: [{ collection: 'history', id: 'x' }], reason: 'r' }), [
      400,
      { error: 'INVALID_ITEMS', detail: 'INVALID_ITEMS_ENTRY', message: 'collection 只能是 chordSheet / song / tabFile，id 要是同步項目的 id' },
    ]);
    assert.deepEqual(await call('takedown', { items: [item, { ...item, id: 'nope2' }], reason: 'r' }), [
      404,
      { error: 'ITEM_NOT_FOUND', params: { items: 'chordSheet/nope, chordSheet/nope2' }, message: '找不到這些項目：chordSheet/nope, chordSheet/nope2' },
    ]);
    assert.deepEqual(await call('lift', { collection: 'history', id: 'x', reason: 'r' }), [400, { error: 'INVALID_ITEMS', detail: 'INVALID_ITEM', message: '項目不正確' }]);
    assert.deepEqual(await call('lift', { ...item, reason: 'r' }), [404, { error: 'NOT_FOUND', detail: 'TAKEDOWN_NOT_FOUND', message: '這個項目沒有被下架' }]);
    assert.deepEqual(await call('close', { reason: 'r' }), [400, { error: 'CONFIRM_REQUIRED', params: { confirm: 'CLOSE' }, message: '請輸入 CLOSE 確認停用帳號' }]);
  });

  test('通知：只能讀自己的；標成已讀', async () => {
    const u = await signIn('notice-a');
    const other = await signIn('notice-b');
    await put(u, 'chordSheet', 's-x', 0, sheet('x'));
    const r = await admin('POST', `/api/admin/accounts/${u.accountId}/takedown`, { items: [{ collection: 'chordSheet', id: 's-x' }], reason: '通知' });
    const noticeId = r.json().noticeId as number;

    assert.equal((await app.inject({ method: 'GET', url: '/api/account/notices' })).statusCode, 401);
    // 別人的通知：404，也看不到
    const foreign = await app.inject({ method: 'POST', url: `/api/account/notices/${noticeId}/read`, headers: { cookie: other.cookie, origin: ORIGIN } });
    assert.equal(foreign.statusCode, 404);
    assert.equal((await app.inject({ method: 'GET', url: '/api/account/notices', headers: { cookie: other.cookie } })).json().items.length, 0);
    // CSRF
    assert.equal((await app.inject({ method: 'POST', url: `/api/account/notices/${noticeId}/read`, headers: { cookie: u.cookie } })).statusCode, 403);
    assert.equal((await app.inject({ method: 'POST', url: `/api/account/notices/abc/read`, headers: { cookie: u.cookie, origin: ORIGIN } })).statusCode, 404);

    const ok = await app.inject({ method: 'POST', url: `/api/account/notices/${noticeId}/read`, headers: { cookie: u.cookie, origin: ORIGIN } });
    assert.equal(ok.statusCode, 204, ok.body);
    const list = (await app.inject({ method: 'GET', url: '/api/account/notices', headers: { cookie: u.cookie } })).json();
    assert.equal(list.unread, 0);
    assert.ok(list.items[0].readAt);
    // 重送也 204，readAt 不變
    assert.equal((await app.inject({ method: 'POST', url: `/api/account/notices/${noticeId}/read`, headers: { cookie: u.cookie, origin: ORIGIN } })).statusCode, 204);
  });

  test('停用帳號：session 失效、同一個身分不能再登入、同步資料刪除、稽核', async () => {
    const u = await signIn('closed');
    await put(u, 'chordSheet', 's-1', 0, sheet('一'));
    await put(u, 'chordSheet', 's-2', 0, sheet('二'));

    assert.equal((await admin('POST', `/api/admin/accounts/${u.accountId}/close`, { reason: '重複侵權' })).json().error, 'CONFIRM_REQUIRED');
    assert.equal((await admin('POST', `/api/admin/accounts/${u.accountId}/close`, { confirm: 'CLOSE' })).json().error, 'REASON_REQUIRED');
    const r = await admin('POST', `/api/admin/accounts/${u.accountId}/close`, { reason: '三次權利人通知', confirm: 'CLOSE' });
    assert.equal(r.statusCode, 200, r.body);
    assert.equal(r.json().removedItems, 2);

    // 舊 session 不能用
    assert.equal((await app.inject({ method: 'GET', url: '/api/account/me', headers: { cookie: u.cookie } })).statusCode, 401);
    assert.equal((await put(u, 'chordSheet', 's-3', 0, sheet('三'))).statusCode, 401);
    // 同一個身分再登入：ACCOUNT_CLOSED，不會建立新帳號
    const again = await signInFlow('closed');
    assert.equal(again.token, undefined);
    assert.match(again.location, /#signin=error&code=ACCOUNT_CLOSED$/);
    const ids = await sql(`SELECT account_id FROM account_identities WHERE provider = 'stub' AND subject = $1`, [`t-${RUN}-closed`]);
    assert.deepEqual(ids.map((x) => x.account_id), [u.accountId]);

    const rows = await sql(`SELECT count(*)::int AS n FROM sync_items WHERE account_id = $1`, [u.accountId]);
    assert.equal(rows[0].n, 0);
    const acc = (await sql(`SELECT closed_at, closed_reason, sync_bytes FROM accounts WHERE id = $1`, [u.accountId]))[0];
    assert.ok(acc.closed_at);
    assert.equal(acc.closed_reason, '三次權利人通知');
    assert.equal(Number(acc.sync_bytes), 0);
    const notices = await sql(`SELECT kind FROM account_notices WHERE account_id = $1`, [u.accountId]);
    assert.deepEqual(notices.map((n) => n.kind), ['account_closed']);
    assert.ok((await auditRows(`account:${u.accountId}`)).some((a) => a.action === 'account.close' && a.detail.reason === '三次權利人通知'));

    // 停用前就通過 session 檢查、在等鎖的寫入：拿到鎖時帳號已停用，一樣 401，不會寫進去
    const quotas = { accountBytes: 50 * 1024 * 1024, totalBytes: Number.MAX_SAFE_INTEGER };
    await assert.rejects(
      db.tx((c) => SyncStore.putItem(c, { accountId: u.accountId, collection: 'chordSheet', id: 's-late', baseVersion: 0, dataJson: '{"title":"x"}', quotas })),
      (e: any) => e.status === 401,
    );
    await assert.rejects(
      db.tx((c) => SyncStore.putBlob(c, { accountId: u.accountId, collection: 'song', id: 'x', bytes: Buffer.from('x'), quotas })),
      (e: any) => e.status === 401,
    );

    // 已停用：不能再下架或停用一次
    assert.equal((await admin('POST', `/api/admin/accounts/${u.accountId}/close`, { reason: 'x', confirm: 'CLOSE' })).statusCode, 409);
    const view = (await admin('GET', `/api/admin/accounts/${u.accountId}`)).json();
    assert.ok(view.account.closedAt);
  });
});
