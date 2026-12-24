import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { SearchCache } from './searchCache.js';
import { QuotaGuard, RateLimiter } from './limits.js';
import { Blocklist, Reports } from './moderation.js';
import { Db } from './db.js';
import { Catalog } from './catalog.js';
import { Audit } from './audit.js';
import { Settings } from './settings.js';
import { applySearchTemplates } from './searchTemplates.js';
import { registerAdmin } from './admin.js';
import { errorHandler } from './errors.js';
import { productionCsp } from './csp.js';
import { ajvOptions, allowEmptyJsonBody } from './http.js';
import { Analytics } from './analytics.js';
import type { RouteDeps } from './routes/deps.js';
import { registerSearchRoutes } from './routes/search.js';
import { registerLinkCheckRoutes } from './routes/linkCheck.js';
import { registerPublicRoutes } from './routes/public.js';
import { registerPracticeRoutes } from './routes/practice.js';
import { PracticeStore } from './practice.js';
import { registerAdminCatalogRoutes } from './routes/adminCatalog.js';
import { createAccountService, loadAccountConfig, registerAccountDeleteRoute, registerAccountRoutes, registerNoticeRoutes } from './account/index.js';
import { registerAdminAccountRoutes } from './routes/adminAccounts.js';
import { registerSyncRoutes } from './routes/sync.js';
import { apiRateLimitHook, startSyncCleanup } from './sync/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.resolve(here, '../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '0.0.0.0';
const ADMIN_TOKEN = process.env.ADMIN_TOKEN ?? '';
const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY || undefined;

const envInt = (name: string, def: number) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && process.env[name] !== '' && process.env[name] !== undefined ? n : def;
};
/** 管理後台 cookie 的 Secure 屬性（預設開啟；瀏覽器允許 http://localhost 使用 Secure cookie） */
const COOKIE_SECURE = !/^(0|false|no)$/i.test((process.env.COOKIE_SECURE ?? '').trim());
/** 額外允許的管理 API Origin（開發時 Vite proxy 會改 Host），逗號分隔 */
const ADMIN_ALLOWED_ORIGINS = (process.env.ADMIN_ALLOWED_ORIGINS ?? '').split(',').filter((s) => s.trim());
const AUDIT_RETENTION_DAYS = Math.max(1, envInt('AUDIT_RETENTION_DAYS', 730));

/**
 * TRUST_PROXY：網站前面有反向代理（Nginx、Caddy、Cloudflare…）時必須設定，否則所有人看起來都是同一個 IP，
 * 會被一起限流。值可以是 true（信任所有）、數字（信任幾層代理）、或 IP/CIDR 清單（逗號分隔）。預設不信任。
 */
function trustProxySetting(): boolean | string {
  const v = (process.env.TRUST_PROXY ?? '').trim();
  if (!v || v === 'false') return false;
  if (v === 'true') return true;
  // Fastify 執行期接受數字（代理層數），型別定義沒寫，所以轉型
  if (/^\d+$/.test(v)) return Number(v) as unknown as string;
  return v;
}

const TRUST_PROXY = trustProxySetting();
const app = Fastify({
  trustProxy: TRUST_PROXY,
  ajv: ajvOptions,
  logger: {
    level: 'info',
    // 隱私：日誌不記錄 IP 與 query string（搜尋關鍵字只存在 events 表，依隱私權政策處理）
    serializers: {
      req: (req) => ({ method: req.method, url: (req.url ?? '').split('?')[0] }),
    },
  },
});

allowEmptyJsonBody(app);

const db = new Db(app.log, process.env.DATABASE_URL || undefined);
/** 線上設定：DB > env > 預設。「重啟後生效」的設定只在這裡讀一次，所以要在建立限流器、快取之前載入 */
const settings = new Settings(db);
await settings.load();
const audit = new Audit(db, AUDIT_RETENTION_DAYS);

