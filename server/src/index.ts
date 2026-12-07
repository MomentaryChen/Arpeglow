import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import fastifyStatic from '@fastify/static';
import { SearchCache } from './searchCache.js';
import { countsAgainstQuota, LimitError, QuotaGuard, RateLimiter } from './limits.js';
import { TtlCache } from './cache.js';
import {
  createExpander,
  expandWarning,
  hostInfo,
  hostOf,
  isShortener,
  staticWarnings,
  type ExpandResult,
  type LinkWarning,
} from './linkSafety.js';
import {
  BLOCK_KINDS,
  Blocklist,
  normalizeBlockValue,
  normalizeUrl,
  REPORT_REASONS,
  Reports,
  type BlockKind,
  type ReportReason,
} from './moderation.js';
import { Db } from './db.js';
import { Catalog } from './catalog.js';
import { Audit } from './audit.js';
import { Settings } from './settings.js';
import { actorOf, auditIpOf, registerAdmin } from './admin.js';
import { parseVideoId, searchMidiVideos, YouTubeError, type SearchResponse } from './youtube.js';
import {
  Analytics,
  CLIENT_EVENT_TYPES,
  isVisitorId,
  normalizeTimeZone,
  type ClientEventType,
} from './analytics.js';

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
  logger: {
    level: 'info',
    // 隱私：日誌不記錄 IP 與 query string（搜尋關鍵字只存在 events 表，依隱私權政策處理）
    serializers: {
      req: (req) => ({ method: req.method, url: (req.url ?? '').split('?')[0] }),
    },
  },
});

// 修改類請求一律帶 Content-Type: application/json；沒有 body 的（登出、停用…）也要能通過
const defaultJsonParser = app.getDefaultJsonParser('error', 'error');
app.removeContentTypeParser('application/json');
app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
  if (body === '') return done(null, undefined);
  defaultJsonParser(req, body as string, done);
});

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
};
/** 全站每日（太平洋時間）YouTube 搜尋上限。預設配額 10,000 units / 每次約 101 units ≈ 99 次，留緩衝 */
const quota = new QuotaGuard(settings.getInt('dailyYoutubeSearchBudget'));
settings.onChange((key, value) => {
  if (key === 'dailyYoutubeSearchBudget') quota.setBudget(Number(value));
});

app.addHook('onRequest', async (req, reply) => {
  if (!req.url.startsWith('/api/') || req.url.startsWith('/api/health')) return;
  limits.api.hit(req.ip, 'RATE_LIMITED', '請求太頻繁，請稍後再試');
});

app.setErrorHandler((err: Error & { statusCode?: number; code?: string }, req, reply) => {
  if (err instanceof LimitError) {
    reply.header('Retry-After', String(err.retryAfterSec));
    return reply.code(err.status).send({ error: err.code, message: err.message, retryAfterSec: err.retryAfterSec });
  }
  if (err.message === 'DATABASE_DISABLED' || err.message === 'DATABASE_UNAVAILABLE') {
    return reply.code(503).send({ error: err.message, message: '資料庫未設定或無法連線' });
  }
  const status = err.statusCode;
  if (status && status < 500) return reply.code(status).send({ error: err.code ?? 'BAD_REQUEST', message: err.message });
  req.log.error(err);
  return reply.code(500).send({ error: 'INTERNAL', message: '伺服器發生錯誤' });
});
const EVENTS_RETENTION_DAYS = settings.getInt('eventsRetentionDays');
const CACHE_TTL_MINUTES = settings.getInt('cacheTtlMinutes');
const analytics = new Analytics(db, EVENTS_RETENTION_DAYS);
const catalog = new Catalog(db, app.log, YOUTUBE_API_KEY);
const blocklist = new Blocklist(db, app.log);
const reports = new Reports(db, blocklist, app.log);
const searchCache = new SearchCache(db, app.log, {
  memoryTtlMinutes: Number(process.env.MEMORY_CACHE_TTL_MINUTES ?? 5),
  dbTtlMinutes: CACHE_TTL_MINUTES,
});

function visitorOf(req: FastifyRequest): string | undefined {
  const v = req.headers['x-visitor-id'];
  return isVisitorId(v) ? v.toLowerCase() : undefined;
}

app.get('/api/health', async () => ({
  ok: true,
  apiKeyConfigured: Boolean(YOUTUBE_API_KEY),
  databaseEnabled: db.enabled,
}));

