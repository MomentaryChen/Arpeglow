import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { registerAdmin } from './admin.js';
import type { Db } from './db.js';
import type { Audit } from './audit.js';
import type { Settings } from './settings.js';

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
