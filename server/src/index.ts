import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import fastifyStatic from '@fastify/static';
import { SearchCache } from './searchCache.js';
import { LimitError, QuotaGuard, RateLimiter } from './limits.js';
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

const app = Fastify({
  trustProxy: trustProxySetting(),
  logger: {
    level: 'info',
    // 隱私：日誌不記錄 IP 與 query string（搜尋關鍵字只存在 events 表，依隱私權政策處理）
    serializers: {
      req: (req) => ({ method: req.method, url: (req.url ?? '').split('?')[0] }),
    },
  },
});

// ---------- 防刷 ----------
const limits = {
  /** 每個 IP 每分鐘的 /api 請求數（全部端點合計） */
  api: new RateLimiter(envInt('RATE_LIMIT_API_PER_MIN', 120), 60_000),
  /** 每個 IP 每分鐘的搜尋次數（含快取命中） */
  search: new RateLimiter(envInt('RATE_LIMIT_SEARCH_PER_MIN', 20), 60_000),
  /** 每個 IP 每小時 / 每天「真的打到 YouTube」的次數（快取命中不算） */
  youtubeHour: new RateLimiter(envInt('RATE_LIMIT_YOUTUBE_PER_HOUR', 10), 3_600_000),
  youtubeDay: new RateLimiter(envInt('RATE_LIMIT_YOUTUBE_PER_DAY', 30), 86_400_000),
  /** 每個 IP 每分鐘的連結安全檢查次數（點連結時才會呼叫） */
  linkCheck: new RateLimiter(envInt('RATE_LIMIT_LINK_CHECK_PER_MIN', 30), 60_000),
  /** 每個 IP 每分鐘「真的連線去展開短網址」的次數（快取命中不算） */
  linkExpand: new RateLimiter(envInt('RATE_LIMIT_LINK_EXPAND_PER_MIN', 15), 60_000),
  /** 每個 IP 每小時的檢舉次數 */
  report: new RateLimiter(envInt('RATE_LIMIT_REPORT_PER_HOUR', 5), 3_600_000),
};
/** 全站每日（太平洋時間）YouTube 搜尋上限。預設配額 10,000 units / 每次約 101 units ≈ 99 次，留緩衝 */
const quota = new QuotaGuard(envInt('DAILY_YOUTUBE_SEARCH_BUDGET', 90));

app.addHook('onRequest', async (req, reply) => {
  if (!req.url.startsWith('/api/') || req.url.startsWith('/api/health')) return;
  limits.api.hit(req.ip, 'RATE_LIMITED', '請求太頻繁，請稍後再試');
});

app.setErrorHandler((err: Error & { statusCode?: number; code?: string }, req, reply) => {
  if (err instanceof LimitError) {
    reply.header('Retry-After', String(err.retryAfterSec));
    return reply.code(err.status).send({ error: err.code, message: err.message, retryAfterSec: err.retryAfterSec });
  }
  const status = err.statusCode;
  if (status && status < 500) return reply.code(status).send({ error: err.code ?? 'BAD_REQUEST', message: err.message });
  req.log.error(err);
  return reply.code(500).send({ error: 'INTERNAL', message: '伺服器發生錯誤' });
});
const db = new Db(app.log, process.env.DATABASE_URL || undefined);
const EVENTS_RETENTION_DAYS = envInt('EVENTS_RETENTION_DAYS', 400);
const analytics = new Analytics(db, EVENTS_RETENTION_DAYS);
const catalog = new Catalog(db, app.log, YOUTUBE_API_KEY);
const blocklist = new Blocklist(db, app.log);
const reports = new Reports(db, blocklist, app.log);
const searchCache = new SearchCache(db, app.log, {
  memoryTtlMinutes: Number(process.env.MEMORY_CACHE_TTL_MINUTES ?? 5),
  dbTtlMinutes: Number(process.env.CACHE_TTL_MINUTES ?? 1440),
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
        quota.spend();
      },
    );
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
      log({ errorCode: err.code });
      return reply.code(err.status).send({ error: err.code, message: err.message });
    }
    req.log.error(err);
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

/** 網站設定：法律頁面需要的營運者資訊（未設定時前端顯示「未設定」，不會自己編造） */
const siteConfig = {
  siteName: process.env.SITE_NAME || 'YT2MIDI',
  operatorName: process.env.OPERATOR_NAME || null,
  contactEmail: process.env.CONTACT_EMAIL || null,
  /** 關於頁的 GitHub 連結；只接受 https 網址，避免設定錯誤變成可疑連結 */
  contactGithub: /^https:\/\/\S+$/.test(process.env.CONTACT_GITHUB ?? '') ? process.env.CONTACT_GITHUB! : null,
  governingLaw: process.env.GOVERNING_LAW || null,
  legalEffectiveDate: process.env.LEGAL_EFFECTIVE_DATE || null,
  /** 條款或隱私權政策有重大修改時遞增，使用者需重新同意 */
  consentVersion: process.env.CONSENT_VERSION || '1',
  eventsRetentionDays: EVENTS_RETENTION_DAYS,
  searchCacheHours: Math.round(Number(process.env.CACHE_TTL_MINUTES ?? 1440) / 60),
  takedownResponseDays: envInt('TAKEDOWN_RESPONSE_DAYS', 3),
};
app.get('/api/config', async () => siteConfig);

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

// ---------- 管理 API：需要 Authorization: Bearer <ADMIN_TOKEN>；未設定 ADMIN_TOKEN 時一律 404 ----------

