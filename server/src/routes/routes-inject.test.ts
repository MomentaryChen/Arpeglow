import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { RateLimiter } from '../limits.js';
import { YouTubeError } from '../youtube.js';
import { errorHandler } from '../errors.js';
import { ajvOptions, allowEmptyJsonBody } from '../http.js';
import type { RouteDeps } from './deps.js';
import { registerSearchRoutes } from './search.js';
import { registerLinkCheckRoutes } from './linkCheck.js';
import { registerPublicRoutes } from './public.js';
import { registerAdminCatalogRoutes } from './adminCatalog.js';

/**
 * 路由層級回歸測試：用 app.inject 打拆分後的路由，確認狀態碼、錯誤代碼、訊息與拆分前相同。
 * 不需要資料庫；服務用 stub 取代，管理 API 的登入由測試 hook 直接塞 req.admin。
 */

const V = '123e4567-e89b-12d3-a456-426614174000';

type Calls = Record<string, unknown[][]>;

async function build(opts: { reportLimit?: number; fail?: Partial<Record<string, unknown>> } = {}) {
  const calls: Calls = {};
  const fail = opts.fail ?? {};
  const stub =
    (name: string, result?: unknown) =>
    async (...args: unknown[]) => {
      (calls[name] ??= []).push(args);
      if (name in fail) throw fail[name];
      return typeof result === 'function' ? (result as (...a: unknown[]) => unknown)(...args) : result;
    };
  const deps = {
    db: { enabled: false },
    settings: { get: () => null, getInt: () => 3 },
    audit: { write: stub('audit.write') },
    analytics: {
      deleteVisitor: stub('analytics.deleteVisitor', { searches: 0, events: 0 }),
      recordClientEvent: (e: unknown) => (calls['analytics.recordClientEvent'] ??= []).push([e]),
      recordSearch: () => {},
      stats: stub('analytics.stats', null),
    },
    catalog: {
      listFeatured: stub('catalog.listFeatured', []),
      addFeatured: stub('catalog.addFeatured'),
      removeFeatured: stub('catalog.removeFeatured', false),
      invalidateDashboard: () => {},
      dashboard: stub('catalog.dashboard', { featured: [], trending: [], recent: [], searchedMidi: [] }),
      saveVideos: () => {},
    },
    blocklist: {
      list: stub('blocklist.list', []),
      add: stub('blocklist.add', (kind: unknown, value: unknown, reason: unknown) => ({ id: '1', kind, value, reason })),
      remove: stub('blocklist.remove', null),
      ensureLoaded: async () => true,
      apply: <T>(x: T) => x,
      isUrlBlocked: () => false,
    },
    reports: {
      create: stub('reports.create', 7),
      list: stub('reports.list', []),
      resolve: stub('reports.resolve', null),
    },
    searchCache: { stats: stub('searchCache.stats', {}), purge: stub('searchCache.purge', { deleted: 0 }) },
    quota: { status: () => ({}) },
    limits: {
      search: new RateLimiter(1000, 60_000),
      youtubeHour: new RateLimiter(1000, 60_000),
      youtubeDay: new RateLimiter(1000, 60_000),
      linkCheck: new RateLimiter(1000, 60_000),
      linkExpand: new RateLimiter(1000, 60_000),
      report: new RateLimiter(opts.reportLimit ?? 1000, 3_600_000),
    },
    youtubeApiKey: undefined,
    eventsRetentionDays: 400,
    cacheTtlMinutes: 1440,
  } as unknown as RouteDeps;

  const app = Fastify({ ajv: ajvOptions });
  allowEmptyJsonBody(app);
  app.setErrorHandler(errorHandler);
  // 取代 registerAdmin 的驗證 hook：直接視為已登入
  app.decorateRequest('admin', null);
  app.addHook('onRequest', async (req) => {
    req.admin = { user: { username: 'tester' }, sessionHash: 'x' } as never;
  });
  registerSearchRoutes(app, deps);
  registerLinkCheckRoutes(app, deps);
  registerPublicRoutes(app, deps);
  registerAdminCatalogRoutes(app, deps);
  await app.ready();
  return { app, calls };
}

const json = { 'content-type': 'application/json' };

