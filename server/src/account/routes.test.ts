import { createHash, randomBytes } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import { Db } from '../db.js';
import { errorHandler } from '../errors.js';
import { ajvOptions, allowEmptyJsonBody } from '../http.js';
import { RateLimiter } from '../limits.js';
import type { RouteDeps } from '../routes/deps.js';
import { loadAccountConfig } from './config.js';
import { registerAccountRoutes } from './routes.js';
import { createAccountService, type AccountService } from './service.js';
import { AccountStore } from './store.js';

/**
 * 選用登入的路由測試：stub provider + 真的 PostgreSQL（會先套用 migration，包含 006_accounts.sql）。
 *
 * 需要 TEST_DATABASE_URL（或 DATABASE_URL），例如本機開發資料庫：
 *   TEST_DATABASE_URL=postgres://yt2midi:yt2midi@localhost:5433/yt2midi pnpm --filter ./server test
 * 沒設定就整組略過（CI 沒有資料庫）。資料庫是共用的：只用隨機的 stub subject，結束時只刪自己建立的資料。
 */

const DB_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const ORIGIN = 'https://app.test';
const DEV_ORIGIN = 'http://localhost:5173';
const RUN = randomBytes(4).toString('hex');
const subjectOf = (name: string) => `t-${RUN}-${name}`;

const silent = { info() {}, warn() {}, error() {}, fatal() {}, debug() {}, trace() {}, child: () => silent } as unknown as FastifyBaseLogger;

type Res = { status: number; headers: Record<string, string | string[] | undefined>; body: string };

const setCookies = (r: Res): string[] => {
  const h = r.headers['set-cookie'];
  return h === undefined ? [] : Array.isArray(h) ? h : [h];
};
const cookieValue = (r: Res, name: string) => {
  const c = setCookies(r).find((s) => s.startsWith(`${name}=`));
  return c ? decodeURIComponent(c.slice(name.length + 1).split(';')[0]) : undefined;
};
const location = (r: Res) => String(r.headers.location ?? '');
/** 絕對網址 → 給 inject 用的路徑 */
const pathOf = (url: string) => {
  const u = new URL(url);
  assert.equal(u.origin, ORIGIN);
  return u.pathname + u.search;
};