// ---------- 防刷 ----------
const limits = {
  /** 每個 IP 每分鐘的 /api 請求數（全部端點合計） */
  api: new RateLimiter(envInt('RATE_LIMIT_API_PER_MIN', 120), 60_000),
  /** 每個 IP 每分鐘的搜尋次數（含快取命中） */
  search: new RateLimiter(settings.getInt('rateLimitSearchPerMin'), 60_000),
  /** 每個 IP 每小時 / 每天「真的打到 YouTube」的次數（快取命中不算） */
  youtubeHour: new RateLimiter(settings.getInt('rateLimitYoutubePerHour'), 3_600_000),
  youtubeDay: new RateLimiter(settings.getInt('rateLimitYoutubePerDay'), 86_400_000),
  /** 每個 IP 每分鐘的連結安全檢查次數（點連結時才會呼叫） */
  linkCheck: new RateLimiter(envInt('RATE_LIMIT_LINK_CHECK_PER_MIN', 30), 60_000),
  /** 每個 IP 每分鐘「真的連線去展開短網址」的次數（快取命中不算） */
  linkExpand: new RateLimiter(envInt('RATE_LIMIT_LINK_EXPAND_PER_MIN', 15), 60_000),
  /** 每個 IP 每小時的檢舉次數 */
  report: new RateLimiter(envInt('RATE_LIMIT_REPORT_PER_HOUR', 5), 3_600_000),
  /** 每個 IP 每分鐘的跟彈練習分數 API 次數（存分數、讀紀錄） */
  practice: new RateLimiter(envInt('RATE_LIMIT_PRACTICE_PER_MIN', 60), 60_000),
  /** 每個 IP 每 15 分鐘開始登入 / provider 導回的次數（選用登入） */
  // 登入：每個 IP 每 15 分鐘的開始 / 導回次數（測試環境所有請求都來自同一個 IP，可調高）
  authStart: new RateLimiter(envInt('RATE_LIMIT_AUTH_PER_15MIN', 20), 15 * 60_000),
  authCallback: new RateLimiter(envInt('RATE_LIMIT_AUTH_PER_15MIN', 20), 15 * 60_000),
  /** 每個帳號每 10 分鐘的同步寫入、blob 上傳 / 下載、讀取（拉變更、匯出）次數（docs/account-sync-design.md §5.9） */
  syncWrite: new RateLimiter(1200, 10 * 60_000),
  syncBlob: new RateLimiter(300, 10 * 60_000),
  syncRead: new RateLimiter(600, 10 * 60_000),
};
/** 全站每日（太平洋時間）YouTube 搜尋上限。預設配額 10,000 units / 每次約 101 units ≈ 99 次，留緩衝 */
const quota = new QuotaGuard(settings.getInt('dailyYoutubeSearchBudget'));
settings.onChange((key, value) => {
  if (key === 'dailyYoutubeSearchBudget') quota.setBudget(Number(value));
  // 搜尋查詢範本（後台可以改）：改了立刻套用；範本版本會進快取 key，不會沿用舊查詢的結果
  if (key === 'searchTemplates') applySearchTemplates(value);
});
// settings.load() 在上面已經跑過（那時還沒註冊 onChange），這裡補套用一次
applySearchTemplates(settings.get('searchTemplates'));

// 錯誤一律在這裡轉成 { error, message? }：LimitError、AppError、資料庫 / YouTube 的既有錯誤、Fastify 的 4xx
app.setErrorHandler(errorHandler);
const EVENTS_RETENTION_DAYS = settings.getInt('eventsRetentionDays');
const CACHE_TTL_MINUTES = settings.getInt('cacheTtlMinutes');
const analytics = new Analytics(db, EVENTS_RETENTION_DAYS);
const catalog = new Catalog(db, app.log, YOUTUBE_API_KEY);
const blocklist = new Blocklist(db, app.log);
const reports = new Reports(db, blocklist, app.log);
const practice = new PracticeStore(db);
/** 選用登入：PUBLIC_ORIGIN + 至少一個 provider 才開啟。AUTH_STUB=1 在正式環境會在這裡丟錯，程式拒絕啟動 */
const account = createAccountService({ db, config: loadAccountConfig(process.env), cookieSecure: COOKIE_SECURE, log: app.log });
if (account.providers.length) app.log.info({ providers: account.providers }, '[account] 選用登入已啟用');
// 全站每個 IP 的 /api 限流；帶著有效 session 的 /api/sync/* 改用每個帳號的限流（sync/index.ts）。
// 要在 registerAccountRoutes（CSRF hook）之前註冊，順序與以前相同
app.addHook('onRequest', apiRateLimitHook(limits.api, account));
const searchCache = new SearchCache(db, app.log, {
  memoryTtlMinutes: Number(process.env.MEMORY_CACHE_TTL_MINUTES ?? 5),
  dbTtlMinutes: CACHE_TTL_MINUTES,
});