app.get<{ Querystring: { q?: string; pageToken?: string; page?: string } }>('/api/search', async (req, reply) => {
  const started = Date.now();
  const q = (req.query.q ?? '').trim();
  const pageToken = req.query.pageToken?.trim() || undefined;
  const page = Math.max(1, Math.min(50, Number(req.query.page) || (pageToken ? 2 : 1)));

  if (!q) return reply.code(400).send({ error: 'QUERY_REQUIRED', message: '請輸入歌名或關鍵字' });
  if (q.length > 100) return reply.code(400).send({ error: 'QUERY_TOO_LONG', message: '關鍵字太長（上限 100 字）' });

  // 每次搜尋（含快取命中、錯誤）都記錄下來
  const log = (r: { resultCount?: number; midiCount?: number; cached?: boolean; errorCode?: string }) =>
    analytics.recordSearch({
      visitorId: visitorOf(req),
      userAgent: req.headers['user-agent'],
      query: q,
      page,
      durationMs: Date.now() - started,
      ...r,
    });
  const summary = (items: SearchResponse['items']) => ({
    resultCount: items.length,
    midiCount: items.filter((v) => v.hasMidiLink).length,
  });

  if (!YOUTUBE_API_KEY) {
    log({ errorCode: 'YOUTUBE_API_KEY_MISSING' });
    return reply.code(503).send({
      error: 'YOUTUBE_API_KEY_MISSING',
      message: '後端尚未設定 YOUTUBE_API_KEY，請在 server/.env 填入後重新啟動',
    });
  }

  // 這個請求自己扣了額度（真的要打 YouTube）時記下扣在哪一天；失敗時依 countsAgainstQuota 決定要不要退
  let spentDay: string | null = null;
  try {
    limits.search.hit(req.ip, 'RATE_LIMITED', '搜尋太頻繁，請稍等一下再試');
    // 封鎖清單從沒載入成功時，不能回傳任何結果（快取裡可能有已下架的內容）
    if (!(await blocklist.ensureLoaded())) {
      throw new LimitError('MODERATION_UNAVAILABLE', '服務暫時無法搜尋，請稍後再試', 30, 503);
    }
    const ip = req.ip;
    const { value, source } = await searchCache.get(
      q,
      pageToken,
      () => searchMidiVideos(q, YOUTUBE_API_KEY, pageToken),
      // 只有真的要打 YouTube 時才檢查並扣額度
      () => {
        quota.assertAvailable();
        const msg = '你搜尋新歌的次數太多了，請稍後再試；已經有人搜過的歌曲不受限制';
        const wait = Math.max(limits.youtubeHour.check(ip), limits.youtubeDay.check(ip));
        if (wait > 0) throw new LimitError('RATE_LIMITED_NEW_SEARCH', msg, wait);
        limits.youtubeHour.consume(ip);
        limits.youtubeDay.consume(ip);
        spentDay = quota.spend();
      },
      // 背景更新過期快取：只扣全站配額，不算這位使用者的新搜尋次數；配額不足就繼續用舊資料。
      // 背景更新也寫一筆 events（cached = false、不帶 visitor），重啟時 QuotaGuard.seed() 的計數才會一致
      (() => {
        let refreshStarted = 0;
        let refreshSpentDay: string | null = null;
        const logRefresh = (r: { resultCount?: number; midiCount?: number; errorCode?: string }) =>
          analytics.recordSearch({ query: q, page, cached: false, durationMs: Date.now() - refreshStarted, ...r });
        return {
          beforeRefresh: () => {
            quota.assertAvailable();
            refreshSpentDay = quota.spend();
            refreshStarted = Date.now();
          },
          onRefresh: (fresh: Pick<SearchResponse, 'items'>) => {
            logRefresh(summary(fresh.items));
            catalog.saveVideos(fresh.items);
          },
          onRefreshError: (err: unknown) => {
            const code = err instanceof YouTubeError ? err.code : 'INTERNAL';
            if (code === 'QUOTA_EXCEEDED') quota.markExhausted();
            // 與前景搜尋同一規則：沒有打到 YouTube 的失敗（UNREACHABLE / INTERNAL）退回額度
            if (refreshSpentDay && !countsAgainstQuota(code)) quota.refund(refreshSpentDay);
            logRefresh({ errorCode: code });
          },
        };
      })(),
    );
    // stale（過期舊資料）也算快取命中：這個請求沒有花配額
    log({ ...summary(value.items), cached: source !== null });
    // 只有真的向 YouTube 查詢時才更新 videos 表（快取命中的資料已經寫過）
    if (source === null) catalog.saveVideos(value.items);
    // 封鎖清單在回應時套用，快取裡的舊結果也會立即生效
    return { ...value, items: blocklist.apply(value.items), cached: source !== null, cacheSource: source };
  } catch (err) {
    if (err instanceof LimitError) {
      log({ errorCode: err.code });
      throw err;
    }
    if (err instanceof YouTubeError) {
      if (err.code === 'QUOTA_EXCEEDED') quota.markExhausted();
      if (spentDay && !countsAgainstQuota(err.code)) quota.refund(spentDay);
      // cached: false 只標在自己打了 YouTube 的紀錄，重啟時 seed() 才不會把搭便車的請求重複計算
      log({ errorCode: err.code, cached: spentDay ? false : undefined });
      return reply.code(err.status).send({ error: err.code, message: err.message });
    }
    req.log.error(err);
    if (spentDay) quota.refund(spentDay); // INTERNAL 不算用量（見 countsAgainstQuota）
    log({ errorCode: 'INTERNAL' });
    return reply.code(500).send({ error: 'INTERNAL', message: '伺服器發生錯誤' });
  }
});

