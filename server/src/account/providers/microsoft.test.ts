import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadAccountConfig } from '../config.js';
import { AuthError } from '../idToken.js';
import type { FetchLike } from './google.js';
import { buildProviders } from './index.js';
import { MICROSOFT_AUTHORIZE_URL, MICROSOFT_TOKEN_URL, microsoftProvider } from './microsoft.js';

const NOW = Date.UTC(2026, 11, 16, 8, 0, 0);
const nowSec = NOW / 1000;
const CLIENT = '11111111-2222-3333-4444-555555555555';
const SECRET = 'ms-shh-secret';
const REDIRECT = 'https://app.test/api/auth/microsoft/callback';
const EXCHANGE = { code: 'auth-code', verifier: 'pkce-verifier', redirectUri: REDIRECT, nonce: 'n-abc' };
/** 個人 Microsoft 帳號（MSA）固定的 tenant id */
const PERSONAL_TID = '9188040d-6c67-4c5b-b112-36a304b66dad';
/** 某個組織（工作或學校帳號）的 tenant id */
const WORK_TID = '72f988bf-86f1-41af-91ab-2d7cd011db47';

const claims = (o: Record<string, unknown> = {}) => {
  const tid = (o.tid as string | undefined) ?? PERSONAL_TID;
  return {
    iss: `https://login.microsoftonline.com/${tid}/v2.0`,
    aud: CLIENT,
    exp: nowSec + 3600,
    iat: nowSec - 5,
    nonce: 'n-abc',
    sub: 'AAAAAAAAAAAAAAAAAAAAAIkzqFVrSaSaFHy782bbtaQ',
    tid,
    ver: '2.0',
    ...o,
  };
};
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

const provider = (fetch: FetchLike) => microsoftProvider({ clientId: CLIENT, clientSecret: SECRET, fetch, now: () => NOW });
const tokenResponse = (idToken: unknown) =>
  JSON.stringify({ token_type: 'Bearer', scope: 'openid', expires_in: 3599, access_token: 'at', id_token: idToken });

async function rejectsWith(p: Promise<unknown>, code: string) {
  await assert.rejects(p, (e: unknown) => {
    assert.ok(e instanceof AuthError, `expected AuthError, got ${e}`);
    assert.equal(e.code, code);
    return true;
  });
}

describe('microsoft provider：authorizeUrl', () => {
  test('common endpoint；scope 只有 openid，帶 PKCE S256、state、nonce、redirect_uri；忽略 stubSubject', () => {
    const p = provider(fakeFetch(200, '{}').fetch);
    const url = new URL(p.authorizeUrl({ state: 'st', nonce: 'nn', codeChallenge: 'cc', redirectUri: REDIRECT, stubSubject: 'ignored' }));
    assert.equal(`${url.origin}${url.pathname}`, MICROSOFT_AUTHORIZE_URL);
    assert.equal(MICROSOFT_AUTHORIZE_URL, 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize');
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      client_id: CLIENT,
      redirect_uri: REDIRECT,
      response_type: 'code',
      response_mode: 'query',
      scope: 'openid',
      state: 'st',
      nonce: 'nn',
      code_challenge: 'cc',
      code_challenge_method: 'S256',
    });
  });
});