async function post(app: Awaited<ReturnType<typeof build>>['app'], url: string, body: unknown, raw = false) {
  const res = await app.inject({ method: 'POST', url, headers: json, payload: raw ? (body as string) : JSON.stringify(body) });
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : undefined, headers: res.headers };
}

const INVALID_VIDEO = { error: 'INVALID_VIDEO', message: '影片 ID 不正確' };
const INVALID_REASON = { error: 'INVALID_REASON', message: '請選擇檢舉原因' };
const INVALID_URL = { error: 'INVALID_URL', message: '連結格式不正確' };

test('POST /api/reports：驗證錯誤的代碼、訊息與檢查順序', async () => {
  const { app } = await build();
  const cases: Array<[unknown, number, unknown]> = [
    [{}, 400, INVALID_VIDEO],
    [{ videoId: 'abc' }, 400, INVALID_VIDEO],
    [{ videoId: 12345678901 }, 400, INVALID_VIDEO],
    [{ videoId: ['abcdefghijk'] }, 400, INVALID_VIDEO],
    [{ videoId: 'abcdefghij!', reason: 'copyright' }, 400, INVALID_VIDEO],
    [{ reason: 'copyright' }, 400, INVALID_VIDEO],
    [{ videoId: 'bad', reason: 'nope' }, 400, INVALID_VIDEO],
    [{ videoId: 'abcdefghijk' }, 400, INVALID_REASON],
    [{ videoId: 'abcdefghijk', reason: 'nope' }, 400, INVALID_REASON],
    [{ videoId: 'abcdefghijk', reason: ['copyright'] }, 400, INVALID_REASON],
    [{ videoId: 'abcdefghijk', reason: null }, 400, INVALID_REASON],
    [{ videoId: 'abcdefghijk', reason: 'copyright', url: 'notaurl' }, 400, INVALID_URL],
    [null, 400, INVALID_VIDEO],
    [[], 400, INVALID_VIDEO],
    ['x', 400, INVALID_VIDEO],
    [123, 400, INVALID_VIDEO],
  ];
  for (const [body, status, expected] of cases) {
    const r = await post(app, '/api/reports', body);
    assert.equal(r.status, status, JSON.stringify(body));
    assert.deepEqual(r.body, expected, JSON.stringify(body));
  }
  const empty = await post(app, '/api/reports', '', true);
  assert.deepEqual([empty.status, empty.body], [400, INVALID_VIDEO]);
});

test('POST /api/reports：成功時 201，選填欄位照舊處理', async () => {
  const { app, calls } = await build();
  const r = await post(app, '/api/reports', {
    videoId: 'abcdefghijk',
    reason: 'copyright',
    visitorId: V.toUpperCase(),
    url: 123,
    message: '  hi  ',
    contact: 5,
    extra: true,
  });
  assert.deepEqual([r.status, r.body], [201, { ok: true, reportId: 7 }]);
  assert.deepEqual(calls['reports.create'][0][0], {
    visitorId: V,
    videoId: 'abcdefghijk',
    url: undefined,
    reason: 'copyright',
    message: 'hi',
    contact: undefined,
  });
});

test('POST /api/reports：限流在驗證之前，格式錯誤的檢舉也計次', async () => {
  const { app } = await build({ reportLimit: 1 });
  assert.equal((await post(app, '/api/reports', {})).status, 400);
  const r = await post(app, '/api/reports', {});
  assert.equal(r.status, 429);
  assert.equal(r.body.error, 'RATE_LIMITED');
  assert.equal(r.body.message, '檢舉次數太多，請稍後再試');
  assert.equal(r.headers['retry-after'], String(r.body.retryAfterSec));
});

test('POST /api/privacy/delete：INVALID_VISITOR_ID 不帶 message；資料庫錯誤 503', async () => {
  const { app } = await build();
  for (const body of [{}, { visitorId: 'x' }, { visitorId: [V] }, { visitorId: 1 }, null, [], 'x']) {
    const r = await post(app, '/api/privacy/delete', body);
    assert.deepEqual([r.status, r.body], [400, { error: 'INVALID_VISITOR_ID' }], JSON.stringify(body));
  }
  const ok = await post(app, '/api/privacy/delete', { visitorId: V.toUpperCase() });
  assert.deepEqual([ok.status, ok.body], [200, { ok: true, searches: 0, events: 0 }]);

  const { app: noDb } = await build({ fail: { 'analytics.deleteVisitor': new Error('DATABASE_DISABLED') } });
  const r = await post(noDb, '/api/privacy/delete', { visitorId: V });
  assert.deepEqual([r.status, r.body], [503, { error: 'DATABASE_DISABLED', message: '資料庫未設定或無法連線' }]);
});