// 公開 Dashboard：精選、近期熱門、最近有人看的、大家搜過的 MIDI 影片
app.get('/api/dashboard', async (_req, reply) => {
  reply.header('Cache-Control', 'public, max-age=60');
  if (!(await blocklist.ensureLoaded())) {
    reply.header('Cache-Control', 'no-store');
    return { generatedAt: new Date().toISOString(), featured: [], trending: [], recent: [], searchedMidi: [] };
  }
  const d = await catalog.dashboard();
  return {
    ...d,
    featured: blocklist.apply(d.featured),
    trending: blocklist.apply(d.trending),
    recent: blocklist.apply(d.recent),
    searchedMidi: blocklist.apply(d.searchedMidi),
  };
});

/**
 * 網站設定：法律頁面需要的營運者資訊（未設定時前端顯示「未設定」，不會自己編造）。
 * 每次讀目前生效的設定（記憶體，管理介面修改時更新）；保存天數、快取時間是啟動時的值。
 */
app.get('/api/config', async () => ({
  siteName: settings.get('siteName'),
  operatorName: settings.get('operatorName'),
  contactEmail: settings.get('contactEmail'),
  /** 關於頁的 GitHub 連結；只接受 https 網址，避免設定錯誤變成可疑連結 */
  contactGithub: /^https:\/\/\S+$/.test(process.env.CONTACT_GITHUB ?? '') ? process.env.CONTACT_GITHUB! : null,
  governingLaw: settings.get('governingLaw'),
  legalEffectiveDate: settings.get('legalEffectiveDate'),
  /** 條款或隱私權政策有重大修改時遞增，使用者需重新同意 */
  consentVersion: String(settings.get('consentVersion')),
  eventsRetentionDays: EVENTS_RETENTION_DAYS,
  searchCacheHours: Math.round(CACHE_TTL_MINUTES / 60),
  takedownResponseDays: settings.getInt('takedownResponseDays'),
}));

// ---------- 連結安全檢查：使用者點連結時呼叫，回傳真正的目的地與警告 ----------
const expandShortUrl = createExpander();
/** 展開結果只快取 10 分鐘：短網址的目的地可能被擁有者改掉 */
const expandCache = new TtlCache<ExpandResult>(10 * 60_000, 2000);
const expandInFlight = new Map<string, Promise<ExpandResult>>();