describe('選用登入路由（PostgreSQL + stub provider）', { skip: DB_URL ? false : '沒有 TEST_DATABASE_URL / DATABASE_URL' }, () => {
  let db: Db;
  let app: FastifyInstance;
  let account: AccountService;
  const startLimit = new RateLimiter(1000, 60_000);
  /** 這次測試建立的登入流程（結束時刪掉沒用完的） */
  const flowIds: string[] = [];

  async function build(limits?: Partial<Record<'authStart' | 'authCallback', RateLimiter>>) {
    const a = Fastify({ ajv: ajvOptions });
    allowEmptyJsonBody(a);
    a.setErrorHandler(errorHandler);
    registerAccountRoutes(a, {
      db,
      account,
      limits: { authStart: limits?.authStart ?? startLimit, authCallback: limits?.authCallback ?? new RateLimiter(1000, 60_000) },
    } as unknown as Pick<RouteDeps, 'db' | 'account' | 'limits'>);
    await a.ready();
    return a;
  }

  const toRes = (r: { statusCode: number; headers: Res['headers']; body: string }): Res => ({ status: r.statusCode, headers: r.headers, body: r.body });
  const get = async (url: string, cookie?: string, a = app) => toRes(await a.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} }));

  /** start → stub authorize → 回傳 callback 的路徑與 login cookie（還沒打 callback） */
  async function beginSignIn(name: string, returnTo = '/practice?x=1') {
    const start = await get(`/api/auth/stub/start?${new URLSearchParams({ returnTo, subject: subjectOf(name) })}`);
    assert.equal(start.status, 302, start.body);
    const flow = cookieValue(start, 'arpeglow_login')!;
    flowIds.push(flow);
    const auth = await get(pathOf(location(start)));
    assert.equal(auth.status, 302, auth.body);
    return { start, flow, callback: pathOf(location(auth)) };
  }

  /** 完整登入，回傳 session token 與 callback 的回應 */
  async function signIn(name: string, returnTo?: string) {
    const b = await beginSignIn(name, returnTo);
    const cb = await get(b.callback, `arpeglow_login=${b.flow}`);
    return { ...b, cb, token: cookieValue(cb, 'arpeglow_session') };
  }

  const me = (token: string) => get('/api/account/me', `arpeglow_session=${token}`);
  const sql = <T = Record<string, unknown>>(text: string, params: unknown[] = []) =>
    db.exec(async (p) => (await p.query(text, params)).rows as T[]);
  const hashOf = (token: string) => createHash('sha256').update(token).digest();

  before(async () => {
    db = new Db(silent, DB_URL, 'test@account-routes');
    assert.ok(await db.init(), '資料庫連不上或 migration 失敗');
    const config = loadAccountConfig({ PUBLIC_ORIGIN: ORIGIN, AUTH_STUB: '1', ACCOUNT_ALLOWED_ORIGINS: DEV_ORIGIN });
    account = createAccountService({ db, config, cookieSecure: true });
    app = await build();
  });

  after(async () => {
    if (!db) return;
    // 只刪這次測試建立的帳號（session、身分跟著 cascade）與登入流程
    await sql(`DELETE FROM accounts WHERE id IN (SELECT account_id FROM account_identities WHERE provider = 'stub' AND subject LIKE $1)`, [
      `t-${RUN}-%`,
    ]);
    await sql(`DELETE FROM account_login_flows WHERE id = ANY($1::uuid[])`, [flowIds]);
    await app?.close();
    await db.close();
  });

  test('migration 006 已套用：資料表與 practice_players.account_id 都在', async () => {
    const tables = await sql<{ t: string }>(
      `SELECT table_name AS t FROM information_schema.tables WHERE table_name LIKE 'account%' ORDER BY 1`,
    );
    // 之後的 migration 可能再加 account_ 開頭的表（例如 010 的 account_notices）：只確認 006 的都在
    const names = tables.map((r) => r.t);
    for (const t of ['account_identities', 'account_login_flows', 'account_sessions', 'accounts']) assert.ok(names.includes(t), t);
    const col = await sql(`SELECT 1 FROM information_schema.columns WHERE table_name = 'practice_players' AND column_name = 'account_id'`);
    assert.equal(col.length, 1);
    const mig = await sql<{ name: string }>(`SELECT name FROM schema_migrations WHERE version = 6`);
    assert.equal(mig[0]?.name, '006_accounts.sql');
  });

  test('start：302 到 provider，設定 arpeglow_login（Lax、/api/auth、600 秒），流程存進資料庫', async () => {
    const { start, flow } = await beginSignIn('start', `/t-${RUN}/a?b=1#frag`);
    assert.equal(start.headers['cache-control'], 'no-store');
    const c = setCookies(start).find((s) => s.startsWith('arpeglow_login='))!;
    assert.match(c, /^arpeglow_login=[0-9a-f-]{36}; Path=\/api\/auth; HttpOnly; SameSite=Lax; Secure; Max-Age=600$/);
    const u = new URL(location(start));
    assert.equal(u.pathname, '/api/auth/stub/authorize');
    assert.equal(u.searchParams.get('subject'), subjectOf('start'));
    const rows = await sql<{ return_to: string; state: string; pkce_verifier: string }>(
      `SELECT return_to, state, pkce_verifier FROM account_login_flows WHERE id = $1`,
      [flow],
    );
    assert.equal(rows[0].return_to, `/t-${RUN}/a?b=1`);
    assert.equal(rows[0].state, u.searchParams.get('state'));
    assert.ok(rows[0].pkce_verifier.length >= 43);
  });

  test('start：returnTo 不是同站路徑 → /', async () => {
    for (const bad of ['//evil.example', 'https://evil.example/x', '/\\evil.example']) {
      const r = await get(`/api/auth/stub/start?${new URLSearchParams({ returnTo: bad })}`);
      const rows = await sql<{ return_to: string }>(`SELECT return_to FROM account_login_flows WHERE id = $1`, [cookieValue(r, 'arpeglow_login')]);
      assert.equal(rows[0].return_to, '/', bad);
      await sql(`DELETE FROM account_login_flows WHERE id = $1`, [cookieValue(r, 'arpeglow_login')]);
    }
  });

  test('沒啟用的 provider：404', async () => {
    assert.equal((await get('/api/auth/google/start')).status, 404);
    assert.equal((await get('/api/auth/google/callback?code=x&state=y')).status, 404);
    assert.equal((await get('/api/auth/nope/start')).status, 404);
  });

  test('callback 成功：建立帳號與 session、清掉 login cookie、導回 returnTo#signin=ok', async () => {
    const { cb, token } = await signIn('ok', `/t-${RUN}/song?id=1`);
    assert.equal(cb.status, 302);
    assert.equal(location(cb), `${ORIGIN}/t-${RUN}/song?id=1#signin=ok`);
    const sc = setCookies(cb);
    assert.match(sc.find((s) => s.startsWith('arpeglow_session='))!, /^arpeglow_session=[A-Za-z0-9_-]{43}; Path=\/api; HttpOnly; SameSite=Lax; Secure; Max-Age=31536000$/);
    assert.ok(sc.includes('arpeglow_login=; Path=/api/auth; HttpOnly; SameSite=Lax; Secure; Max-Age=0'));
    // 資料庫只存 SHA-256，不存原文
    const rows = await sql<{ token_hash: Buffer; client: string; abs_days: number }>(
      `SELECT token_hash, client, round(extract(epoch FROM expires_at - created_at) / 86400) AS abs_days
         FROM account_sessions WHERE token_hash = $1`,
      [hashOf(token!)],
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].client, 'web');
    assert.equal(Number(rows[0].abs_days), 365);
    assert.equal((await sql(`SELECT 1 FROM account_sessions WHERE token_hash = $1`, [Buffer.from(token!)])).length, 0);

    const r = await me(token!);
    assert.equal(r.status, 200);
    assert.equal(r.headers['cache-control'], 'no-store');
    const body = JSON.parse(r.body);
    assert.match(body.account.id, /^[0-9a-f-]{36}$/);
    assert.deepEqual(body.account.identities.map((i: { provider: string }) => i.provider), ['stub']);
    assert.deepEqual(body.usage, { bytes: 0, quota: 50 * 1024 * 1024 });
    assert.deepEqual(Object.keys(body.account).sort(), ['createdAt', 'id', 'identities']);
  });

  test('同一個 subject 再登入：同一個帳號，新的 session', async () => {
    const a = await signIn('again');
    const b = await signIn('again');
    assert.notEqual(a.token, b.token);
    const ida = JSON.parse((await me(a.token!)).body).account.id;
    const idb = JSON.parse((await me(b.token!)).body).account.id;
    assert.equal(ida, idb);
    const other = JSON.parse((await me((await signIn('someone-else')).token!)).body).account.id;
    assert.notEqual(other, ida);
  });

  test('同時第一次登入：只建立一個帳號', async () => {
    const subject = subjectOf('race');
    const results = await Promise.all(
      [0, 1, 2].map(() => db.tx((c) => AccountStore.findOrCreateAccount(c, 'stub', subject, null))),
    );
    assert.equal(new Set(results.map((r) => r.accountId)).size, 1);
    const ids = await sql(`SELECT account_id FROM account_identities WHERE provider = 'stub' AND subject = $1`, [subject]);
    assert.equal(ids.length, 1);
  });

  test('state 不符：STATE_MISMATCH，流程已作廢（再用一次是 FLOW_EXPIRED）', async () => {
    const { flow, callback } = await beginSignIn('state', `/t-${RUN}/s`);
    const tampered = callback.replace(/state=[^&]+/, 'state=wrong');
    const r1 = await get(tampered, `arpeglow_login=${flow}`);
    assert.equal(location(r1), `${ORIGIN}/t-${RUN}/s#signin=error&code=STATE_MISMATCH`);
    assert.equal(cookieValue(r1, 'arpeglow_session'), undefined);
    assert.ok(setCookies(r1).some((s) => s.startsWith('arpeglow_login=;')));
    const r2 = await get(callback, `arpeglow_login=${flow}`);
    assert.equal(location(r2), `${ORIGIN}/#signin=error&code=FLOW_EXPIRED`);
  });

  test('一次性：同一個流程第二次 callback 失敗', async () => {
    const { flow, callback } = await beginSignIn('once');
    const r1 = await get(callback, `arpeglow_login=${flow}`);
    assert.match(location(r1), /#signin=ok$/);
    const r2 = await get(callback, `arpeglow_login=${flow}`);
    assert.equal(location(r2), `${ORIGIN}/#signin=error&code=FLOW_EXPIRED`);
    assert.equal(cookieValue(r2, 'arpeglow_session'), undefined);
  });

  test('流程超過 10 分鐘：FLOW_EXPIRED（導回原本的 returnTo）', async () => {
    const { flow, callback } = await beginSignIn('expired', `/t-${RUN}/e`);
    await sql(`UPDATE account_login_flows SET created_at = now() - interval '11 minutes' WHERE id = $1`, [flow]);
    const r = await get(callback, `arpeglow_login=${flow}`);
    assert.equal(location(r), `${ORIGIN}/t-${RUN}/e#signin=error&code=FLOW_EXPIRED`);
    assert.equal((await sql(`SELECT 1 FROM account_login_flows WHERE id = $1`, [flow])).length, 0);
  });

  test('沒有 login cookie、cookie 不是 UUID：FLOW_EXPIRED 導回 /', async () => {
    const { callback } = await beginSignIn('nocookie');
    assert.equal(location(await get(callback)), `${ORIGIN}/#signin=error&code=FLOW_EXPIRED`);
    assert.equal(location(await get(callback, 'arpeglow_login=abc')), `${ORIGIN}/#signin=error&code=FLOW_EXPIRED`);
  });

  test('provider 回錯誤、code 不正確：不透露細節', async () => {
    const a = await beginSignIn('denied');
    const state = new URL(ORIGIN + a.callback).searchParams.get('state')!;
    const r1 = await get(`/api/auth/stub/callback?error=access_denied&state=${state}`, `arpeglow_login=${a.flow}`);
    assert.equal(location(r1), `${ORIGIN}/practice?x=1#signin=error&code=ACCESS_DENIED`);
    const b = await beginSignIn('badcode');
    const r2 = await get(b.callback.replace(/code=[^&]+/, 'code=nope'), `arpeglow_login=${b.flow}`);
    assert.equal(location(r2), `${ORIGIN}/practice?x=1#signin=error&code=PROVIDER_ERROR`);
  });

  test('session 閒置 90 天失效、超過絕對期限失效', async () => {
    const idle = (await signIn('idle')).token!;
    await sql(`UPDATE account_sessions SET last_seen_at = now() - interval '91 days' WHERE token_hash = $1`, [hashOf(idle)]);
    assert.equal((await me(idle)).status, 401);
    assert.equal(JSON.parse((await me(idle)).body).error, 'UNAUTHORIZED');

    const abs = (await signIn('absolute')).token!;
    await sql(`UPDATE account_sessions SET created_at = now() - interval '366 days', expires_at = now() - interval '1 day' WHERE token_hash = $1`, [
      hashOf(abs),
    ]);
    assert.equal((await me(abs)).status, 401);

    // 閒置 89 天還有效
    const fine = (await signIn('fine')).token!;
    await sql(`UPDATE account_sessions SET last_seen_at = now() - interval '89 days' WHERE token_hash = $1`, [hashOf(fine)]);
    assert.equal((await me(fine)).status, 200);
  });

  test('last_seen_at 最多每小時寫一次', async () => {
    const t = (await signIn('touch')).token!;
    const seen = async () =>
      (await sql<{ age: number }>(`SELECT extract(epoch FROM now() - last_seen_at) AS age FROM account_sessions WHERE token_hash = $1`, [hashOf(t)]))[0]
        .age;
    await sql(`UPDATE account_sessions SET last_seen_at = now() - interval '30 minutes' WHERE token_hash = $1`, [hashOf(t)]);
    await me(t);
    assert.ok(Number(await seen()) > 29 * 60, '不到一小時不更新');
    await sql(`UPDATE account_sessions SET last_seen_at = now() - interval '2 hours' WHERE token_hash = $1`, [hashOf(t)]);
    await me(t);
    assert.ok(Number(await seen()) < 60, '超過一小時就更新');
  });

  test('沒登入：/me 401；亂填的 token 401', async () => {
    assert.equal((await get('/api/account/me')).status, 401);
    assert.equal((await me(randomBytes(32).toString('base64url'))).status, 401);
  });

  test('logout：CSRF（Origin、Content-Type），成功後 session 刪除、cookie 清除', async () => {
    const t = (await signIn('logout')).token!;
    const cookie = `arpeglow_session=${t}`;
    const post = async (headers: Record<string, string>, payload?: string) =>
      toRes(await app.inject({ method: 'POST', url: '/api/account/logout', headers: { cookie, ...headers }, payload }));

    for (const h of [{}, { origin: 'https://evil.example' }, { origin: 'null' }, { origin: `${ORIGIN}.evil` }]) {
      const r = await post(h);
      assert.equal(r.status, 403, JSON.stringify(h));
      assert.equal(JSON.parse(r.body).error, 'BAD_ORIGIN');
    }
    const ct = await post({ origin: ORIGIN, 'content-type': 'text/plain' }, 'x');
    assert.equal(ct.status, 415);
    assert.equal((await me(t)).status, 200, '被擋下的請求不能登出');

    const ok = await post({ origin: ORIGIN });
    assert.equal(ok.status, 204);
    assert.ok(setCookies(ok).includes('arpeglow_session=; Path=/api; HttpOnly; SameSite=Lax; Secure; Max-Age=0'));
    assert.equal((await me(t)).status, 401);
    assert.equal((await sql(`SELECT 1 FROM account_sessions WHERE token_hash = $1`, [hashOf(t)])).length, 0);

    // 開發用的 ACCOUNT_ALLOWED_ORIGINS；JSON body 也可以；已登出再登出也是 204
    const again = await post({ origin: DEV_ORIGIN, 'content-type': 'application/json' }, '{}');
    assert.equal(again.status, 204);
  });

  test('限流：authStart 超過上限 429 + Retry-After', async () => {
    const a = await build({ authStart: new RateLimiter(2, 60_000) });
    try {
      for (let i = 0; i < 2; i++) {
        const r = await get(`/api/auth/stub/start?returnTo=/t-${RUN}/rl`, undefined, a);
        assert.equal(r.status, 302);
        flowIds.push(cookieValue(r, 'arpeglow_login')!);
      }
      const r = await get(`/api/auth/stub/start?returnTo=/t-${RUN}/rl`, undefined, a);
      assert.equal(r.status, 429);
      assert.ok(Number(r.headers['retry-after']) > 0);
    } finally {
      await a.close();
    }
  });

  test('stub authorize：subject 格式不對 400', async () => {
    assert.equal((await get('/api/auth/stub/authorize?state=x&subject=a%20b')).status, 400);
  });

  test('cleanup：刪掉超過 10 分鐘的流程與過期 / 閒置的 session', async () => {
    const { flow } = await beginSignIn('cleanup-flow');
    await sql(`UPDATE account_login_flows SET created_at = now() - interval '11 minutes' WHERE id = $1`, [flow]);
    const t1 = (await signIn('cleanup-idle')).token!;
    const t2 = (await signIn('cleanup-live')).token!;
    await sql(`UPDATE account_sessions SET last_seen_at = now() - interval '91 days' WHERE token_hash = $1`, [hashOf(t1)]);
    const r = await db.exec((p) => AccountStore.cleanup(p));
    assert.ok(r.flows >= 1 && r.sessions >= 1);
    assert.equal((await sql(`SELECT 1 FROM account_login_flows WHERE id = $1`, [flow])).length, 0);
    assert.equal((await sql(`SELECT 1 FROM account_sessions WHERE token_hash = $1`, [hashOf(t1)])).length, 0);
    assert.equal((await sql(`SELECT 1 FROM account_sessions WHERE token_hash = $1`, [hashOf(t2)])).length, 1);
  });

  test('optionalAccount / requireAccount：同一個請求只查一次', async () => {
    const t = (await signIn('opt')).token!;
    const req = { headers: { cookie: `arpeglow_session=${t}` } } as never;
    const a = await account.optionalAccount(req);
    assert.ok(a?.accountId);
    assert.equal(account.optionalAccount(req), account.optionalAccount(req));
    assert.deepEqual(await account.requireAccount(req), a);
  });
});