test('POST /api/track：先檢查 visitorId 再檢查 type；選填欄位格式不對就忽略', async () => {
  const { app, calls } = await build();
  const cases: Array<[unknown, string]> = [
    [{}, 'INVALID_VISITOR_ID'],
    [{ type: 'page_view' }, 'INVALID_VISITOR_ID'],
    [{ visitorId: 'x', type: 'nope' }, 'INVALID_VISITOR_ID'],
    [{ visitorId: 'x' }, 'INVALID_VISITOR_ID'],
    [{ visitorId: [V], type: 'page_view' }, 'INVALID_VISITOR_ID'],
    [{ visitorId: null, type: 'page_view' }, 'INVALID_VISITOR_ID'],
    [null, 'INVALID_VISITOR_ID'],
    [{ visitorId: V }, 'INVALID_TYPE'],
    [{ visitorId: V, type: 'nope' }, 'INVALID_TYPE'],
    [{ visitorId: V, type: ['page_view'] }, 'INVALID_TYPE'],
    [{ visitorId: V, type: null }, 'INVALID_TYPE'],
  ];
  for (const [body, error] of cases) {
    const r = await post(app, '/api/track', body);
    assert.deepEqual([r.status, r.body], [400, { error }], JSON.stringify(body));
  }
  const r = await post(app, '/api/track', { visitorId: V.toUpperCase(), type: 'link_click', videoId: 5, url: 'ftp://x' });
  assert.equal(r.status, 204);
  const event = calls['analytics.recordClientEvent'][0][0] as Record<string, unknown>;
  assert.deepEqual(
    { visitorId: event.visitorId, type: event.type, videoId: event.videoId, url: event.url },
    { visitorId: V, type: 'link_click', videoId: undefined, url: undefined },
  );
});

test('GET /api/search、/api/link-check：手寫檢查的錯誤不變', async () => {
  const { app } = await build();
  const get = async (url: string) => {
    const res = await app.inject({ method: 'GET', url });
    return [res.statusCode, JSON.parse(res.body)];
  };
  assert.deepEqual(await get('/api/search'), [400, { error: 'QUERY_REQUIRED', message: '請輸入歌名或關鍵字' }]);
  assert.deepEqual(await get('/api/search?q=' + 'a'.repeat(101)), [
    400,
    { error: 'QUERY_TOO_LONG', message: '關鍵字太長（上限 100 字）' },
  ]);
  assert.deepEqual(await get('/api/search?q=abc'), [
    503,
    { error: 'YOUTUBE_API_KEY_MISSING', message: '後端尚未設定 YOUTUBE_API_KEY，請在 server/.env 填入後重新啟動' },
  ]);
  assert.deepEqual(await get('/api/link-check?u=ftp://x.com'), [400, INVALID_URL]);
});

test('以前用 dbError 的路由：錯誤對應與以前相同（未預期錯誤不帶 message）', async () => {
  const cases: Array<[unknown, number, unknown]> = [
    [new Error('DATABASE_DISABLED'), 503, { error: 'DATABASE_DISABLED', message: '資料庫未設定或無法連線' }],
    [new Error('DATABASE_UNAVAILABLE'), 503, { error: 'DATABASE_UNAVAILABLE', message: '資料庫未設定或無法連線' }],
    [new Error('VIDEO_NOT_FOUND'), 404, { error: 'VIDEO_NOT_FOUND', message: '找不到這部影片' }],
    [new Error('YOUTUBE_API_KEY_MISSING'), 503, { error: 'YOUTUBE_API_KEY_MISSING' }],
    [new YouTubeError(500, 'API_KEY_INVALID', 'bad key'), 500, { error: 'API_KEY_INVALID', message: 'bad key' }],
    [new YouTubeError(429, 'QUOTA_EXCEEDED', 'quota'), 429, { error: 'QUOTA_EXCEEDED', message: 'quota' }],
    [new Error('boom'), 500, { error: 'INTERNAL' }],
  ];
  for (const [err, status, expected] of cases) {
    const { app } = await build({ fail: { 'catalog.addFeatured': err, 'catalog.listFeatured': err, 'blocklist.list': err } });
    const add = await post(app, '/api/admin/featured', { video: 'abcdefghijk' });
    assert.deepEqual([add.status, add.body], [status, expected], String(err));
    for (const url of ['/api/admin/featured', '/api/admin/blocklist']) {
      const res = await app.inject({ method: 'GET', url });
      assert.deepEqual([res.statusCode, JSON.parse(res.body)], [status, expected], `${url} ${err}`);
    }
  }
});