app.get<{ Querystring: { u?: string } }>('/api/link-check', async (req, reply) => {
  limits.linkCheck.hit(req.ip, 'RATE_LIMITED', '檢查太頻繁，請稍後再試');
  const url = typeof req.query.u === 'string' ? req.query.u.trim() : '';
  if (!url || url.length > 2000 || !/^https?:\/\//i.test(url) || !hostOf(url)) {
    return reply.code(400).send({ error: 'INVALID_URL', message: '連結格式不正確' });
  }
  reply.header('Cache-Control', 'no-store');

  let expanded: ExpandResult = { finalUrl: url, hops: [url] };
  if (isShortener(url)) {
    const cached = expandCache.get(url);
    if (cached) expanded = cached;
    else {
      let pending = expandInFlight.get(url);
      if (!pending) {
        limits.linkExpand.hit(req.ip, 'RATE_LIMITED', '檢查太頻繁，請稍後再試');
        pending = expandShortUrl(url).finally(() => expandInFlight.delete(url));
        expandInFlight.set(url, pending);
      }
      expanded = await pending;
      // 連線類的暫時錯誤不快取，下次再試
      if (!expanded.error || ['not-found', 'no-redirect', 'blocked-address', 'invalid-redirect'].includes(expanded.error)) {
        expandCache.set(url, expanded);
      }
    }
  }

  const { finalUrl } = expanded;
  const warnings: LinkWarning[] = [];
  const add = (list: LinkWarning[]) => {
    for (const w of list) if (!warnings.some((x) => x.code === w.code)) warnings.push(w);
  };
  // 使用者最後會前往 finalUrl，所以靜態規則看最終網址（未展開時就是原始網址）
  add(staticWarnings(finalUrl));
  if (expanded.error) add([expandWarning(expanded.error)]);
  add(hostInfo(finalUrl));

  const blocked = expanded.hops.some((h) => blocklist.isUrlBlocked(h));
  const verdict = blocked
    ? 'blocked'
    : warnings.some((w) => w.level === 'danger')
      ? 'danger'
      : warnings.some((w) => w.level === 'warn')
        ? 'warn'
        : 'ok';
  return {
    url,
    host: hostOf(url),
    finalUrl,
    finalHost: hostOf(finalUrl),
    shortener: isShortener(url),
    expanded: expanded.hops.length > 1,
    hops: expanded.hops,
    verdict,
    blocked,
    warnings,
  };
});

// ---------- 檢舉 ----------
app.post<{ Body: { visitorId?: unknown; videoId?: unknown; url?: unknown; reason?: unknown; message?: unknown; contact?: unknown } }>(
  '/api/reports',
  { bodyLimit: 4096 },
  async (req, reply) => {
    limits.report.hit(req.ip, 'RATE_LIMITED', '檢舉次數太多，請稍後再試');
    const { visitorId, videoId, url, reason, message, contact } = req.body ?? {};
    if (typeof videoId !== 'string' || !/^[\w-]{11}$/.test(videoId)) {
      return reply.code(400).send({ error: 'INVALID_VIDEO', message: '影片 ID 不正確' });
    }
    if (typeof reason !== 'string' || !REPORT_REASONS.has(reason as ReportReason)) {
      return reply.code(400).send({ error: 'INVALID_REASON', message: '請選擇檢舉原因' });
    }
    const link = typeof url === 'string' && url ? (normalizeUrl(url) ? url.slice(0, 500) : null) : undefined;
    if (link === null) return reply.code(400).send({ error: 'INVALID_URL', message: '連結格式不正確' });
    const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
    try {
      const id = await reports.create({
        visitorId: isVisitorId(visitorId) ? visitorId.toLowerCase() : undefined,
        videoId,
        url: link,
        reason: reason as ReportReason,
        message: str(message, 2000),
        contact: str(contact, 200),
      });
      return reply.code(201).send({ ok: true, reportId: id });
    } catch (err) {
      return dbError(reply, err);
    }
  },
);

// ---------- 隱私：使用者自行刪除自己的紀錄 ----------
app.post<{ Body: { visitorId?: unknown } }>('/api/privacy/delete', { bodyLimit: 512 }, async (req, reply) => {
  const { visitorId } = req.body ?? {};
  if (!isVisitorId(visitorId)) return reply.code(400).send({ error: 'INVALID_VISITOR_ID' });
  try {
    const result = await analytics.deleteVisitor(visitorId.toLowerCase());
    return { ok: true, ...result };
  } catch (err) {
    return dbError(reply, err);
  }
});

// 前端事件：進站、選影片、點連結。公開端點，所以嚴格驗證欄位
app.post<{ Body: { visitorId?: unknown; type?: unknown; videoId?: unknown; url?: unknown } }>(
  '/api/track',
  { bodyLimit: 2048 },
  async (req, reply) => {
    const { visitorId, type, videoId, url } = req.body ?? {};
    if (!isVisitorId(visitorId)) return reply.code(400).send({ error: 'INVALID_VISITOR_ID' });
    if (typeof type !== 'string' || !CLIENT_EVENT_TYPES.has(type as ClientEventType)) {
      return reply.code(400).send({ error: 'INVALID_TYPE' });
    }
    const vid = typeof videoId === 'string' && /^[\w-]{11}$/.test(videoId) ? videoId : undefined;
    const link = typeof url === 'string' && /^https?:\/\//i.test(url) ? url.slice(0, 500) : undefined;

    analytics.recordClientEvent({
      visitorId: visitorId.toLowerCase(),
      userAgent: req.headers['user-agent'],
      type: type as ClientEventType,
      videoId: vid,
      url: link,
    });
    return reply.code(204).send();
  },
);

