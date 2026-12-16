import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { accountCookies, accountCsrfHook, csrfProtectedPath, originAllowed, sanitizeReturnTo } from './http.js';
import { publicSigninCode } from './routes.js';

describe('sanitizeReturnTo', () => {
  test('同站路徑原樣保留（含 query）', () => {
    assert.equal(sanitizeReturnTo('/'), '/');
    assert.equal(sanitizeReturnTo('/practice?song=abc'), '/practice?song=abc');
  });
  test('去掉 #…', () => {
    assert.equal(sanitizeReturnTo('/chords#sheet=1'), '/chords');
    assert.equal(sanitizeReturnTo('/#signin=ok'), '/');
  });
  test('其他網站、// 開頭、絕對網址、反斜線、控制字元 → /', () => {
    for (const v of [
      '//evil.example',
      '//evil.example/path',
      'https://evil.example/',
      'http:/evil',
      'javascript:alert(1)',
      '/\\evil.example',
      '\\\\evil.example',
      '/ok\nSet-Cookie: x',
      '/a\u0000b',
      'relative/path',
      '',
      undefined,
      ['/a'],
      '/' + 'a'.repeat(2000),
    ]) {
      assert.equal(sanitizeReturnTo(v), '/', JSON.stringify(v));
    }
  });
});

describe('originAllowed', () => {
  const allowed = new Set(['https://a.test', 'http://localhost:5173']);
  test('完全相同才接受', () => {
    assert.equal(originAllowed('https://a.test', allowed), true);
    assert.equal(originAllowed('HTTPS://A.TEST', allowed), true);
    assert.equal(originAllowed('http://localhost:5173', allowed), true);
  });
  test('其他來源、null、沒有、格式錯誤都拒絕', () => {
    for (const o of ['https://a.test.evil', 'http://a.test', 'https://b.test', 'null', '', undefined, 'not a url', ['https://a.test']]) {
      assert.equal(originAllowed(o, allowed), false, String(o));
    }
  });
  test('CSRF 檢查的路徑：/api/account、/api/sync', () => {
    assert.equal(csrfProtectedPath('/api/account/logout'), true);
    assert.equal(csrfProtectedPath('/api/sync/items/song/x?baseVersion=1'), true);
    assert.equal(csrfProtectedPath('/api/accounts'), false);
    assert.equal(csrfProtectedPath('/api/auth/stub/start'), false);
    assert.equal(csrfProtectedPath('/api/practice/players'), false);
  });
});

describe('cookie 屬性', () => {
  test('arpeglow_session：Path=/api、HttpOnly、Secure、SameSite=Lax、1 年', () => {
    assert.equal(accountCookies(true).session('tok'), 'arpeglow_session=tok; Path=/api; HttpOnly; SameSite=Lax; Secure; Max-Age=31536000');
  });
  test('arpeglow_login：Path=/api/auth、600 秒', () => {
    assert.equal(accountCookies(true).login('id'), 'arpeglow_login=id; Path=/api/auth; HttpOnly; SameSite=Lax; Secure; Max-Age=600');
  });
  test('清除：Max-Age=0；COOKIE_SECURE=false 時沒有 Secure', () => {
    assert.equal(accountCookies(false).clearSession(), 'arpeglow_session=; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0');
    assert.equal(accountCookies(true).clearLogin(), 'arpeglow_login=; Path=/api/auth; HttpOnly; SameSite=Lax; Secure; Max-Age=0');
  });
});

test('publicSigninCode：ID token 的細節不外露', () => {
  assert.equal(publicSigninCode('ID_TOKEN_NONCE'), 'TOKEN_INVALID');
  assert.equal(publicSigninCode('PROVIDER_ERROR'), 'PROVIDER_ERROR');
  assert.equal(publicSigninCode('TOKEN_ENDPOINT_500'), 'PROVIDER_ERROR');
  assert.equal(publicSigninCode('IDENTITY_IN_USE'), 'IDENTITY_IN_USE');
});

describe('accountCsrfHook', () => {
  async function app() {
    const a = Fastify();
    a.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_r, body, done) => done(null, body));
    a.addHook('onRequest', accountCsrfHook(new Set(['https://a.test'])));
    a.post('/api/account/logout', async (_r, reply) => reply.code(204).send());
    a.put('/api/sync/blobs/:collection/:id', async (_r, reply) => reply.code(200).send({ version: 1 }));
    a.post('/api/practice/x', async (_r, reply) => reply.code(204).send());
    await a.ready();
    return a;
  }
  test('網址編碼繞不過去（依比對到的路由判斷）', async () => {
    const a = await app();
    for (const url of ['/api/account/logout', '/api/%61ccount/logout', '/api/account/logout/', '/api/account/logout?x=1']) {
      const r = await a.inject({ method: 'POST', url, headers: { origin: 'https://evil.example' } });
      assert.equal(r.statusCode, 403, url);
    }
    const ok = await a.inject({ method: 'POST', url: '/api/%61ccount/logout', headers: { origin: 'https://a.test' } });
    assert.equal(ok.statusCode, 204);
  });
  test('blob 上傳接受 application/octet-stream，其他路徑不接受', async () => {
    const a = await app();
    const headers = { origin: 'https://a.test', 'content-type': 'application/octet-stream' };
    const blob = await a.inject({ method: 'PUT', url: '/api/sync/blobs/song/abc', headers, payload: Buffer.from([1]) });
    assert.equal(blob.statusCode, 200);
    const other = await a.inject({ method: 'POST', url: '/api/account/logout', headers, payload: Buffer.from([1]) });
    assert.equal(other.statusCode, 415);
    assert.equal(JSON.parse(other.body).error, 'UNSUPPORTED_MEDIA_TYPE');
  });
  test('其他路徑不檢查', async () => {
    const a = await app();
    assert.equal((await a.inject({ method: 'POST', url: '/api/practice/x', headers: { origin: 'https://evil.example' } })).statusCode, 204);
  });
});
