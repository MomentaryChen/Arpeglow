import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { registerAdmin } from './admin.js';
import type { Db } from './db.js';
import type { Audit } from './audit.js';
import { hashPassword } from './auth.js';
import { Settings } from './settings.js';

/**
 * 管理 API 的驗證 hook：網址用 %XX 編碼時（例如 /api/%61dmin/...），Fastify 一樣會比對到管理 API 的路由，
 * hook 必須照樣要求登入，不能因為原始網址不是 /api/admin/ 開頭就放行。
 * 沒帶 session cookie 時 authenticate 不會碰資料庫，所以 db 用一律丟錯的 stub。
 */
async function build() {
  const app = Fastify();
  const fail = () => {
    throw new Error('db should not be used');
  };
  registerAdmin(app, {
    db: { enabled: true, exec: fail, write: fail, tx: fail } as unknown as Db,
    audit: { write: async () => {} } as unknown as Audit,
    settings: { list: () => [{ key: 'leak' }], get: () => null, getInt: () => 0 } as unknown as Settings,
    adminToken: '',
    trustProxy: false,
    cookieSecure: true,
    allowedOrigins: [],
    secrets: { youtubeApiKey: true, adminToken: false, database: true },
  });
  await app.ready();
  return app;
}

test('admin API requires a session even when the path is percent-encoded', async () => {
  const app = await build();
  for (const url of [
    '/api/admin/settings',
    '/api/%61dmin/settings',
    '/%61pi/admin/settings',
    '/api/admin/%73ettings',
    '/api/%61dmin/users',
    '/api/%61dmin/settings?x=1',
  ]) {
    const res = await app.inject({ method: 'GET', url });
    assert.equal(res.statusCode, 401, url);
    assert.equal(res.json().error, 'UNAUTHORIZED', url);
    assert.equal(res.headers['x-robots-tag'], 'noindex, nofollow', url);
  }
  await app.close();
});

test('percent-encoded admin writes are rejected before the handler runs', async () => {
  const app = await build();
  const res = await app.inject({
    method: 'POST',
    url: '/api/%61dmin/users',
    headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
    payload: { username: 'x' },
  });
  assert.equal(res.statusCode, 401);
  await app.close();
});

test('public admin endpoints stay public when encoded', async () => {
  const app = await build();
  // 初始化狀態查詢不需要登入；編碼後的路徑要得到相同結果（不是 401）
  const plain = await app.inject({ method: 'GET', url: '/api/admin/setup' });
  const encoded = await app.inject({ method: 'GET', url: '/api/%61dmin/setup' });
  assert.notEqual(plain.statusCode, 401);
  assert.equal(encoded.statusCode, plain.statusCode);
  await app.close();
});

test('search template preview requires an admin session (no YouTube call without login)', async () => {
  const app = await build();
  for (const url of ['/api/admin/search-templates/preview', '/api/%61dmin/search-templates/preview']) {
    const res = await app.inject({
      method: 'POST',
      url,
      headers: { 'content-type': 'application/json' },
      payload: { instrument: 'piano', input: '晴天' },
    });
    assert.equal(res.statusCode, 401, url);
    assert.equal(res.json().error, 'UNAUTHORIZED', url);
  }
  await app.close();
});