function dbError(reply: FastifyReply, err: unknown) {
  const msg = (err as Error).message;
  if (msg === 'DATABASE_DISABLED' || msg === 'DATABASE_UNAVAILABLE') {
    return reply.code(503).send({ error: msg, message: '資料庫未設定或無法連線' });
  }
  if (msg === 'VIDEO_NOT_FOUND') return reply.code(404).send({ error: msg, message: '找不到這部影片' });
  if (msg === 'YOUTUBE_API_KEY_MISSING') return reply.code(503).send({ error: msg });
  if (err instanceof YouTubeError) return reply.code(err.status).send({ error: err.code, message: err.message });
  app.log.error(err);
  return reply.code(500).send({ error: 'INTERNAL' });
}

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
/** 稽核紀錄（修改類管理 API 成功後寫一筆；寫入失敗會讓請求回 500） */
const auditOf = (req: FastifyRequest, action: string, target: string | null, detail?: unknown) =>
  audit.write({ actor: actorOf(req), action, target, detail, ip: auditIpOf(req) });

/**
 * 使用統計。時間戳記一律以 UTC（ISO 8601）回傳；
 * tz 只用來決定「每日」怎麼切，前端會帶使用者瀏覽器的時區，預設 UTC。
 */
app.get<{ Querystring: { days?: string; tz?: string } }>('/api/admin/stats', async (req, reply) => {
  const tz = req.query.tz ? normalizeTimeZone(req.query.tz) : 'UTC';
  if (!tz) return reply.code(400).send({ error: 'INVALID_TIMEZONE', message: 'tz 必須是 IANA 時區，例如 Asia/Taipei' });
  const days = Math.max(1, Math.min(365, Number(req.query.days) || 30));
  const stats = await analytics.stats(days, tz);
  if (!stats) return reply.code(503).send({ error: 'DATABASE_UNAVAILABLE', message: '資料庫未設定或無法連線' });
  return stats;
});

app.get('/api/admin/featured', async (req, reply) => {
  try {
    return { items: await catalog.listFeatured() };
  } catch (err) {
    return dbError(reply, err);
  }
});

app.post<{ Body: { video?: unknown; note?: unknown; sortOrder?: unknown } }>(
  '/api/admin/featured',
  { bodyLimit: 4096 },
  async (req, reply) => {
    const { video, note, sortOrder } = req.body ?? {};
    const videoId = typeof video === 'string' ? parseVideoId(video) : null;
    if (!videoId) return reply.code(400).send({ error: 'INVALID_VIDEO', message: 'video 需為 YouTube 網址或 11 碼影片 ID' });
    const n = typeof note === 'string' && note.trim() ? note.trim().slice(0, 200) : null;
    const order = Number.isInteger(sortOrder) ? (sortOrder as number) : 0;
    try {
      await catalog.addFeatured(videoId, n, order);
      await auditOf(req, 'featured.add', `featured:${videoId}`, { note: n, sortOrder: order });
      return reply.code(201).send({ ok: true, videoId });
    } catch (err) {
      return dbError(reply, err);
    }
  },
);

app.delete<{ Params: { videoId: string } }>('/api/admin/featured/:videoId', async (req, reply) => {
  try {
    const removed = await catalog.removeFeatured(req.params.videoId);
    if (removed) await auditOf(req, 'featured.remove', `featured:${req.params.videoId}`);
    return removed ? reply.code(204).send() : reply.code(404).send({ error: 'NOT_FOUND' });
  } catch (err) {
    return dbError(reply, err);
  }
});

// ---------- 管理：檢舉與封鎖 ----------
app.get<{ Querystring: { status?: string } }>('/api/admin/reports', async (req, reply) => {
  const status = ['open', 'blocked', 'dismissed', 'all'].includes(req.query.status ?? '') ? req.query.status! : 'open';
  try {
    return { items: await reports.list(status) };
  } catch (err) {
    return dbError(reply, err);
  }
});

