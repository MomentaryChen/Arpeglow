import type { Db } from '../db.js';
import type { Settings } from '../settings.js';
import type { Audit } from '../audit.js';
import type { Analytics } from '../analytics.js';
import type { Catalog } from '../catalog.js';
import type { Blocklist, Reports } from '../moderation.js';
import type { SearchCache } from '../searchCache.js';
import type { QuotaGuard, RateLimiter } from '../limits.js';
import type { PracticeStore } from '../practice.js';
import type { AccountService } from '../account/service.js';

/**
 * 路由共用的服務：由 index.ts 建立後明確傳入各個 registerXxxRoutes，不使用全域變數。
 * 各路由檔用 Pick<RouteDeps, ...> 標出自己實際用到哪些。
 */
export interface RouteDeps {
  db: Db;
  settings: Settings;
  audit: Audit;
  analytics: Analytics;
  catalog: Catalog;
  blocklist: Blocklist;
  reports: Reports;
  searchCache: SearchCache;
  practice: PracticeStore;
  /** 選用登入：optionalAccount / requireAccount、啟用中的 provider（docs/account-sync-design.md §5.7） */
  account: AccountService;
  quota: QuotaGuard;
  /** 各端點的限流器（全站 /api 限流在 index.ts 的 onRequest hook，不在這裡）。sync* 以帳號為 key */
  limits: Record<
    'search' | 'youtubeHour' | 'youtubeDay' | 'linkCheck' | 'linkExpand' | 'report' | 'practice' | 'authStart' | 'authCallback' | 'syncWrite' | 'syncBlob' | 'syncRead',
    RateLimiter
  >;
  /** env YOUTUBE_API_KEY；未設定時為 undefined */
  youtubeApiKey: string | undefined;
  /** 啟動時讀一次的設定（重啟後生效） */
  eventsRetentionDays: number;
  cacheTtlMinutes: number;
}