/** 路由共用的服務，明確傳給各個路由檔 */
const routeDeps: RouteDeps = {
  db,
  settings,
  audit,
  analytics,
  catalog,
  blocklist,
  reports,
  searchCache,
  practice,
  account,
  quota,
  limits,
  youtubeApiKey: YOUTUBE_API_KEY,
  eventsRetentionDays: EVENTS_RETENTION_DAYS,
  cacheTtlMinutes: CACHE_TTL_MINUTES,
};

// ---------- 公開 API ----------
registerSearchRoutes(app, routeDeps);
registerLinkCheckRoutes(app, routeDeps);
registerPublicRoutes(app, routeDeps);
registerPracticeRoutes(app, routeDeps);
registerAccountRoutes(app, routeDeps);
registerAccountDeleteRoute(app, routeDeps);
registerNoticeRoutes(app, routeDeps);
// CSRF hook 在 registerAccountRoutes 註冊，同步路由要在它之後
registerSyncRoutes(app, routeDeps);

// ---------- 管理 API：只接受 session（帳密 + TOTP）；修改類另外檢查 Origin / Content-Type。ADMIN_TOKEN 只當初始化金鑰 ----------
registerAdmin(app, {
  db,
  audit,
  settings,
  adminToken: ADMIN_TOKEN,
  trustProxy: Boolean(TRUST_PROXY),
  cookieSecure: COOKIE_SECURE,
  allowedOrigins: ADMIN_ALLOWED_ORIGINS,
  secrets: { youtubeApiKey: Boolean(YOUTUBE_API_KEY), adminToken: Boolean(ADMIN_TOKEN), database: db.enabled },
});
registerAdminCatalogRoutes(app, routeDeps);
// 下架通知、停用帳號（docs/account-sync-design.md §10.1）：驗證與 CSRF 用上面 registerAdmin 的 hook
registerAdminAccountRoutes(app, routeDeps);

// 正式環境：由後端直接提供前端 build 後的靜態檔
const webDist = path.resolve(here, '../../web/dist');
if (existsSync(webDist)) {
  /** 依檔案位置決定快取策略（Cache-Control 由這裡全權負責，所以關掉 send 預設的那一個） */
  const cacheControlOf = (rel: string): string => {
    const top = rel.split(path.sep)[0];
    // Vite 產生的檔名帶內容 hash，內容變了檔名就會變：可以永久快取
    if (top === 'assets') return 'public, max-age=31536000, immutable';
    // 模型與鋼琴音色檔名固定、很少更新：快取 7 天，過期後用 ETag 重新驗證
    if (top === 'models' || top === 'samples') return 'public, max-age=604800';
    // index.html、sw.js、manifest 等：每次都要重新驗證，部署後才拿得到新的 hash 檔名
    return 'no-cache';
  };
  const csp = productionCsp(readFileSync(path.join(webDist, 'index.html'), 'utf8'));
  await app.register(fastifyStatic, {
    root: webDist,
    // build 時已產生 .br / .gz（web/scripts/compress.mjs），依 Accept-Encoding 直接送壓縮檔
    preCompressed: true,
    cacheControl: false,
    setHeaders: (res, filePath) => {
      // preCompressed 時 filePath 可能是 xxx.js.br，要用原始檔名判斷
      const rel = path.relative(webDist, filePath.replace(/\.(br|gz)$/, ''));
      res.setHeader('Cache-Control', cacheControlOf(rel));
      res.setHeader('Vary', 'Accept-Encoding');
      // 不只 index.html：web worker 用的是它自己那個 .js 回應的 CSP
      res.setHeader('Content-Security-Policy', csp);
    },
  });
  app.setNotFoundHandler((req, reply) =>
    req.url.startsWith('/api/') ? reply.code(404).send({ error: 'NOT_FOUND' }) : reply.sendFile('index.html'),
  );
}

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.once(sig, async () => {
    await app.close();
    await db.close();
    process.exit(0);
  });
}

void db.init().then(async (ok) => {
  if (ok && !settings.loaded && (await settings.load())) app.log.info('[settings] 已從資料庫讀回設定');
  if (ok && (await quota.seed(db))) app.log.info({ quota: quota.status() }, '[quota] 已從資料庫讀回今日用量');
});
catalog.startMaintenance();
blocklist.startSync();
analytics.startRetention();
practice.startRetention();
account.startCleanup();
startSyncCleanup(db, app.log);
searchCache.startCleanup();
app.listen({ port: PORT, host: HOST }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
