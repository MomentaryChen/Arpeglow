import { randomBytes, randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import { Db } from '../db.js';
import { errorHandler } from '../errors.js';
import { ajvOptions, allowEmptyJsonBody } from '../http.js';
import { RateLimiter } from '../limits.js';
import { PracticeStore, MAX_PLAYERS, RETENTION_DAYS } from '../practice.js';
import type { RouteDeps } from '../routes/deps.js';
import { registerPracticeRoutes } from '../routes/practice.js';
import { loadAccountConfig } from './config.js';
import { registerAccountDeleteRoute } from './delete.js';
import { registerAccountRoutes } from './routes.js';
import { createAccountService, type AccountService } from './service.js';

/**
 * 認領、練習人擁有權、保存期限、/api/privacy/delete 的範圍、刪除帳號（docs/account-sync-design.md §6、§5.1）。
 * 真的 PostgreSQL + stub provider；CSRF 用 registerAccountRoutes 註冊的真的 hook。
 *
 * 需要 TEST_DATABASE_URL（或 DATABASE_URL），例如本機開發資料庫：
 *   TEST_DATABASE_URL=postgres://yt2midi:yt2midi@localhost:5433/yt2midi pnpm --filter ./server test
 * 沒設定就整組略過。資料庫是共用的：只用隨機的訪客 ID 與 stub subject，結束時只刪自己建立的資料。
 */

const DB_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const ORIGIN = 'https://app.test';
const RUN = randomBytes(4).toString('hex');
const subjectOf = (name: string) => `t-${RUN}-claim-${name}`;
const SONG = 'ab'.repeat(16);

const silent = { info() {}, warn() {}, error() {}, fatal() {}, debug() {}, trace() {}, child: () => silent } as unknown as FastifyBaseLogger;

describe('認領、擁有權與刪除帳號（PostgreSQL + stub provider）', { skip: DB_URL ? false : '沒有 TEST_DATABASE_URL / DATABASE_URL' }, () => {
  let db: Db;
  let app: FastifyInstance;
  let account: AccountService;
  let practice: PracticeStore;
  /** 這次測試用到的訪客 ID（結束時刪掉它們的練習人） */
  const visitors: string[] = [];
  const newVisitor = () => {
    const v = randomUUID();
    visitors.push(v);
    return v;
  };

  type Res = { status: number; headers: Record<string, string | string[] | undefined>; body: string; json: () => any };
  const toRes = (r: { statusCode: number; headers: Res['headers']; body: string }): Res => ({
    status: r.statusCode,
    headers: r.headers,
    body: r.body,
    json: () => (r.body ? JSON.parse(r.body) : undefined),
  });
  const setCookies = (r: Res): string[] => {
    const h = r.headers['set-cookie'];
    return h === undefined ? [] : Array.isArray(h) ? h : [h];
  };
  const cookieValue = (r: Res, name: string) => {
    const c = setCookies(r).find((s) => s.startsWith(`${name}=`));
    return c ? decodeURIComponent(c.slice(name.length + 1).split(';')[0]) : undefined;
  };
  const pathOf = (url: string) => {
    const u = new URL(url);
    return u.pathname + u.search;
  };

  /** 送請求：token = 登入的 session；visitor = X-Visitor-Id；origin 預設為允許的來源 */
  async function send(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    o: { token?: string; visitor?: string; body?: unknown; origin?: string | null; contentType?: string } = {},
  ): Promise<Res> {
    const headers: Record<string, string> = {};
    if (o.token) headers.cookie = `arpeglow_session=${o.token}`;
    if (o.visitor) headers['x-visitor-id'] = o.visitor;
    if (o.origin !== null) headers.origin = o.origin ?? ORIGIN;
    if (o.body !== undefined) headers['content-type'] = o.contentType ?? 'application/json';
    const payload = o.body === undefined ? undefined : typeof o.body === 'string' ? o.body : JSON.stringify(o.body);
    return toRes(await app.inject({ method, url, headers, payload }));
  }

  /** stub provider 完整登入一次，回傳 session token 與帳號 id */
  async function signIn(name: string): Promise<{ token: string; accountId: string }> {
    const start = toRes(await app.inject({ method: 'GET', url: `/api/auth/stub/start?${new URLSearchParams({ subject: subjectOf(name) })}` }));
    const flow = cookieValue(start, 'arpeglow_login')!;
    const auth = toRes(await app.inject({ method: 'GET', url: pathOf(String(start.headers.location)) }));
    const cb = toRes(await app.inject({ method: 'GET', url: pathOf(String(auth.headers.location)), headers: { cookie: `arpeglow_login=${flow}` } }));
    const token = cookieValue(cb, 'arpeglow_session');
    assert.ok(token, `登入失敗：${cb.headers.location}`);
    const me = await send('GET', '/api/account/me', { token });
    return { token, accountId: me.json().account.id };
  }

  const putPlayer = (id: string, o: { token?: string; visitor: string; nickname?: string }) =>
    send('PUT', `/api/practice/players/${id}`, { token: o.token, visitor: o.visitor, body: { nickname: o.nickname ?? null } });
  const saveSession = (playerId: string, o: { token?: string; visitor: string }) =>
    send('POST', '/api/practice/sessions', {
      token: o.token,
      visitor: o.visitor,
      body: { id: randomUUID(), playerId, songKey: SONG, hand: 'both', startStep: 0, steps: 1, totalSteps: 1, cleanSteps: 1, correct: 1, wrong: 0, elapsedMs: 1000 },
    });
  const listIds = async (o: { token?: string; visitor: string }) =>
    ((await send('GET', '/api/practice/players', o)).json().players as Array<{ id: string }>).map((p) => p.id).sort();
  const sql = async <T = Record<string, unknown>>(text: string, params: unknown[] = []) =>
    db.exec(async (p) => (await p.query(text, params)).rows as T[]);
  const ownerOf = async (playerId: string) =>
    (await sql<{ account_id: string | null }>(`SELECT account_id FROM practice_players WHERE id = $1`, [playerId]))[0]?.account_id;

  before(async () => {
    db = new Db(silent, DB_URL, 'test@account-claim');
    assert.ok(await db.init(), '資料庫連不上或 migration 失敗');
    account = createAccountService({ db, config: loadAccountConfig({ PUBLIC_ORIGIN: ORIGIN, AUTH_STUB: '1' }), cookieSecure: true });
    practice = new PracticeStore(db);
    const lim = () => new RateLimiter(10_000, 60_000);
    const deps = {
      db,
      account,
      practice,
      limits: { authStart: lim(), authCallback: lim(), practice: lim() },
    } as unknown as RouteDeps;
    app = Fastify({ ajv: ajvOptions });
    allowEmptyJsonBody(app);
    app.setErrorHandler(errorHandler);
    // 與 index.ts 相同的順序：練習路由在帳號路由（CSRF hook）之前註冊
    registerPracticeRoutes(app, deps);
    registerAccountRoutes(app, deps);
    registerAccountDeleteRoute(app, deps);
    await app.ready();
  });

  after(async () => {
    if (!db) return;
    await sql(`DELETE FROM accounts WHERE id IN (SELECT account_id FROM account_identities WHERE provider = 'stub' AND subject LIKE $1)`, [
      `t-${RUN}-%`,
    ]);
    await sql(`DELETE FROM practice_players WHERE visitor_id = ANY($1::uuid[])`, [visitors]);
    // 登入流程在 callback 時就刪掉了（一次性），不用另外清
    await app?.close();
    await db.close();
  });

  test('claim：只認領這個訪客的匿名練習人；可以重複呼叫', async () => {
    const v = newVisitor();
    const p1 = randomUUID();
    const p2 = randomUUID();
    assert.equal((await putPlayer(p1, { visitor: v, nickname: '甲' })).status, 200);
    assert.equal((await saveSession(p2, { visitor: v })).status, 201);
    const other = newVisitor();
    const pOther = randomUUID();
    await putPlayer(pOther, { visitor: other });

    const { token, accountId } = await signIn('a');
    // 登入後還沒認領：帳號看不到匿名的練習人
    assert.deepEqual(await listIds({ token, visitor: v }), []);

    const r = await send('POST', '/api/account/claim', { token, visitor: v });
    assert.deepEqual([r.status, r.json()], [200, { practicePlayers: 2 }]);
    assert.equal(await ownerOf(p1), accountId);
    assert.equal(await ownerOf(p2), accountId);
    assert.equal(await ownerOf(pOther), null, '別的訪客的練習人不動');
    assert.deepEqual(await listIds({ token, visitor: v }), [p1, p2].sort());
    // 分數跟著練習人走
    const sessions = await send('GET', `/api/practice/sessions?playerId=${p2}&songKey=${SONG}`, { token, visitor: v });
    assert.equal(sessions.json().sessions.length, 1);

    const again = await send('POST', '/api/account/claim', { token, visitor: v });
    assert.deepEqual([again.status, again.json()], [200, { practicePlayers: 0 }]);
    assert.equal(await ownerOf(p1), accountId);
  });

  test('claim：第二個帳號在同一個瀏覽器登入，只認領沒人登入時建立的練習人', async () => {
    const v = newVisitor();
    const pA = randomUUID();
    await putPlayer(pA, { visitor: v });
    const a = await signIn('second-a');
    await send('POST', '/api/account/claim', { token: a.token, visitor: v });

    // A 登出後，同一個瀏覽器（同一個訪客 ID）沒登入時又建立一個
    const pAnon = randomUUID();
    await putPlayer(pAnon, { visitor: v });
    // 沒登入：看不到 A 的練習人
    assert.deepEqual(await listIds({ visitor: v }), [pAnon]);

    const b = await signIn('second-b');
    const r = await send('POST', '/api/account/claim', { token: b.token, visitor: v });
    assert.deepEqual(r.json(), { practicePlayers: 1 });
    assert.equal(await ownerOf(pA), a.accountId, 'A 的練習人不會被 B 認領');
    assert.equal(await ownerOf(pAnon), b.accountId);
    assert.deepEqual(await listIds({ token: a.token, visitor: v }), [pA]);
    assert.deepEqual(await listIds({ token: b.token, visitor: v }), [pAnon]);
  });

  test('claim：沒登入 401；CSRF（沒有或錯的 Origin 403）；訪客 ID 錯 400', async () => {
    const v = newVisitor();
    assert.deepEqual((await send('POST', '/api/account/claim', { visitor: v })).json().error, 'UNAUTHORIZED');
    const { token } = await signIn('csrf-claim');
    assert.equal((await send('POST', '/api/account/claim', { token, visitor: v, origin: null })).status, 403);
    assert.equal((await send('POST', '/api/account/claim', { token, visitor: v, origin: 'https://evil.test' })).status, 403);
    assert.equal((await send('POST', '/api/account/claim', { token, visitor: 'nope' })).json().error, 'INVALID_VISITOR_ID');
  });

  test('登入時的擁有權：新練習人記上帳號；跨裝置看得到；別的帳號與登出後都是 404', async () => {
    const v1 = newVisitor();
    const v2 = newVisitor();
    const { token, accountId } = await signIn('own');
    const p = randomUUID();
    assert.equal((await saveSession(p, { token, visitor: v1 })).status, 201);
    assert.equal(await ownerOf(p), accountId);
    // 另一台裝置（不同訪客 ID）登入同一個帳號
    assert.deepEqual(await listIds({ token, visitor: v2 }), [p]);
    assert.equal((await saveSession(p, { token, visitor: v2 })).status, 201);
    const summary = (await send('GET', '/api/practice/summary', { token, visitor: v2 })).json();
    assert.equal(summary.songs.find((s: { playerId: string }) => s.playerId === p)?.sessions, 2);

    // 登出（同一個訪客 ID）：看不到、改不了、刪不掉
    assert.deepEqual(await listIds({ visitor: v1 }), []);
    assert.equal((await putPlayer(p, { visitor: v1, nickname: 'x' })).status, 404);
    assert.equal((await saveSession(p, { visitor: v1 })).status, 404);
    assert.equal((await send('GET', `/api/practice/sessions?playerId=${p}&songKey=${SONG}`, { visitor: v1 })).status, 404);
    assert.equal((await send('DELETE', `/api/practice/players/${p}`, { visitor: v1 })).status, 404);
    assert.deepEqual((await send('GET', '/api/practice/summary', { visitor: v1 })).json().songs, []);

    // 別的帳號
    const other = await signIn('own-other');
    assert.equal((await putPlayer(p, { token: other.token, visitor: v1 })).status, 404);
    assert.equal((await send('DELETE', `/api/practice/players/${p}`, { token: other.token, visitor: v1 })).status, 404);

    // 登入時也看不到同一個訪客的匿名練習人（要先 claim）
    const anon = randomUUID();
    await putPlayer(anon, { visitor: v1 });
    assert.equal((await putPlayer(anon, { token, visitor: v1 })).status, 404);

    assert.equal((await send('DELETE', `/api/practice/players/${p}`, { token, visitor: v2 })).status, 204);
    assert.equal(await ownerOf(p), undefined);
  });

  test('練習人上限以帳號計（跨裝置），匿名的上限不算帳號的', async () => {
    const v1 = newVisitor();
    const v2 = newVisitor();
    const { token } = await signIn('cap');
    for (let i = 0; i < MAX_PLAYERS; i++) {
      assert.equal((await putPlayer(randomUUID(), { token, visitor: i % 2 ? v1 : v2 })).status, 200);
    }
    const over = await putPlayer(randomUUID(), { token, visitor: newVisitor() });
    assert.deepEqual([over.status, over.json().error], [409, 'TOO_MANY_PLAYERS']);
    // 同一個瀏覽器沒登入時仍可以建立匿名的練習人
    assert.equal((await putPlayer(randomUUID(), { visitor: v1 })).status, 200);
  });

  test('保存期限只清匿名的練習人；/api/privacy/delete 的範圍只有匿名資料', async () => {
    const v = newVisitor();
    const { token, accountId } = await signIn('retention');
    const anonOld = randomUUID();
    const accOld = randomUUID();
    const anonNew = randomUUID();
    await putPlayer(anonOld, { visitor: v });
    await putPlayer(anonNew, { visitor: v });
    await putPlayer(accOld, { token, visitor: v });
    await sql(`UPDATE practice_players SET last_practiced_at = now() - make_interval(days => $2) WHERE id = ANY($1::uuid[])`, [
      [anonOld, accOld],
      RETENTION_DAYS + 5,
    ]);
    await practice.purgeExpired();
    assert.equal(await ownerOf(anonOld), undefined, '過期的匿名練習人被清掉');
    assert.equal(await ownerOf(accOld), accountId, '帳號的練習人不受保存期限影響');
    assert.equal(await ownerOf(anonNew), null);

    // 隱私：刪除這個訪客的紀錄 → 只刪匿名的
    assert.equal(await practice.deleteVisitor(v), 1);
    assert.equal(await ownerOf(anonNew), undefined);
    assert.equal(await ownerOf(accOld), accountId);
  });

  test('刪除帳號：確認字樣、CSRF；session、身分、練習人與分數一起刪，清掉 cookie', async () => {
    const v = newVisitor();
    const { token, accountId } = await signIn('delete');
    const second = await signIn('delete'); // 同一個帳號的第二個 session（另一台裝置）
    assert.equal(second.accountId, accountId);
    const p = randomUUID();
    await saveSession(p, { token, visitor: v });
    const anon = randomUUID();
    await putPlayer(anon, { visitor: v });
    const count = async (table: string, col = 'account_id') =>
      (await sql<{ n: number }>(`SELECT count(*)::int AS n FROM ${table} WHERE ${col} = $1`, [accountId]))[0].n;

    // 沒登入
    assert.equal((await send('POST', '/api/account/delete', { body: { confirm: 'DELETE' } })).status, 401);
    // CSRF：沒有 Origin、別的 Origin、不是 JSON
    assert.equal((await send('POST', '/api/account/delete', { token, body: { confirm: 'DELETE' }, origin: null })).status, 403);
    assert.equal((await send('POST', '/api/account/delete', { token, body: { confirm: 'DELETE' }, origin: 'https://evil.test' })).status, 403);
    assert.equal(
      (await send('POST', '/api/account/delete', { token, body: 'confirm=DELETE', contentType: 'application/x-www-form-urlencoded' })).status,
      415,
    );
    // 確認字樣不對
    for (const body of [{}, { confirm: 'delete' }, { confirm: true }]) {
      const r = await send('POST', '/api/account/delete', { token, body });
      assert.deepEqual([r.status, r.json().error], [400, 'CONFIRM_REQUIRED'], JSON.stringify(body));
    }
    assert.equal((await send('POST', '/api/account/delete', { token })).json().error, 'CONFIRM_REQUIRED');
    assert.equal(await count('accounts', 'id'), 1, '被拒絕的請求不刪帳號');

    const r = await send('POST', '/api/account/delete', { token, body: { confirm: 'DELETE' } });
    assert.equal(r.status, 204, r.body);
    const cleared = setCookies(r).find((c) => c.startsWith('arpeglow_session='));
    assert.ok(cleared && /Max-Age=0/i.test(cleared) && /Path=\/api/i.test(cleared), cleared);

    assert.equal(await count('accounts', 'id'), 0);
    assert.equal(await count('account_sessions'), 0);
    assert.equal(await count('account_identities'), 0);
    assert.equal(await count('practice_players'), 0);
    assert.equal((await sql(`SELECT 1 FROM practice_sessions WHERE player_id = $1`, [p])).length, 0, '分數跟著練習人刪');
    assert.equal(await ownerOf(anon), null, '匿名的練習人不受影響');
    // 另一個 session 也失效
    assert.equal((await send('GET', '/api/account/me', { token: second.token })).status, 401);
    // 再刪一次：已經沒登入
    assert.equal((await send('POST', '/api/account/delete', { token, body: { confirm: 'DELETE' } })).status, 401);

    // 同一個 provider 身分再登入 → 全新的帳號
    const again = await signIn('delete');
    assert.notEqual(again.accountId, accountId);
  });
});