describe('microsoft provider：exchange', () => {
  test('成功（個人帳號）：POST 表單到 token endpoint，帶 secret 與 verifier；回傳 subject 與 tenant', async () => {
    const f = fakeFetch(200, tokenResponse(jwt(claims())));
    assert.deepEqual(await provider(f.fetch).exchange(EXCHANGE), {
      subject: 'AAAAAAAAAAAAAAAAAAAAAIkzqFVrSaSaFHy782bbtaQ',
      tenant: PERSONAL_TID,
    });
    assert.equal(f.calls.length, 1);
    const { url, init } = f.calls[0];
    assert.equal(url, MICROSOFT_TOKEN_URL);
    assert.equal(url, 'https://login.microsoftonline.com/common/oauth2/v2.0/token');
    assert.equal(init.method, 'POST');
    assert.equal((init.headers as Record<string, string>)['Content-Type'], 'application/x-www-form-urlencoded');
    assert.equal(init.redirect, 'error');
    assert.ok(init.signal, '要有逾時');
    assert.deepEqual(Object.fromEntries(new URLSearchParams(String(init.body))), {
      grant_type: 'authorization_code',
      code: 'auth-code',
      client_id: CLIENT,
      client_secret: SECRET,
      redirect_uri: REDIRECT,
      code_verifier: 'pkce-verifier',
      scope: 'openid',
    });
  });

  test('成功（組織帳號）：issuer 用該組織的 tid，tenant 存小寫', async () => {
    const f = fakeFetch(200, tokenResponse(jwt(claims({ tid: WORK_TID }))));
    assert.deepEqual(await provider(f.fetch).exchange(EXCHANGE), {
      subject: 'AAAAAAAAAAAAAAAAAAAAAIkzqFVrSaSaFHy782bbtaQ',
      tenant: WORK_TID,
    });
    const upper = WORK_TID.toUpperCase();
    const g = fakeFetch(200, tokenResponse(jwt(claims({ tid: upper }))));
    assert.equal((await provider(g.fetch).exchange(EXCHANGE)).tenant, WORK_TID);
  });

  test('aud 是包含 client id 的陣列：通過', async () => {
    const f = fakeFetch(200, tokenResponse(jwt(claims({ aud: ['other', CLIENT] }))));
    assert.equal((await provider(f.fetch).exchange(EXCHANGE)).tenant, PERSONAL_TID);
  });

  test('token endpoint 回錯誤（invalid_grant + AADSTS）：PROVIDER_ERROR，訊息只有代碼，不含 secret 與 error_description', async () => {
    const f = fakeFetch(
      400,
      JSON.stringify({
        error: 'invalid_grant',
        error_description: 'AADSTS70008: The provided authorization code has expired. secret-ish detail',
        error_codes: [70008],
      }),
    );
    await assert.rejects(provider(f.fetch).exchange(EXCHANGE), (e: unknown) => {
      assert.ok(e instanceof AuthError);
      assert.equal(e.code, 'PROVIDER_ERROR');
      assert.match(e.message, /400 invalid_grant AADSTS70008$/);
      assert.ok(!e.message.includes(SECRET));
      assert.ok(!e.message.includes('secret-ish'));
      return true;
    });
  });
  test('token endpoint 401（client secret 錯或過期）：PROVIDER_ERROR', async () => {
    const f = fakeFetch(401, JSON.stringify({ error: 'invalid_client', error_codes: [7000215] }));
    await rejectsWith(provider(f.fetch).exchange(EXCHANGE), 'PROVIDER_ERROR');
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

  // §5.4 每一項 claim 檢查（Microsoft 欄）
  const rejections: [string, Record<string, unknown>, string][] = [
    ['iss 的 tid 和 token 的 tid 不同', { iss: `https://login.microsoftonline.com/${WORK_TID}/v2.0` }, 'ID_TOKEN_ISSUER'],
    ['iss 用 common（沒換成 tid）', { iss: 'https://login.microsoftonline.com/common/v2.0' }, 'ID_TOKEN_ISSUER'],
    ['iss 用 {tenantid} 樣板', { iss: 'https://login.microsoftonline.com/{tenantid}/v2.0' }, 'ID_TOKEN_ISSUER'],
    ['iss 是 v1 的 sts.windows.net', { iss: `https://sts.windows.net/${PERSONAL_TID}/` }, 'ID_TOKEN_ISSUER'],
    ['iss 是 Google', { iss: 'https://accounts.google.com' }, 'ID_TOKEN_ISSUER'],
    ['沒有 tid', { tid: undefined, iss: `https://login.microsoftonline.com/${PERSONAL_TID}/v2.0` }, 'ID_TOKEN_ISSUER'],
    ['tid 不是 GUID', { tid: 'common' }, 'ID_TOKEN_ISSUER'],
    ['aud 是別的 client', { aud: 'other-client' }, 'ID_TOKEN_AUDIENCE'],
    ['aud 沒有', { aud: undefined }, 'ID_TOKEN_AUDIENCE'],
    ['exp 已過期', { exp: nowSec - 3600 }, 'ID_TOKEN_EXPIRED'],
    ['exp 沒有', { exp: undefined }, 'ID_TOKEN_EXPIRED'],
    ['iat 在未來', { iat: nowSec + 3600 }, 'ID_TOKEN_IAT'],
    ['iat 沒有', { iat: undefined }, 'ID_TOKEN_IAT'],
    ['nonce 不符', { nonce: 'n-other' }, 'ID_TOKEN_NONCE'],
    ['nonce 沒有', { nonce: undefined }, 'ID_TOKEN_NONCE'],
    ['sub 空的', { sub: '' }, 'ID_TOKEN_SUBJECT'],
    ['sub 沒有', { sub: undefined }, 'ID_TOKEN_SUBJECT'],
    ['sub 太長', { sub: 'x'.repeat(256) }, 'ID_TOKEN_SUBJECT'],
  ];
  for (const [name, o, code] of rejections) {
    test(`拒絕：${name} → ${code}`, async () => {
      await rejectsWith(provider(fakeFetch(200, tokenResponse(jwt(claims(o)))).fetch).exchange(EXCHANGE), code);
    });
  }
  test('nonce 用 exchange 傳進來的值比對', async () => {
    const f = fakeFetch(200, tokenResponse(jwt(claims({ nonce: 'flow-nonce' }))));
    assert.equal((await provider(f.fetch).exchange({ ...EXCHANGE, nonce: 'flow-nonce' })).tenant, PERSONAL_TID);
  });
});

describe('buildProviders：microsoft', () => {
  const ids = (env: Record<string, string>) => [...buildProviders(loadAccountConfig(env)).keys()];
  const MS = { MICROSOFT_CLIENT_ID: 'id', MICROSOFT_CLIENT_SECRET: 's' };
  test('MICROSOFT_CLIENT_ID + MICROSOFT_CLIENT_SECRET + PUBLIC_ORIGIN：啟用 microsoft', () => {
    assert.deepEqual(ids({ PUBLIC_ORIGIN: 'https://a.test', ...MS }), ['microsoft']);
  });
  test('順序：google、microsoft、stub', () => {
    assert.deepEqual(ids({ PUBLIC_ORIGIN: 'https://a.test', GOOGLE_CLIENT_ID: 'g', GOOGLE_CLIENT_SECRET: 'gs', ...MS, AUTH_STUB: '1' }), [
      'google',
      'microsoft',
      'stub',
      'stub2',
    ]);
  });
  test('只有 id 沒有 secret、或沒有 PUBLIC_ORIGIN：不啟用', () => {
    assert.deepEqual(ids({ PUBLIC_ORIGIN: 'https://a.test', MICROSOFT_CLIENT_ID: 'id' }), []);
    assert.deepEqual(ids(MS), []);
  });
});
