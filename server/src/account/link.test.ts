import { randomBytes } from 'node:crypto';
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
 * 連結與取消連結登入方式（docs/account-sync-design.md §5.1、§5.5，G7）：stub 與 stub2 兩個假 provider + 真的 PostgreSQL。
 * 需要 TEST_DATABASE_URL（或 DATABASE_URL），沒設定就整組略過。資料庫是共用的：只用隨機的 subject，結束時只刪自己建立的資料。
 */

const DB_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const ORIGIN = 'https://app.test';
const RUN = randomBytes(4).toString('hex');
const subjectOf = (name: string) => `l-${RUN}-${name}`;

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
const pathOf = (url: string) => {
  const u = new URL(url);
  assert.equal(u.origin, ORIGIN);
  return u.pathname + u.search;
};

describe('連結與取消連結登入方式（PostgreSQL + stub / stub2）', { skip: DB_URL ? false : '沒有 TEST_DATABASE_URL / DATABASE_URL' }, () => {
  let db: Db;
  let app: FastifyInstance;
  let account: AccountService;
  const flowIds: string[] = [];

  const toRes = (r: { statusCode: number; headers: Res['headers']; body: string }): Res => ({ status: r.statusCode, headers: r.headers, body: r.body });
  const get = async (url: string, cookie?: string) => toRes(await app.inject({ method: 'GET', url, headers: cookie ? { cookie } : {} }));
  const sql = <T = Record<string, unknown>>(text: string, params: unknown[] = []) =>
    db.exec(async (p) => (await p.query(text, params)).rows as T[]);
  const sessionCookie = (token: string) => `arpeglow_session=${token}`;

  /** start → stub authorize；回傳 start 的回應、login cookie 與 callback 路徑（還沒打 callback） */
  async function begin(provider: 'stub' | 'stub2', name: string, o: { link?: boolean; token?: string; returnTo?: string } = {}) {
    const q = new URLSearchParams({ returnTo: o.returnTo ?? '/account', subject: subjectOf(name) });
    if (o.link) q.set('link', '1');
    const start = await get(`/api/auth/${provider}/start?${q}`, o.token ? sessionCookie(o.token) : undefined);
    const flow = cookieValue(start, 'arpeglow_login');
    if (flow) flowIds.push(flow);
    if (!flow) return { start, flow, callback: '' };
    const auth = await get(pathOf(location(start)));
    assert.equal(auth.status, 302, auth.body);
    return { start, flow, callback: pathOf(location(auth)) };
  }

  /** 完整登入（不是連結），回傳 session token 與帳號 id */
  async function signIn(provider: 'stub' | 'stub2', name: string) {
    const b = await begin(provider, name);
    const cb = await get(b.callback, `arpeglow_login=${b.flow}`);
    const token = cookieValue(cb, 'arpeglow_session')!;
    assert.ok(token, location(cb));
    const { accountId } = (await db.exec((p) => AccountStore.resolveSession(p, token)))!;
    return { token, accountId };
  }

  /** 連結：start?link=1 → callback，兩邊都帶 session cookie */
  async function link(provider: 'stub' | 'stub2', name: string, token: string, callbackToken: string | null = token) {
    const b = await begin(provider, name, { link: true, token });
    assert.equal(b.start.status, 302, b.start.body);
    const cookie = [`arpeglow_login=${b.flow}`, callbackToken ? sessionCookie(callbackToken) : ''].filter(Boolean).join('; ');
    const cb = await get(b.callback, cookie);
    return { ...b, cb };
  }

  const identitiesOf = (accountId: string) =>
    sql<{ provider: string; subject: string }>(`SELECT provider, subject FROM account_identities WHERE account_id = $1 ORDER BY provider`, [
      accountId,
    ]);
  const sessionsOf = async (accountId: string) =>
    (await sql<{ n: number }>(`SELECT count(*)::int AS n FROM account_sessions WHERE account_id = $1`, [accountId]))[0].n;
  const ownerOf = async (provider: string, subject: string) =>
    (await sql<{ account_id: string }>(`SELECT account_id FROM account_identities WHERE provider = $1 AND subject = $2`, [provider, subject]))[0]
      ?.account_id;

  const unlink = async (provider: string, token: string | null, headers: Record<string, string> = { origin: ORIGIN }) =>
    toRes(
      await app.inject({
        method: 'DELETE',
        url: `/api/account/identities/${provider}`,
        headers: { ...(token ? { cookie: sessionCookie(token) } : {}), ...headers },
      }),
    );

  before(async () => {
    db = new Db(silent, DB_URL, 'test@account-link');
    assert.ok(await db.init(), '資料庫連不上或 migration 失敗');
    const config = loadAccountConfig({ PUBLIC_ORIGIN: ORIGIN, AUTH_STUB: '1' });
    account = createAccountService({ db, config, cookieSecure: true });
    app = Fastify({ ajv: ajvOptions });
    allowEmptyJsonBody(app);
    app.setErrorHandler(errorHandler);
    registerAccountRoutes(app, {
      db,
      account,
      limits: { authStart: new RateLimiter(1000, 60_000), authCallback: new RateLimiter(1000, 60_000) },
    } as unknown as Pick<RouteDeps, 'db' | 'account' | 'limits'>);
    await app.ready();
  });

  after(async () => {
    if (!db) return;
    await sql(
      `DELETE FROM accounts WHERE id IN (SELECT account_id FROM account_identities WHERE provider IN ('stub', 'stub2') AND subject LIKE $1)`,
      [`l-${RUN}-%`],
    );
    await sql(`DELETE FROM account_login_flows WHERE id = ANY($1::uuid[])`, [flowIds]);
    await app?.close();
    await db.close();
  });

  test('/api/config 的 provider：AUTH_STUB=1 有 stub 與 stub2', () => {
    assert.deepEqual(account.providers, ['stub', 'stub2']);
  });

  test('連結成功：身分加到目前的帳號，session 不變（沒有新的 session cookie），導回 #signin=ok&link=stub2', async () => {
    const a = await signIn('stub', 'ok-a');
    const before = await sessionsOf(a.accountId);
    const r = await link('stub2', 'ok-a2', a.token);
    // start：流程記下 link_account_id
    assert.equal(r.cb.status, 302);
    assert.equal(location(r.cb), `${ORIGIN}/account#signin=ok&link=stub2`);
    assert.equal(cookieValue(r.cb, 'arpeglow_session'), undefined, '連結不換 session');
    assert.equal(cookieValue(r.cb, 'arpeglow_login'), '', 'login cookie 清掉');
    assert.deepEqual(await identitiesOf(a.accountId), [
      { provider: 'stub', subject: subjectOf('ok-a') },
      { provider: 'stub2', subject: subjectOf('ok-a2') },
    ]);
    assert.equal(await sessionsOf(a.accountId), before);
    // 原本的 session 還能用；之後用 stub2 登入是同一個帳號
    assert.equal((await get('/api/account/me', sessionCookie(a.token))).status, 200);
    const me = JSON.parse((await get('/api/account/me', sessionCookie(a.token))).body);
    assert.deepEqual(me.account.identities.map((i: { provider: string }) => i.provider).sort(), ['stub', 'stub2']);
    const again = await signIn('stub2', 'ok-a2');
    assert.equal(again.accountId, a.accountId);
  });

  test('start?link=1 把帳號記在流程上', async () => {
    const a = await signIn('stub', 'flow-a');
    const b = await begin('stub2', 'flow-a2', { link: true, token: a.token });
    const rows = await sql<{ link_account_id: string }>(`SELECT link_account_id FROM account_login_flows WHERE id = $1`, [b.flow]);
    assert.equal(rows[0].link_account_id, a.accountId);
    // 一般登入的流程沒有
    const n = await begin('stub2', 'flow-plain');
    const plain = await sql<{ link_account_id: string | null }>(`SELECT link_account_id FROM account_login_flows WHERE id = $1`, [n.flow]);
    assert.equal(plain[0].link_account_id, null);
  });

  test('身分已經屬於另一個帳號：IDENTITY_IN_USE，不合併、不搬走、不換 session', async () => {
    const a = await signIn('stub', 'use-a');
    const other = await signIn('stub2', 'use-b');
    assert.notEqual(other.accountId, a.accountId);
    const r = await link('stub2', 'use-b', a.token);
    assert.equal(location(r.cb), `${ORIGIN}/account#signin=error&code=IDENTITY_IN_USE&link=stub2`);
    assert.equal(cookieValue(r.cb, 'arpeglow_session'), undefined);
    assert.equal(await ownerOf('stub2', subjectOf('use-b')), other.accountId);
    assert.deepEqual((await identitiesOf(a.accountId)).map((i) => i.provider), ['stub']);
  });

  test('身分本來就在這個帳號上：沒有變化的成功', async () => {
    const a = await signIn('stub', 'same-a');
    const r = await link('stub', 'same-a', a.token);
    assert.equal(location(r.cb), `${ORIGIN}/account#signin=ok&link=stub`);
    assert.deepEqual(await identitiesOf(a.accountId), [{ provider: 'stub', subject: subjectOf('same-a') }]);
    assert.equal(cookieValue(r.cb, 'arpeglow_session'), undefined);
  });

  test('同一個 provider 的另一個身分：ALREADY_LINKED（每個 provider 最多一個）', async () => {
    const a = await signIn('stub', 'dup-a');
    assert.match(location((await link('stub2', 'dup-x', a.token)).cb), /#signin=ok&link=stub2$/);
    const r = await link('stub2', 'dup-y', a.token);
    assert.equal(location(r.cb), `${ORIGIN}/account#signin=error&code=ALREADY_LINKED&link=stub2`);
    assert.equal(await ownerOf('stub2', subjectOf('dup-y')), undefined, '沒有建立新帳號或身分');
  });

  test('安全：沒有 session 就 start?link=1 → 導回 SESSION_EXPIRED，不建立流程', async () => {
    const b = await begin('stub2', 'nosess', { link: true });
    assert.equal(b.start.status, 302);
    assert.equal(location(b.start), `${ORIGIN}/account#signin=error&code=SESSION_EXPIRED&link=stub2`);
    assert.equal(b.flow, undefined, '沒有 login cookie');
    // 亂填的 session 一樣
    const bad = await begin('stub2', 'badsess', { link: true, token: 'x'.repeat(43) });
    assert.equal(bad.flow, undefined);
    assert.match(location(bad.start), /code=SESSION_EXPIRED/);
    assert.equal(await ownerOf('stub2', subjectOf('nosess')), undefined);
  });

  test('start?link= 不是 1：400', async () => {
    const a = await signIn('stub', 'badlink');
    const r = await get(`/api/auth/stub2/start?link=yes&returnTo=/account`, sessionCookie(a.token));
    assert.equal(r.status, 400);
    assert.equal(JSON.parse(r.body).error, 'INVALID_REQUEST');
  });

  test('安全：連結途中 session 過期或登出 → SESSION_EXPIRED，不連結、不建立帳號或 session', async () => {
    const a = await signIn('stub', 'exp-a');
    // 登出（callback 時沒有 session cookie）
    const r1 = await link('stub2', 'exp-x', a.token, null);
    assert.equal(location(r1.cb), `${ORIGIN}/account#signin=error&code=SESSION_EXPIRED&link=stub2`);
    assert.equal(cookieValue(r1.cb, 'arpeglow_session'), undefined);
    assert.equal(await ownerOf('stub2', subjectOf('exp-x')), undefined);
    // cookie 還在，但 session 已經過期（伺服器端）
    const b = await begin('stub2', 'exp-y', { link: true, token: a.token });
    await sql(`UPDATE account_sessions SET expires_at = now() - interval '1 second' WHERE account_id = $1`, [a.accountId]);
    const cb = await get(b.callback, `arpeglow_login=${b.flow}; ${sessionCookie(a.token)}`);
    assert.equal(location(cb), `${ORIGIN}/account#signin=error&code=SESSION_EXPIRED&link=stub2`);
    assert.equal(cookieValue(cb, 'arpeglow_session'), undefined);
    assert.equal(await ownerOf('stub2', subjectOf('exp-y')), undefined);
    assert.deepEqual((await identitiesOf(a.accountId)).map((i) => i.provider), ['stub']);
  });

  test('安全：流程屬於另一個帳號（中途換人登入）→ STATE_MISMATCH，兩個帳號都不變', async () => {
    const a = await signIn('stub', 'swap-a');
    const c = await signIn('stub', 'swap-c');
    // a 開始連結，但 callback 時這個瀏覽器的 session 是 c
    const r = await link('stub2', 'swap-x', a.token, c.token);
    assert.equal(location(r.cb), `${ORIGIN}/account#signin=error&code=STATE_MISMATCH&link=stub2`);
    assert.equal(cookieValue(r.cb, 'arpeglow_session'), undefined);
    assert.equal(await ownerOf('stub2', subjectOf('swap-x')), undefined);
    assert.deepEqual((await identitiesOf(a.accountId)).map((i) => i.provider), ['stub']);
    assert.deepEqual((await identitiesOf(c.accountId)).map((i) => i.provider), ['stub']);
  });

  test('安全：重放同一個連結流程 → FLOW_EXPIRED（流程是一次性的）', async () => {
    const a = await signIn('stub', 'replay-a');
    const r = await link('stub2', 'replay-x', a.token);
    assert.match(location(r.cb), /#signin=ok&link=stub2$/);
    const again = await get(r.callback, `arpeglow_login=${r.flow}; ${sessionCookie(a.token)}`);
    assert.equal(location(again), `${ORIGIN}/#signin=error&code=FLOW_EXPIRED`);
    assert.equal(cookieValue(again, 'arpeglow_session'), undefined);
  });

  test('連結流程超過 10 分鐘：FLOW_EXPIRED（帶 link）', async () => {
    const a = await signIn('stub', 'old-a');
    const b = await begin('stub2', 'old-x', { link: true, token: a.token });
    await sql(`UPDATE account_login_flows SET created_at = now() - interval '11 minutes' WHERE id = $1`, [b.flow]);
    const cb = await get(b.callback, `arpeglow_login=${b.flow}; ${sessionCookie(a.token)}`);
    assert.equal(location(cb), `${ORIGIN}/account#signin=error&code=FLOW_EXPIRED&link=stub2`);
    assert.equal(await ownerOf('stub2', subjectOf('old-x')), undefined);
  });

  test('帳號在連結途中被刪除：流程跟著刪掉 → FLOW_EXPIRED', async () => {
    const a = await signIn('stub', 'gone-a');
    const b = await begin('stub2', 'gone-x', { link: true, token: a.token });
    await sql(`DELETE FROM accounts WHERE id = $1`, [a.accountId]);
    const cb = await get(b.callback, `arpeglow_login=${b.flow}; ${sessionCookie(a.token)}`);
    assert.match(location(cb), /#signin=error&code=FLOW_EXPIRED$/);
    assert.equal(await ownerOf('stub2', subjectOf('gone-x')), undefined);
  });

  test('取消連結：移除該 provider，session 保留；最後一個 → 409 LAST_IDENTITY', async () => {
    const a = await signIn('stub', 'un-a');
    await link('stub2', 'un-a2', a.token);
    const sessions = await sessionsOf(a.accountId);
    const r = await unlink('stub', a.token);
    assert.equal(r.status, 204, r.body);
    assert.deepEqual((await identitiesOf(a.accountId)).map((i) => i.provider), ['stub2']);
    assert.equal(await sessionsOf(a.accountId), sessions, 'session 不動');
    assert.equal((await get('/api/account/me', sessionCookie(a.token))).status, 200);
    // 只剩一個
    const last = await unlink('stub2', a.token);
    assert.equal(last.status, 409);
    assert.equal(JSON.parse(last.body).error, 'LAST_IDENTITY');
    assert.deepEqual((await identitiesOf(a.accountId)).map((i) => i.provider), ['stub2']);
    // 取消連結的身分之後再登入是全新的帳號
    const fresh = await signIn('stub', 'un-a');
    assert.notEqual(fresh.accountId, a.accountId);
  });

  test('取消連結：沒連結的 provider、不認得的 provider → 404；沒登入 401', async () => {
    const a = await signIn('stub', 'nf-a');
    for (const p of ['stub2', 'microsoft', 'nope']) {
      const r = await unlink(p, a.token);
      assert.equal(r.status, 404, p);
      assert.equal(JSON.parse(r.body).error, 'NOT_FOUND');
    }
    const r = await unlink('stub', null);
    assert.equal(r.status, 401);
  });

  test('取消連結：CSRF（Origin 不對 403，有 body 但不是 JSON 415）', async () => {
    const a = await signIn('stub', 'csrf-a');
    await link('stub2', 'csrf-a2', a.token);
    for (const h of [{}, { origin: 'https://evil.example' }, { origin: 'null' }]) {
      const r = await unlink('stub2', a.token, h as Record<string, string>);
      assert.equal(r.status, 403, JSON.stringify(h));
      assert.equal(JSON.parse(r.body).error, 'BAD_ORIGIN');
    }
    const ct = toRes(
      await app.inject({
        method: 'DELETE',
        url: '/api/account/identities/stub2',
        headers: { cookie: sessionCookie(a.token), origin: ORIGIN, 'content-type': 'text/plain' },
        payload: 'x',
      }),
    );
    assert.equal(ct.status, 415);
    assert.deepEqual((await identitiesOf(a.accountId)).map((i) => i.provider), ['stub', 'stub2']);
  });

  test('並行取消連結兩個 provider：只成功一個，帳號一定還剩一個登入方式', async () => {
    const a = await signIn('stub', 'race-a');
    await link('stub2', 'race-a2', a.token);
    const rs = await Promise.all([unlink('stub', a.token), unlink('stub2', a.token)]);
    assert.deepEqual(rs.map((r) => r.status).sort(), [204, 409]);
    assert.equal((await identitiesOf(a.accountId)).length, 1);
  });
});
