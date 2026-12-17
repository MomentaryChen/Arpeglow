import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadAccountConfig } from '../config.js';
import { AuthError } from '../idToken.js';
import { buildProviders } from './index.js';
import { GOOGLE_AUTHORIZE_URL, GOOGLE_TOKEN_URL, googleProvider, type FetchLike } from './google.js';

const NOW = Date.UTC(2026, 11, 16, 8, 0, 0);
const nowSec = NOW / 1000;
const CLIENT = 'client-123.apps.googleusercontent.com';
const SECRET = 'shh-secret';
const REDIRECT = 'https://app.test/api/auth/google/callback';
const EXCHANGE = { code: 'auth-code', verifier: 'pkce-verifier', redirectUri: REDIRECT, nonce: 'n-abc' };

const claims = (o: Record<string, unknown> = {}) => ({
  iss: 'https://accounts.google.com',
  aud: CLIENT,
  exp: nowSec + 3600,
  iat: nowSec - 5,
  nonce: 'n-abc',
  sub: '1098765432',
  ...o,
});
const jwt = (payload: unknown) =>
  `${Buffer.from('{"alg":"RS256"}').toString('base64url')}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.sig`;

interface Call {
  url: string;
  init: RequestInit;
}

/** 假的 fetch：記下請求，回傳指定的狀態碼與內容 */
function fakeFetch(status: number, body: string | (() => never)) {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, init });
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () => (typeof body === 'string' ? body : body()),
    };
  };
  return { fetch, calls };
}

const provider = (fetch: FetchLike) => googleProvider({ clientId: CLIENT, clientSecret: SECRET, fetch, now: () => NOW });
const tokenResponse = (idToken: unknown) => JSON.stringify({ access_token: 'at', token_type: 'Bearer', expires_in: 3599, id_token: idToken });

async function rejectsWith(p: Promise<unknown>, code: string) {
  await assert.rejects(p, (e: unknown) => {
    assert.ok(e instanceof AuthError, `expected AuthError, got ${e}`);
    assert.equal(e.code, code);
    return true;
  });
}

describe('google provider：authorizeUrl', () => {
  test('scope 只有 openid，帶 PKCE S256、state、nonce、redirect_uri', () => {
    const p = provider(fakeFetch(200, '{}').fetch);
    const url = new URL(p.authorizeUrl({ state: 'st', nonce: 'nn', codeChallenge: 'cc', redirectUri: REDIRECT, stubSubject: 'ignored' }));
    assert.equal(`${url.origin}${url.pathname}`, GOOGLE_AUTHORIZE_URL);
    const q = Object.fromEntries(url.searchParams);
    assert.deepEqual(q, {
      client_id: CLIENT,
      redirect_uri: REDIRECT,
      response_type: 'code',
      scope: 'openid',
      state: 'st',
      nonce: 'nn',
      code_challenge: 'cc',
      code_challenge_method: 'S256',
    });
  });
});

