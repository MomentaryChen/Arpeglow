import type { FastifyInstance, FastifyRequest } from 'fastify';
import { countsAgainstQuota, LimitError } from '../limits.js';
import { fetchVideoDescription, searchVideos, YouTubeError, type SearchResponse } from '../youtube.js';
import { isVisitorId } from '../analytics.js';
import { CATALOG_MORE_TOKEN } from '../catalog.js';
import { profileFor } from '../searchProfiles.js';
import { extractChordText } from '../chordText.js';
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
  | 'account'
>;

function visitorOf(req: FastifyRequest): string | undefined {
  const v = req.headers['x-visitor-id'];
  return isVisitorId(v) ? v.toLowerCase() : undefined;
}

/** 公開端點：健康檢查、搜尋、首頁 Dashboard、網站設定 */
export function registerSearchRoutes(app: FastifyInstance, deps: SearchRouteDeps) {
  const { db, settings, analytics, catalog, blocklist, searchCache, quota, limits, account } = deps;
  // 沿用原本 index.ts 的常數名稱，讓 handler 內容與搬移前逐字相同
  const YOUTUBE_API_KEY = deps.youtubeApiKey;
  const EVENTS_RETENTION_DAYS = deps.eventsRetentionDays;
  const CACHE_TTL_MINUTES = deps.cacheTtlMinutes;

  app.get('/api/health', async () => ({
    ok: true,
    apiKeyConfigured: Boolean(YOUTUBE_API_KEY),
    databaseEnabled: db.enabled,
  }));

  const badInstrument = { error: 'BAD_INSTRUMENT', message: '不支援的樂器' };

  app.get<{ Querystring: { q?: string; pageToken?: string; page?: string; instrument?: string } }>('/api/search', async (req, reply) => {
    const started = Date.now();
    // 每種樂器各自的搜尋設定；沒帶 = 鋼琴（與以前完全相同）
    const profile = profileFor(req.query.instrument);
    if (!profile) return reply.code(400).send(badInstrument);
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
        instrument: profile.id,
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
      limits.search.hit(req.ip, 'RATE_LIMITED', '搜尋太頻繁，請稍等一下再試', 'RATE_LIMITED_SEARCH');
      // 封鎖清單從沒載入成功時，不能回傳任何結果（快取裡可能有已下架的內容）
      if (!(await blocklist.ensureLoaded())) {
        throw new LimitError('MODERATION_UNAVAILABLE', '服務暫時無法搜尋，請稍後再試', 30, 503);
      }
      const ip = req.ip;
      const { value, source } = await searchCache.get(
        q,
        pageToken,
        () => searchVideos(profile, q, YOUTUBE_API_KEY, pageToken),
        // 只有真的要打 YouTube 時才檢查並扣額度
        () => {
          quota.assertAvailable();
          const msg = '你搜尋新歌的次數太多了，請稍後再試；已經有人搜過的歌曲不受限制';
          const wait = Math.max(limits.youtubeHour.check(ip), limits.youtubeDay.check(ip));
          if (wait > 0) throw new LimitError('RATE_LIMITED_NEW_SEARCH', msg, wait, undefined, 'RATE_LIMITED_NEW_SONG');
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
            analytics.recordSearch({ query: q, instrument: profile.id, page, cached: false, durationMs: Date.now() - refreshStarted, ...r });
          return {
            beforeRefresh: () => {
              quota.assertAvailable();
              refreshSpentDay = quota.spend();
              refreshStarted = Date.now();
            },
            onRefresh: (fresh: Pick<SearchResponse, 'items'>) => {
              logRefresh(summary(fresh.items));
              if (profile.useCatalog) catalog.saveVideos(fresh.items);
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
        fromCatalogMore || !profile.useCatalog ? undefined : () => catalog.search(q, (items) => blocklist.apply(items)),
        profile,
      );
      // stale（過期舊資料）與 catalog（站內目錄）也算快取命中：這個請求沒有花配額
      log({ ...summary(value.items), cached: source !== null });
      // 只有真的向 YouTube 查詢時才更新 videos 表（快取命中的資料已經寫過；站內目錄的資料不能重設 30 天期限）
      if (source === null && profile.useCatalog) catalog.saveVideos(value.items);
      // 封鎖清單在回應時套用，快取裡的舊結果也會立即生效
      const items = blocklist.apply(value.items);
      // 封鎖清單拿掉譜連結時 sheetTier 會變，依 profile 決定要不要重新排序
      return {
        ...value,
        items: profile.rerankAfterBlocklist && items !== value.items ? profile.rank(items) : items,
        cached: source !== null,
        cacheSource: source,
        ...profile.responseExtra,
      };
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
        return reply.code(err.status).send({ error: err.code, ...err.extra, message: err.message });
      }
      req.log.error(err);
      if (spentDay) quota.refund(spentDay); // INTERNAL 不算用量（見 countsAgainstQuota）
      log({ errorCode: 'INTERNAL' });
      return reply.code(500).send({ error: 'INTERNAL', message: '伺服器發生錯誤' });
    }
  });

  /**
   * 從影片說明匯入和弦（吉他 / 烏克麗麗模式的 tier 1）：每次即時向 YouTube 取說明（videos.list，1 unit）。
   * 說明裡常有歌詞：取出的文字絕不儲存、不快取、不寫日誌、不寫 events，只記配額。
   * 限流與搜尋相同（每分鐘搜尋次數、每小時 / 每天的新搜尋次數、全站每日預算）。
   */
  app.get<{ Params: { id: string }; Querystring: { instrument?: string } }>('/api/videos/:id/chords', async (req, reply) => {
    const profile = req.query.instrument === undefined ? null : profileFor(req.query.instrument);
    if (req.query.instrument !== undefined && !profile?.descriptionChords) return reply.code(400).send(badInstrument);
    const videoId = req.params.id;
    if (!/^[\w-]{11}$/.test(videoId)) return reply.code(400).send({ error: 'INVALID_VIDEO', message: '影片 ID 不正確' });
    if (!YOUTUBE_API_KEY) {
      return reply.code(503).send({
        error: 'YOUTUBE_API_KEY_MISSING',
        message: '後端尚未設定 YOUTUBE_API_KEY，請在 server/.env 填入後重新啟動',
      });
    }
    limits.search.hit(req.ip, 'RATE_LIMITED', '搜尋太頻繁，請稍等一下再試', 'RATE_LIMITED_SEARCH');
    if (!(await blocklist.ensureLoaded())) {
      throw new LimitError('MODERATION_UNAVAILABLE', '服務暫時無法搜尋，請稍後再試', 30, 503);
    }
    quota.assertAvailable();
    const wait = Math.max(limits.youtubeHour.check(req.ip), limits.youtubeDay.check(req.ip));
    if (wait > 0) {
      throw new LimitError('RATE_LIMITED_NEW_SEARCH', '你查詢的次數太多了，請稍後再試', wait);
    }
    limits.youtubeHour.consume(req.ip);
    limits.youtubeDay.consume(req.ip);

    let video: Awaited<ReturnType<typeof fetchVideoDescription>>;
    try {
      video = await fetchVideoDescription(videoId, YOUTUBE_API_KEY);
      quota.spendLookup();
    } catch (err) {
      if (err instanceof YouTubeError) {
        if (err.code === 'QUOTA_EXCEEDED') quota.markExhausted();
        if (countsAgainstQuota(err.code)) quota.spendLookup();
        return reply.code(err.status).send({ error: err.code, ...err.extra, message: err.message });
      }
      throw err;
    }
    // 不存在、或被封鎖的影片 / 頻道：一律當作沒有和弦
    const visible = video && blocklist.apply([{ id: video.id, channelId: video.channelId, links: [] } as never]).length > 0;
    const chords = visible ? extractChordText(video!.description) : null;
    if (!chords) return reply.code(404).send({ error: 'NO_CHORDS', message: '這部影片的說明裡沒有可以匯入的和弦' });
    reply.header('Cache-Control', 'no-store');
    return { videoId, title: video!.title, channel: video!.channelTitle, ...chords };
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
    /** 選用登入：啟用中的 provider；空陣列 = 功能關閉，前端不顯示任何帳號相關的東西 */
    account: { providers: [...account.providers] },
  }));
}