test('search template preview: logged-in admin gets the query without saving or calling YouTube', async () => {
  const app = Fastify();
  const fail = () => {
    throw new Error('db write should not be used');
  };
  const { DEFAULT_SEARCH_TEMPLATES } = await import('./searchTemplates.js');
  registerAdmin(app, {
    // authenticate() 讀 session：直接回一個已登入的管理者
    db: { enabled: true, exec: async () => ({ user: { username: 'admin' }, tokenHash: 'h' }), write: fail, tx: fail } as unknown as Db,
    audit: { write: async () => {} } as unknown as Audit,
    settings: { get: () => DEFAULT_SEARCH_TEMPLATES, getInt: () => 0 } as unknown as Settings,
    adminToken: '',
    trustProxy: false,
    cookieSecure: true,
    allowedOrigins: [],
    secrets: { youtubeApiKey: true, adminToken: false, database: true },
  });
  await app.ready();
  const post = (payload: unknown) =>
    app.inject({
      method: 'POST',
      url: '/api/admin/search-templates/preview',
      headers: { 'content-type': 'application/json', host: 'admin.test', origin: 'https://admin.test', cookie: 'yt2_admin_session=x' },
      payload: payload as object,
    });

  let res = await post({ instrument: 'guitar', input: '晴天' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().query, '晴天 吉他 和弦');
  assert.equal(res.json().isDefault, true);

  const draft = JSON.parse(JSON.stringify(DEFAULT_SEARCH_TEMPLATES));
  draft.guitar.append.zh = [{ word: '吉他譜', aliases: [] }];
  res = await post({ instrument: 'guitar', input: '晴天', templates: draft });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().query, '晴天 吉他譜');
  assert.equal(res.json().liveQuery, '晴天 吉他 和弦');

  draft.guitar.append.zh = [{ word: ' ', aliases: [] }];
  res = await post({ instrument: 'guitar', input: '晴天', templates: draft });
  assert.equal(res.statusCode, 400);
  assert.equal(res.json().error, 'INVALID_VALUE');

  assert.equal((await post({ instrument: 'bass', input: '晴天' })).json().error, 'BAD_INSTRUMENT');
  assert.equal((await post({ instrument: 'piano', input: ' ' })).json().error, 'QUERY_REQUIRED');
  await app.close();
});

/** 登入中的管理者；設定是真的 Settings，資料庫一寫就丟錯（驗證沒過就不該寫） */
test('INVALID_VALUE、WEAK_PASSWORD 的回應：error 與中文 message 不變，多了 detail 與 params', async () => {
  const app = Fastify();
  const fail = () => {
    throw new Error('db write should not be used');
  };
  const password_hash = await hashPassword('current-password');
  const db = { enabled: true, exec: async () => ({ user: { username: 'admin', password_hash }, tokenHash: 'h' }), write: fail, tx: fail } as unknown as Db;
  registerAdmin(app, {
    db,
    audit: { write: async () => {} } as unknown as Audit,
    settings: new Settings(db),
    adminToken: '',
    trustProxy: false,
    cookieSecure: true,
    allowedOrigins: [],
    secrets: { youtubeApiKey: true, adminToken: false, database: true },
  });
  await app.ready();
  const send = async (method: 'PUT' | 'POST', url: string, payload: object) => {
    const res = await app.inject({
      method,
      url,
      headers: { 'content-type': 'application/json', host: 'admin.test', origin: 'https://admin.test', cookie: 'yt2_admin_session=x' },
      payload,
    });
    return [res.statusCode, res.json()];
  };
  assert.deepEqual(await send('PUT', '/api/admin/settings/takedownResponseDays', { value: 31 }), [
    400,
    { error: 'INVALID_VALUE', detail: 'SETTING_OUT_OF_RANGE', params: { min: 1, max: 30 }, message: '必須介於 1 到 30' },
  ]);
  assert.deepEqual(await send('PUT', '/api/admin/settings/nope', { value: 1 }), [404, { error: 'UNKNOWN_SETTING', message: '沒有這個設定' }]);
  assert.deepEqual(await send('POST', '/api/admin/search-templates/preview', { instrument: 'piano', input: 'x', templates: { bass: 1 } }), [
    400,
    { error: 'INVALID_VALUE', detail: 'TEMPLATE_UNKNOWN_FIELD', params: { part: 'templates', field: 'bass' }, message: '搜尋範本有不認得的欄位「bass」' },
  ]);
  assert.deepEqual(await send('POST', '/api/admin/auth/password', { currentPassword: 'current-password', newPassword: 'short' }), [
    400,
    { error: 'WEAK_PASSWORD', detail: 'PASSWORD_TOO_SHORT', params: { min: 12 }, message: '新密碼至少要 12 個字' },
  ]);
  await app.close();
});