describe('google provider：exchange', () => {
  test('成功：POST 表單到 token endpoint，帶 secret 與 verifier；回傳 subject', async () => {
    const f = fakeFetch(200, tokenResponse(jwt(claims())));
    assert.deepEqual(await provider(f.fetch).exchange(EXCHANGE), { subject: '1098765432' });
    assert.equal(f.calls.length, 1);
    const { url, init } = f.calls[0];
    assert.equal(url, GOOGLE_TOKEN_URL);
    assert.equal(init.method, 'POST');
    assert.equal((init.headers as Record<string, string>)['Content-Type'], 'application/x-www-form-urlencoded');
    assert.ok(init.signal, '要有逾時');
    assert.deepEqual(Object.fromEntries(new URLSearchParams(String(init.body))), {
      grant_type: 'authorization_code',
      code: 'auth-code',
      client_id: CLIENT,
      client_secret: SECRET,
      redirect_uri: REDIRECT,
      code_verifier: 'pkce-verifier',
    });
  });

  test('token endpoint 回錯誤（invalid_grant）：PROVIDER_ERROR，訊息不含 secret', async () => {
    const f = fakeFetch(400, JSON.stringify({ error: 'invalid_grant', error_description: 'Bad Request' }));
    await assert.rejects(provider(f.fetch).exchange(EXCHANGE), (e: unknown) => {
      assert.ok(e instanceof AuthError);
      assert.equal(e.code, 'PROVIDER_ERROR');
      assert.match(e.message, /400 invalid_grant/);
      assert.ok(!e.message.includes(SECRET));
      return true;
    });
  });
  test('token endpoint 5xx、回應不是 JSON：PROVIDER_ERROR', async () => {
    await rejectsWith(provider(fakeFetch(503, '<html>down</html>').fetch).exchange(EXCHANGE), 'PROVIDER_ERROR');
  });
  test('網路錯誤或逾時：PROVIDER_ERROR', async () => {
    const fetch: FetchLike = async () => {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    };
    await rejectsWith(provider(fetch).exchange(EXCHANGE), 'PROVIDER_ERROR');
  });
  test('讀回應失敗：PROVIDER_ERROR', async () => {
    const f = fakeFetch(200, () => {
      throw new Error('socket hang up');
    });
    await rejectsWith(provider(f.fetch).exchange(EXCHANGE), 'PROVIDER_ERROR');
  });
  test('200 但不是 JSON：PROVIDER_ERROR', async () => {
    await rejectsWith(provider(fakeFetch(200, 'not json').fetch).exchange(EXCHANGE), 'PROVIDER_ERROR');
  });
  test('200 但沒有 id_token（或不是字串、JSON 不是物件）：PROVIDER_ERROR', async () => {
    await rejectsWith(provider(fakeFetch(200, JSON.stringify({ access_token: 'at' })).fetch).exchange(EXCHANGE), 'PROVIDER_ERROR');
    await rejectsWith(provider(fakeFetch(200, tokenResponse(123)).fetch).exchange(EXCHANGE), 'PROVIDER_ERROR');
    await rejectsWith(provider(fakeFetch(200, 'null').fetch).exchange(EXCHANGE), 'PROVIDER_ERROR');
  });
  test('id_token 格式不對：ID_TOKEN_MALFORMED', async () => {
    await rejectsWith(provider(fakeFetch(200, tokenResponse('not-a-jwt')).fetch).exchange(EXCHANGE), 'ID_TOKEN_MALFORMED');
  });

  // §5.4 每一項 claim 檢查：provider 收到 token endpoint 的回應後都會走到
  const rejections: [string, Record<string, unknown>, string][] = [
    ['iss 不是 Google', { iss: 'https://evil.example' }, 'ID_TOKEN_ISSUER'],
    ['aud 是別的 client', { aud: 'other-client' }, 'ID_TOKEN_AUDIENCE'],
    ['exp 已過期', { exp: nowSec - 3600 }, 'ID_TOKEN_EXPIRED'],
    ['iat 在未來', { iat: nowSec + 3600 }, 'ID_TOKEN_IAT'],
    ['nonce 不符', { nonce: 'n-other' }, 'ID_TOKEN_NONCE'],
    ['nonce 沒有', { nonce: undefined }, 'ID_TOKEN_NONCE'],
    ['sub 空的', { sub: '' }, 'ID_TOKEN_SUBJECT'],
    ['sub 太長', { sub: 'x'.repeat(256) }, 'ID_TOKEN_SUBJECT'],
  ];
  for (const [name, o, code] of rejections) {
    test(`拒絕：${name} → ${code}`, async () => {
      await rejectsWith(provider(fakeFetch(200, tokenResponse(jwt(claims(o)))).fetch).exchange(EXCHANGE), code);
    });
  }
  test('nonce 用 exchange 傳進來的值比對（不是 authorizeUrl 的）', async () => {
    const f = fakeFetch(200, tokenResponse(jwt(claims({ nonce: 'flow-nonce' }))));
    assert.deepEqual(await provider(f.fetch).exchange({ ...EXCHANGE, nonce: 'flow-nonce' }), { subject: '1098765432' });
  });
  test('Microsoft 的 tid 不會變成 tenant', async () => {
    const f = fakeFetch(200, tokenResponse(jwt(claims({ tid: '9188040d-6c67-4c5b-b112-36a304b66dad' }))));
    assert.deepEqual(await provider(f.fetch).exchange(EXCHANGE), { subject: '1098765432' });
  });
});

describe('buildProviders：google', () => {
  const ids = (env: Record<string, string>) => [...buildProviders(loadAccountConfig(env)).keys()];
  test('GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET + PUBLIC_ORIGIN：啟用 google', () => {
    assert.deepEqual(ids({ PUBLIC_ORIGIN: 'https://a.test', GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's' }), ['google']);
  });
  test('google 排在 stub 前面', () => {
    assert.deepEqual(ids({ PUBLIC_ORIGIN: 'https://a.test', GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's', AUTH_STUB: '1' }), ['google', 'stub', 'stub2']);
  });
  test('只有 id 沒有 secret、或沒有 PUBLIC_ORIGIN：不啟用', () => {
    assert.deepEqual(ids({ PUBLIC_ORIGIN: 'https://a.test', GOOGLE_CLIENT_ID: 'id' }), []);
    assert.deepEqual(ids({ GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's' }), []);
  });
});