app.post<{ Params: { id: string }; Body: { action?: unknown; note?: unknown; kind?: unknown; value?: unknown } }>(
  '/api/admin/reports/:id/resolve',
  async (req, reply) => {
    const id = Number(req.params.id);
    const { action, note, kind, value } = req.body ?? {};
    if (!Number.isInteger(id)) return reply.code(400).send({ error: 'INVALID_ID' });
    if (action !== 'block' && action !== 'dismiss') {
      return reply.code(400).send({ error: 'INVALID_ACTION', message: "action 必須是 'block' 或 'dismiss'" });
    }
    let block: { kind: BlockKind; value: string } | undefined;
    if (kind !== undefined || value !== undefined) {
      const v = typeof kind === 'string' && BLOCK_KINDS.has(kind as BlockKind) && typeof value === 'string'
        ? normalizeBlockValue(kind as BlockKind, value) : null;
      if (!v) return reply.code(400).send({ error: 'INVALID_BLOCK', message: 'kind / value 不正確' });
      block = { kind: kind as BlockKind, value: v };
    }
    try {
      const r = await reports.resolve(id, action, typeof note === 'string' ? note.slice(0, 500) : null, block);
      if (!r) return reply.code(404).send({ error: 'NOT_FOUND' });
      catalog.invalidateDashboard();
      await auditOf(req, 'report.resolve', `report:${id}`, {
        action,
        note: typeof note === 'string' ? note.slice(0, 500) : null,
        blocked: r.blocked ? { id: Number(r.blocked.id), kind: r.blocked.kind, value: r.blocked.value } : null,
        closedReports: r.closedReports,
      });
      return r;
    } catch (err) {
      return dbError(reply, err);
    }
  },
);

app.get('/api/admin/blocklist', async (req, reply) => {
  try {
    return { items: await blocklist.list() };
  } catch (err) {
    return dbError(reply, err);
  }
});

/** 直接封鎖（例如收到 Email 下架通知）。kind: video | channel | url | host；value 可用網址 */
app.post<{ Body: { kind?: unknown; value?: unknown; reason?: unknown } }>('/api/admin/blocklist', async (req, reply) => {
  const { kind, value, reason } = req.body ?? {};
  if (typeof kind !== 'string' || !BLOCK_KINDS.has(kind as BlockKind)) {
    return reply.code(400).send({ error: 'INVALID_KIND', message: 'kind 必須是 video / channel / url / host' });
  }
  const v = typeof value === 'string' ? normalizeBlockValue(kind as BlockKind, value) : null;
  if (!v) return reply.code(400).send({ error: 'INVALID_VALUE', message: `無法解析 ${kind} 的值` });
  try {
    const row = await blocklist.add(kind as BlockKind, v, typeof reason === 'string' ? reason.slice(0, 500) : null, null);
    catalog.invalidateDashboard();
    await auditOf(req, 'blocklist.add', `blocklist:${row.id}`, { kind, value: v, reason: row.reason });
    return reply.code(201).send(row);
  } catch (err) {
    return dbError(reply, err);
  }
});

app.delete<{ Params: { id: string } }>('/api/admin/blocklist/:id', async (req, reply) => {
  try {
    const removed = await blocklist.remove(Number(req.params.id));
    catalog.invalidateDashboard();
    if (removed) await auditOf(req, 'blocklist.remove', `blocklist:${req.params.id}`, removed);
    return removed ? reply.code(204).send() : reply.code(404).send({ error: 'NOT_FOUND' });
  } catch (err) {
    return dbError(reply, err);
  }
});

/** 檢查反向代理設定：伺服器看到的用戶端 IP（只回給管理員，不記錄） */
app.get('/api/admin/whoami', async (req, reply) => {
  return { ip: req.ip, ips: req.ips ?? [], trustProxy: process.env.TRUST_PROXY || null };
});

app.get('/api/admin/cache', async (req, reply) => {
  return { cache: await searchCache.stats(), quota: quota.status() };
});

/** 清除搜尋快取：?q=關鍵字 只清該關鍵字（含所有分頁）；不帶 q 則全部清除 */
app.delete<{ Querystring: { q?: string } }>('/api/admin/cache', async (req, reply) => {
  const q = req.query.q?.trim();
  try {
    const result = await searchCache.purge(q || undefined);
    await auditOf(req, 'cache.purge', q ? `cache:${q.slice(0, 100)}` : 'cache:all', result);
    return result;
  } catch (err) {
    return dbError(reply, err);
  }
});

// 正式環境：由後端直接提供前端 build 後的靜態檔
const webDist = path.resolve(here, '../../web/dist');
if (existsSync(webDist)) {
  await app.register(fastifyStatic, { root: webDist });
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
searchCache.startCleanup();
app.listen({ port: PORT, host: HOST }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