function requireAdmin(req: FastifyRequest, reply: FastifyReply): boolean {
  if (!ADMIN_TOKEN) {
    reply.code(404).send({ error: 'NOT_FOUND' });
    return false;
  }
  const given = Buffer.from(req.headers.authorization?.replace(/^Bearer\s+/i, '') ?? '');
  const expected = Buffer.from(ADMIN_TOKEN);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    reply.code(401).send({ error: 'UNAUTHORIZED' });
    return false;
  }
  return true;
}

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

/**
 * 使用統計。時間戳記一律以 UTC（ISO 8601）回傳；
 * tz 只用來決定「每日」怎麼切，前端會帶使用者瀏覽器的時區，預設 UTC。
 */
app.get<{ Querystring: { days?: string; tz?: string } }>('/api/admin/stats', async (req, reply) => {
  if (!requireAdmin(req, reply)) return reply;
  const tz = req.query.tz ? normalizeTimeZone(req.query.tz) : 'UTC';
  if (!tz) return reply.code(400).send({ error: 'INVALID_TIMEZONE', message: 'tz 必須是 IANA 時區，例如 Asia/Taipei' });
  const days = Math.max(1, Math.min(365, Number(req.query.days) || 30));
  const stats = await analytics.stats(days, tz);
  if (!stats) return reply.code(503).send({ error: 'DATABASE_UNAVAILABLE', message: '資料庫未設定或無法連線' });
  return stats;
});

app.get('/api/admin/featured', async (req, reply) => {
  if (!requireAdmin(req, reply)) return reply;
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
    if (!requireAdmin(req, reply)) return reply;
    const { video, note, sortOrder } = req.body ?? {};
    const videoId = typeof video === 'string' ? parseVideoId(video) : null;
    if (!videoId) return reply.code(400).send({ error: 'INVALID_VIDEO', message: 'video 需為 YouTube 網址或 11 碼影片 ID' });
    const n = typeof note === 'string' && note.trim() ? note.trim().slice(0, 200) : null;
    const order = Number.isInteger(sortOrder) ? (sortOrder as number) : 0;
    try {
      await catalog.addFeatured(videoId, n, order);
      return reply.code(201).send({ ok: true, videoId });
    } catch (err) {
      return dbError(reply, err);
    }
  },
);

app.delete<{ Params: { videoId: string } }>('/api/admin/featured/:videoId', async (req, reply) => {
  if (!requireAdmin(req, reply)) return reply;
  try {
    const removed = await catalog.removeFeatured(req.params.videoId);
    return removed ? reply.code(204).send() : reply.code(404).send({ error: 'NOT_FOUND' });
  } catch (err) {
    return dbError(reply, err);
  }
});

// ---------- 管理：檢舉與封鎖 ----------
app.get<{ Querystring: { status?: string } }>('/api/admin/reports', async (req, reply) => {
  if (!requireAdmin(req, reply)) return reply;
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
    if (!requireAdmin(req, reply)) return reply;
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
      return r;
    } catch (err) {
      return dbError(reply, err);
    }
  },
);

app.get('/api/admin/blocklist', async (req, reply) => {
  if (!requireAdmin(req, reply)) return reply;
  try {
    return { items: await blocklist.list() };
  } catch (err) {
    return dbError(reply, err);
  }
});

/** 直接封鎖（例如收到 Email 下架通知）。kind: video | channel | url | host；value 可用網址 */
app.post<{ Body: { kind?: unknown; value?: unknown; reason?: unknown } }>('/api/admin/blocklist', async (req, reply) => {
  if (!requireAdmin(req, reply)) return reply;
  const { kind, value, reason } = req.body ?? {};
  if (typeof kind !== 'string' || !BLOCK_KINDS.has(kind as BlockKind)) {
    return reply.code(400).send({ error: 'INVALID_KIND', message: 'kind 必須是 video / channel / url / host' });
  }
  const v = typeof value === 'string' ? normalizeBlockValue(kind as BlockKind, value) : null;
  if (!v) return reply.code(400).send({ error: 'INVALID_VALUE', message: `無法解析 ${kind} 的值` });
  try {
    const row = await blocklist.add(kind as BlockKind, v, typeof reason === 'string' ? reason.slice(0, 500) : null, null);
    catalog.invalidateDashboard();
    return reply.code(201).send(row);
  } catch (err) {
    return dbError(reply, err);
  }
});

app.delete<{ Params: { id: string } }>('/api/admin/blocklist/:id', async (req, reply) => {
  if (!requireAdmin(req, reply)) return reply;
  try {
    const ok = await blocklist.remove(Number(req.params.id));
    catalog.invalidateDashboard();
    return ok ? reply.code(204).send() : reply.code(404).send({ error: 'NOT_FOUND' });
  } catch (err) {
    return dbError(reply, err);
  }
});

/** 檢查反向代理設定：伺服器看到的用戶端 IP（只回給管理員，不記錄） */
app.get('/api/admin/whoami', async (req, reply) => {
  if (!requireAdmin(req, reply)) return reply;
  return { ip: req.ip, ips: req.ips ?? [], trustProxy: process.env.TRUST_PROXY || null };
});

app.get('/api/admin/cache', async (req, reply) => {
  if (!requireAdmin(req, reply)) return reply;
  return { cache: await searchCache.stats(), quota: quota.status() };
});

/** 清除搜尋快取：?q=關鍵字 只清該關鍵字（含所有分頁）；不帶 q 則全部清除 */
app.delete<{ Querystring: { q?: string } }>('/api/admin/cache', async (req, reply) => {
  if (!requireAdmin(req, reply)) return reply;
  const q = req.query.q?.trim();
  return searchCache.purge(q || undefined);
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
