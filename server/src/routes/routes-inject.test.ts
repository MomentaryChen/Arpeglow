import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyBaseLogger } from 'fastify';
import { RateLimiter } from '../limits.js';
import { YouTubeError } from '../youtube.js';
import { errorHandler } from '../errors.js';
import { ajvOptions, allowEmptyJsonBody } from '../http.js';
import type { RouteDeps } from './deps.js';
import type { Db } from '../db.js';
import { SearchCache } from '../searchCache.js';
import { CATALOG_MORE_TOKEN } from '../catalog.js';
import { registerSearchRoutes } from './search.js';
import { registerLinkCheckRoutes } from './linkCheck.js';
import { registerPublicRoutes } from './public.js';
import { registerAdminCatalogRoutes } from './adminCatalog.js';
import { registerPracticeRoutes } from './practice.js';

/**
 * 路由層級回歸測試：用 app.inject 打拆分後的路由，確認狀態碼、錯誤代碼、訊息與拆分前相同。
 * 不需要資料庫；服務用 stub 取代，管理 API 的登入由測試 hook 直接塞 req.admin。
 */

const V = '123e4567-e89b-12d3-a456-426614174000';

type Calls = Record<string, unknown[][]>;

async function build(
  opts: { reportLimit?: number; practiceLimit?: number; fail?: Partial<Record<string, unknown>>; deps?: Record<string, unknown> } = {},
) {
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
    practice: {
      deleteVisitor: stub('practice.deleteVisitor', 0),
      listPlayers: stub('practice.listPlayers', []),
      savePlayer: stub('practice.savePlayer', (_v: unknown, id: unknown, nickname: unknown) => ({ id, nickname })),
      deletePlayer: stub('practice.deletePlayer', true),
      saveSession: stub('practice.saveSession', { created: true }),
      listSessions: stub('practice.listSessions', []),
      summary: stub('practice.summary', []),
    },
    quota: { status: () => ({}) },
    limits: {
      search: new RateLimiter(1000, 60_000),
      youtubeHour: new RateLimiter(1000, 60_000),
      youtubeDay: new RateLimiter(1000, 60_000),
      linkCheck: new RateLimiter(1000, 60_000),
      linkExpand: new RateLimiter(1000, 60_000),
      report: new RateLimiter(opts.reportLimit ?? 1000, 3_600_000),
      practice: new RateLimiter(opts.practiceLimit ?? 1000, 60_000),
    },
    youtubeApiKey: undefined,
    eventsRetentionDays: 400,
    cacheTtlMinutes: 1440,
    ...opts.deps,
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
  registerPracticeRoutes(app, deps);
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
  assert.deepEqual([ok.status, ok.body], [200, { ok: true, searches: 0, events: 0, practicePlayers: 0 }]);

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

// ---------- /api/search：站內目錄（cacheSource: 'catalog'） ----------

describe('GET /api/search 站內目錄', () => {
  let server: http.Server;
  let ytRequests = 0;
  const prevBase = process.env.YOUTUBE_API_BASE;
  const ytVideo = (id: string) => ({
    id,
    snippet: { title: `Canon ${id}`, description: '', channelId: 'UC1', thumbnails: {} },
    contentDetails: { duration: 'PT3M' },
    statistics: {},
    status: {},
  });

  before(async () => {
    // 假的 YouTube：search 回 2 部、videos 回對應的資料
    server = http.createServer((req, res) => {
      ytRequests++;
      const url = new URL(req.url ?? '/', 'http://x');
      const body = url.pathname.endsWith('/search')
        ? { nextPageToken: 'YTNEXT', items: [{ id: { videoId: 'ytvideo0001' } }, { id: { videoId: 'ytvideo0002' } }] }
        : { items: (url.searchParams.get('id') ?? '').split(',').map(ytVideo) };
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(body));
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    process.env.YOUTUBE_API_BASE = `http://127.0.0.1:${(server.address() as AddressInfo).port}/youtube/v3`;
  });
  after(async () => {
    if (prevBase === undefined) delete process.env.YOUTUBE_API_BASE;
    else process.env.YOUTUBE_API_BASE = prevBase;
    await new Promise((r) => server.close(r));
  });

  const catalogVideo = (id: string) => ({ id, title: `卡農 ${id}`, channelId: 'UC1', links: [], hasMidiLink: true });

  async function searchApp(catalogResult: unknown) {
    ytRequests = 0;
    const searches: Record<string, unknown>[] = [];
    const saved: unknown[][] = [];
    const catalogQueries: string[] = [];
    let spent = 0;
    const noDb = { enabled: false, read: async () => null, write() {} } as unknown as Db;
    const silent = { info() {}, warn() {}, error() {} } as unknown as FastifyBaseLogger;
    const { app } = await build({
      deps: {
        youtubeApiKey: 'KEY',
        searchCache: new SearchCache(noDb, silent, { memoryTtlMinutes: 5, dbTtlMinutes: 60 }),
        analytics: { recordSearch: (e: Record<string, unknown>) => searches.push(e) },
        catalog: {
          // 模擬 Catalog.search：先套用路由傳入的封鎖清單
          search: async (q: string, filter: (x: any[]) => any[]) => {
            catalogQueries.push(q);
            const r = typeof catalogResult === 'function' ? catalogResult() : catalogResult;
            return r && { ...(r as object), items: filter((r as { items: any[] }).items) };
          },
          saveVideos: (items: unknown[]) => saved.push(items),
        },
        blocklist: {
          ensureLoaded: async () => true,
          apply: (xs: { id: string }[]) => xs.filter((v) => v.id !== 'blockedvid1'),
        },
        quota: { assertAvailable() {}, spend: () => (spent++, '2026-12-07'), refund() {}, markExhausted() {} },
      },
    });
    const get = async (url: string) => {
      const res = await app.inject({ method: 'GET', url });
      return JSON.parse(res.body);
    };
    return { get, searches, saved, catalogQueries, spent: () => spent };
  }

  test('目錄足夠：cacheSource = catalog，不打 YouTube、不扣額度、不寫 videos，封鎖清單照樣套用', async () => {
    const t = await searchApp({
      query: '卡農 midi',
      items: [catalogVideo('catalogvid1'), catalogVideo('blockedvid1')],
      nextPageToken: CATALOG_MORE_TOKEN,
    });
    const body = await t.get('/api/search?q=' + encodeURIComponent('卡農'));
    assert.equal(body.cacheSource, 'catalog');
    assert.equal(body.cached, true);
    assert.equal(body.nextPageToken, CATALOG_MORE_TOKEN);
    assert.deepEqual(body.items.map((v: { id: string }) => v.id), ['catalogvid1']);
    assert.equal(ytRequests, 0);
    assert.equal(t.spent(), 0);
    assert.equal(t.saved.length, 0, '目錄資料不寫回 videos（不能重設 30 天期限）');
    assert.equal(t.searches.length, 1);
    assert.equal(t.searches[0].cached, true, 'cached = true：不算進 YouTube 配額（QUOTA_COUNTED_SQL）');
    assert.equal(t.searches[0].page, 1);
  });

  test('目錄不夠（null）：照常打 YouTube，cacheSource = null，寫入 videos', async () => {
    const t = await searchApp(null);
    const body = await t.get('/api/search?q=canon');
    assert.equal(body.cacheSource, null);
    assert.equal(body.nextPageToken, 'YTNEXT');
    assert.equal(ytRequests, 2);
    assert.equal(t.spent(), 1);
    assert.equal(t.saved.length, 1);
    assert.equal(t.searches[0].cached, false);
  });

  test('目錄查詢失敗：退回 YouTube，搜尋不失敗', async () => {
    const t = await searchApp(() => {
      throw new Error('DATABASE_DOWN');
    });
    const body = await t.get('/api/search?q=canon');
    assert.equal(body.cacheSource, null);
    assert.equal(body.items.length, 2);
  });

  test('站內結果的「載入更多」：改問 YouTube 第一頁，不再查目錄', async () => {
    const t = await searchApp({ query: 'canon midi', items: [catalogVideo('catalogvid1')], nextPageToken: CATALOG_MORE_TOKEN });
    const body = await t.get(`/api/search?q=canon&pageToken=${encodeURIComponent(CATALOG_MORE_TOKEN)}&page=2`);
    assert.equal(body.cacheSource, null);
    assert.equal(body.nextPageToken, 'YTNEXT');
    assert.deepEqual(t.catalogQueries, []);
    assert.equal(ytRequests, 2);
    assert.equal(t.searches[0].page, 2);
    // 再搜一次同一首歌：第一頁已在快取，不查目錄
    const again = await t.get('/api/search?q=canon');
    assert.equal(again.cacheSource, 'memory');
    assert.deepEqual(t.catalogQueries, []);
  });
});

describe('跟彈練習分數 API', () => {
  const P = '223e4567-e89b-12d3-a456-426614174001';
  const S = '323e4567-e89b-12d3-a456-426614174002';
  const KEY = '0123456789abcdef0123456789abcdef';
  const session = {
    id: S,
    playerId: P,
    songKey: KEY,
    songTitle: 'Canon',
    hand: 'both',
    startStep: 0,
    steps: 10,
    totalSteps: 10,
    cleanSteps: 8,
    correct: 14,
    wrong: 2,
    elapsedMs: 30_000,
  };
  type App = Awaited<ReturnType<typeof build>>['app'];
  const send = async (app: App, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown, visitor: string | null = V) => {
    const headers: Record<string, string> = body === undefined ? {} : { ...json };
    if (visitor) headers['x-visitor-id'] = visitor;
    const res = await app.inject({ method, url, headers, payload: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : undefined };
  };

  test('沒帶或帶錯 X-Visitor-Id 一律 400', async () => {
    const { app, calls } = await build();
    for (const v of [null, 'x', '123']) {
      assert.deepEqual((await send(app, 'GET', '/api/practice/summary', undefined, v)).body, { error: 'INVALID_VISITOR_ID' });
      assert.equal((await send(app, 'POST', '/api/practice/sessions', session, v)).status, 400);
    }
    assert.equal(calls['practice.saveSession'], undefined);
  });

  test('存分數：訪客 ID 與 UUID 轉小寫；重送回 200', async () => {
    const { app, calls } = await build();
    const r = await send(app, 'POST', '/api/practice/sessions', { ...session, id: S.toUpperCase() }, V.toUpperCase());
    assert.deepEqual([r.status, r.body], [201, { ok: true, created: true }]);
    assert.equal(calls['practice.saveSession'][0][0], V);
    assert.equal((calls['practice.saveSession'][0][1] as { id: string }).id, S);

    const { app: dup } = await build({ deps: { practice: { saveSession: async () => ({ created: false }) } } });
    assert.equal((await send(dup, 'POST', '/api/practice/sessions', session)).status, 200);
  });

  test('錯音：沒帶當空陣列，不合法的音高丟掉，400 個整數可以存', async () => {
    const full = Array.from({ length: 400 }, (_, i) => i % 128);
    const { app, calls } = await build();
    const mixed = await send(app, 'POST', '/api/practice/sessions', { ...session, misses: [60, 1.5, -1, 128, 'x', null, 61, 0, 127] });
    assert.deepEqual([mixed.status, mixed.body], [201, { ok: true, created: true }]);
    assert.deepEqual((calls['practice.saveSession'][0][1] as { misses: number[] }).misses, [60, 61, 0, 127]);

    const capped = await send(app, 'POST', '/api/practice/sessions', { ...session, misses: full });
    assert.equal(capped.status, 201);
    assert.deepEqual((calls['practice.saveSession'][1][1] as { misses: number[] }).misses, full);

    const { app: plain, calls: plainCalls } = await build();
    assert.equal((await send(plain, 'POST', '/api/practice/sessions', session)).status, 201);
    assert.deepEqual((plainCalls['practice.saveSession'][0][1] as { misses: number[] }).misses, []);
  });

  test('錯音：不是陣列或超過 400 個回 400', async () => {
    const { app, calls } = await build();
    const bad = ['nope', 60, { 0: 60 }, null, Array.from({ length: 401 }, () => 60)];
    for (const misses of bad) {
      const r = await send(app, 'POST', '/api/practice/sessions', { ...session, misses });
      assert.deepEqual([r.status, r.body.error], [400, 'INVALID_PRACTICE'], JSON.stringify(misses));
    }
    assert.equal(calls['practice.saveSession'], undefined);
  });

  test('存分數：欄位格式與數字關係不對回 400', async () => {
    const { app, calls } = await build();
    const bad: unknown[] = [
      { ...session, steps: 0 },
      { ...session, hand: 'feet' },
      { ...session, songKey: 'XYZ' },
      { ...session, correct: 1.5 },
      { ...session, correct: '14' },
      { ...session, elapsedMs: -1 },
      { ...session, startStep: 5 }, // 5 + 10 > 10
      { ...session, cleanSteps: 11 },
      { ...session, correct: 9 },
      { ...session, id: undefined },
    ];
    for (const b of bad) {
      const r = await send(app, 'POST', '/api/practice/sessions', b);
      assert.deepEqual([r.status, r.body.error], [400, 'INVALID_PRACTICE'], JSON.stringify(b));
    }
    assert.equal(calls['practice.saveSession'], undefined);
  });

  test('別人的練習人回 404', async () => {
    const { app } = await build({
      deps: { practice: { saveSession: async () => null, listSessions: async () => null, deletePlayer: async () => false, savePlayer: async () => null } },
    });
    assert.equal((await send(app, 'POST', '/api/practice/sessions', session)).status, 404);
    assert.equal((await send(app, 'GET', `/api/practice/sessions?playerId=${P}&songKey=${KEY}`)).status, 404);
    assert.equal((await send(app, 'DELETE', `/api/practice/players/${P}`)).status, 404);
    assert.equal((await send(app, 'PUT', `/api/practice/players/${P}`, { nickname: 'x' })).status, 404);
  });

  test('暱稱：去空白、空字串變成沒有暱稱', async () => {
    const { app, calls } = await build();
    const r = await send(app, 'PUT', `/api/practice/players/${P}`, { nickname: '  小明\u0007  ' });
    assert.deepEqual(r.body, { id: P, nickname: '小明' });
    await send(app, 'PUT', `/api/practice/players/${P}`, { nickname: '   ' });
    assert.equal(calls['practice.savePlayer'][1][2], null);
    assert.equal((await send(app, 'PUT', `/api/practice/players/${P}`, { nickname: 5 })).status, 400);
  });

  test('讀紀錄、總覽', async () => {
    const { app, calls } = await build();
    assert.deepEqual((await send(app, 'GET', `/api/practice/sessions?playerId=${P}&songKey=${KEY}`)).body, { sessions: [] });
    assert.deepEqual(calls['practice.listSessions'][0], [V, P, KEY]);
    assert.equal((await send(app, 'GET', `/api/practice/sessions?playerId=${P}`)).status, 400);
    assert.deepEqual((await send(app, 'GET', '/api/practice/summary')).body, { players: [], songs: [] });
  });

  test('限流', async () => {
    const { app } = await build({ practiceLimit: 1 });
    assert.equal((await send(app, 'GET', '/api/practice/summary')).status, 200);
    assert.equal((await send(app, 'GET', '/api/practice/summary')).body.error, 'RATE_LIMITED');
  });
});
