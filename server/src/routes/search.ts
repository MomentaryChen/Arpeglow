import type { FastifyInstance, FastifyRequest } from 'fastify';
import { countsAgainstQuota, LimitError } from '../limits.js';
import { searchMidiVideos, YouTubeError, type SearchResponse } from '../youtube.js';
import { isVisitorId } from '../analytics.js';
import { CATALOG_MORE_TOKEN } from '../catalog.js';
import type { RouteDeps } from './deps.js';

export type SearchRouteDeps = Pick<
  RouteDeps,
  | 'db'
  | 'settings'
  | 'analytics'
  | 'catalog'
  | 'blocklist'
  | 'searchCache'
  | 'quota'
  | 'limits'
  | 'youtubeApiKey'
  | 'eventsRetentionDays'
  | 'cacheTtlMinutes'
>;

function visitorOf(req: FastifyRequest): string | undefined {
  const v = req.headers['x-visitor-id'];
  return isVisitorId(v) ? v.toLowerCase() : undefined;
}

/** 公開端點：健康檢查、搜尋、首頁 Dashboard、網站設定 */
export function registerSearchRoutes(app: FastifyInstance, deps: SearchRouteDeps) {
  const { db, settings, analytics, catalog, blocklist, searchCache, quota, limits } = deps;
  // 沿用原本 index.ts 的常數名稱，讓 handler 內容與搬移前逐字相同
  const YOUTUBE_API_KEY = deps.youtubeApiKey;
  const EVENTS_RETENTION_DAYS = deps.eventsRetentionDays;
  const CACHE_TTL_MINUTES = deps.cacheTtlMinutes;

  app.get('/api/health', async () => ({
    ok: true,
    apiKeyConfigured: Boolean(YOUTUBE_API_KEY),
    databaseEnabled: db.enabled,
  }));

  app.get<{ Querystring: { q?: string; pageToken?: string; page?: string } }>('/api/search', async (req, reply) => {
    const started = Date.now();
    const q = (req.query.q ?? '').trim();
    const rawPageToken = req.query.pageToken?.trim() || undefined;
    // 站內搜尋結果的「載入更多」：改問 YouTube 第一頁（走一般快取），不再查站內目錄
    const fromCatalogMore = rawPageToken === CATALOG_MORE_TOKEN;
    const pageToken = fromCatalogMore ? undefined : rawPageToken;
    const page = Math.max(1, Math.min(50, Number(req.query.page) || (rawPageToken ? 2 : 1)));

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
        // 快取沒有時先查站內目錄（只有第一頁）；門檻在套用封鎖清單後才算，不夠或資料庫不可用就照常問 YouTube
        fromCatalogMore ? undefined : () => catalog.search(q, (items) => blocklist.apply(items)),
      );
      // stale（過期舊資料）與 catalog（站內目錄）也算快取命中：這個請求沒有花配額
      log({ ...summary(value.items), cached: source !== null });
      // 只有真的向 YouTube 查詢時才更新 videos 表（快取命中的資料已經寫過；站內目錄的資料不能重設 30 天期限）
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
}