test('沒有 try/catch 的路由：未預期錯誤仍帶 message', async () => {
  const { app } = await build({ fail: { 'searchCache.stats': new Error('boom') } });
  const res = await app.inject({ method: 'GET', url: '/api/admin/cache' });
  assert.deepEqual([res.statusCode, JSON.parse(res.body)], [500, { error: 'INTERNAL', message: '伺服器發生錯誤' }]);
});

test('管理 API 的手寫驗證與 schema 驗證', async () => {
  const { app, calls } = await build();
  const INVALID_KIND = { error: 'INVALID_KIND', message: 'kind 必須是 video / channel / url / host' };
  for (const body of [{}, { kind: 'nope' }, { kind: ['video'], value: 'x' }, null, [], { value: 'abcdefghijk' }]) {
    const r = await post(app, '/api/admin/blocklist', body);
    assert.deepEqual([r.status, r.body], [400, INVALID_KIND], JSON.stringify(body));
  }
  const empty = await post(app, '/api/admin/blocklist', '', true);
  assert.deepEqual([empty.status, empty.body], [400, INVALID_KIND]);
  const badValue = await post(app, '/api/admin/blocklist', { kind: 'video', value: 5 });
  assert.deepEqual([badValue.status, badValue.body], [400, { error: 'INVALID_VALUE', message: '無法解析 video 的值' }]);
  const ok = await post(app, '/api/admin/blocklist', { kind: 'video', value: 'abcdefghijk', reason: 'r' });
  assert.equal(ok.status, 201);
  assert.equal(calls['audit.write'].length, 1);

  const featured = await post(app, '/api/admin/featured', { video: 'nope' });
  assert.deepEqual([featured.status, featured.body], [
    400,
    { error: 'INVALID_VIDEO', message: 'video 需為 YouTube 網址或 11 碼影片 ID' },
  ]);
  assert.deepEqual((await post(app, '/api/admin/reports/x/resolve', {})).body, { error: 'INVALID_ID' });
  assert.deepEqual((await post(app, '/api/admin/reports/1/resolve', {})).body, {
    error: 'INVALID_ACTION',
    message: "action 必須是 'block' 或 'dismiss'",
  });
  assert.deepEqual((await post(app, '/api/admin/reports/1/resolve', { action: 'block', kind: 'x' })).body, {
    error: 'INVALID_BLOCK',
    message: 'kind / value 不正確',
  });
  const missing = await post(app, '/api/admin/reports/1/resolve', { action: 'dismiss' });
  assert.deepEqual([missing.status, missing.body], [404, { error: 'NOT_FOUND' }]);

  const tz = await app.inject({ method: 'GET', url: '/api/admin/stats?tz=Not/AZone' });
  assert.deepEqual([tz.statusCode, JSON.parse(tz.body)], [
    400,
    { error: 'INVALID_TIMEZONE', message: 'tz 必須是 IANA 時區，例如 Asia/Taipei' },
  ]);
  const stats = await app.inject({ method: 'GET', url: '/api/admin/stats' });
  assert.deepEqual([stats.statusCode, JSON.parse(stats.body)], [
    503,
    { error: 'DATABASE_UNAVAILABLE', message: '資料庫未設定或無法連線' },
  ]);
  const del = await app.inject({ method: 'DELETE', url: '/api/admin/featured/abcdefghijk' });
  assert.deepEqual([del.statusCode, JSON.parse(del.body)], [404, { error: 'NOT_FOUND' }]);
});
