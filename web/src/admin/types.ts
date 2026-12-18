/**
 * 後台 API 的型別。
 *   - 新的 auth / users / audit / settings 依 docs/admin-design.md。
 *   - 既有的 stats / reports / blocklist / featured / cache 照後端原樣（資料庫欄位是 snake_case）。
 *   - node-pg 會把 bigint / bigserial 回傳成字串，所以既有表的 id 型別是 number | string。
 */
import type { VideoResult } from '../types';

export type Id = number | string;

// ---------- 驗證 ----------

export interface AdminUser {
  id: number;
  username: string;
  totpEnabled: boolean;
  disabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  createdBy: string | null;
  lockedUntil: string | null;
}

export interface TrustedDevice {
  id: number;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
  ip: string | null;
  userAgent: string | null;
}

export type LoginResponse =
  | { step: 'done'; user: AdminUser }
  | { step: 'totp'; challengeId: string }
  | { step: 'totp_setup'; challengeId: string; secret: string; otpauthUri: string };

export interface MeResponse {
  user: AdminUser;
}

// ---------- 稽核 ----------

export interface AuditEntry {
  id: number;
  createdAt: string;
  actor: string;
  action: string;
  target: string | null;
  detail: unknown;
  ok: boolean;
  ip: string | null;
}

export interface AuditPage {
  items: AuditEntry[];
  nextBefore: number | null;
}

// ---------- 設定 ----------

export type SettingType = 'string' | 'int' | 'date' | 'email' | 'json';
/** json 型別（searchTemplates）的值是物件 */
export type SettingValue = string | number | null | Record<string, unknown>;

export interface SettingItem {
  key: string;
  label: string;
  description: string;
  type: SettingType;
  value: SettingValue;
  default: SettingValue;
  source: 'db' | 'env' | 'default';
  live: boolean;
  min?: number;
  max?: number;
  updatedAt: string | null;
  updatedBy: string | null;
}

// ---------- 搜尋查詢範本（server/src/searchTemplates.ts） ----------

export type TemplateInstrument = 'piano' | 'guitar' | 'ukulele';
export type TemplateLang = 'zh' | 'en';
export interface TemplateWord {
  word: string;
  aliases: string[];
}
export interface InstrumentTemplate {
  append: Record<TemplateLang, TemplateWord[]>;
  ignore: string[];
}
export type SearchTemplates = Record<TemplateInstrument, InstrumentTemplate>;
export interface TemplatePreview {
  instrument: TemplateInstrument;
  lang: TemplateLang;
  query: string;
  liveQuery: string;
  terms: string[];
  isDefault: boolean;
}

export interface SettingsResponse {
  items: SettingItem[];
  secrets: { youtubeApiKey: boolean; adminToken: boolean; database: boolean };
}

// ---------- 既有：統計 ----------

/** 使用紀錄裡的樂器（events.instrument）；null = 加這個欄位以前的舊紀錄 */
export type StatsInstrument = 'piano' | 'guitar' | 'ukulele';

export interface Stats {
  timezone: string;
  days: number;
  /** 關鍵字清單篩選的樂器；null = 全部 */
  instrument: StatsInstrument | null;
  totals: {
    generated_at: string;
    visitors_all_time: number;
    visitors_today: number;
    searches_today: number;
    youtube_search_calls_quota_day: number;
  };
  daily: Array<{
    date: string;
    visitors: number;
    page_views: number;
    searches: number;
    video_selects: number;
    link_clicks: number;
  }>;
  topQueries: Array<{ query: string; instrument: StatsInstrument | null; count: number; visitors: number; last_searched_at: string }>;
  zeroResultQueries: Array<{ query: string; instrument: StatsInstrument | null; count: number }>;
  topVideos: Array<{ video_id: string; title: string | null; selects: number }>;
}

// ---------- 既有：檢舉與封鎖 ----------

export type ReportStatus = 'open' | 'blocked' | 'dismissed';
export type BlockKind = 'video' | 'channel' | 'url' | 'host';

export interface Report {
  id: Id;
  visitor_id: string | null;
  video_id: string;
  url: string | null;
  reason: 'copyright' | 'broken' | 'inappropriate' | 'other' | string;
  message: string | null;
  contact: string | null;
  status: ReportStatus;
  resolution_note: string | null;
  created_at: string;
  resolved_at: string | null;
  title: string | null;
  channel_title: string | null;
  channel_id: string | null;
}

export interface BlockEntry {
  id: Id;
  kind: BlockKind;
  value: string;
  reason: string | null;
  report_id: Id | null;
  created_at: string;
}

export interface ResolveResult {
  status: 'blocked' | 'dismissed';
  closedReports: number[];
  blocked: BlockEntry | null;
}

// ---------- 既有：精選 ----------

export interface FeaturedVideo extends VideoResult {
  note?: string | null;
  sortOrder: number;
  featuredAt: string;
  updatedAt: string;
}

// ---------- 既有：快取 ----------

export interface CacheResponse {
  /** 資料庫未設定或無法連線時為 null */
  cache: { entries: number; live_entries: number; hits: number; table_size: string } | null;
  quota: { day: string; used: number; budget: number; exhausted: boolean; resetsInSec: number };
}

export interface PurgeResult {
  memory: number;
  database: number | null;
}

// ---------- 使用者帳號：下架通知與停用（docs/account-sync-design.md §10.1）----------

export type TakedownCollection = 'chordSheet' | 'song' | 'tabFile';

export interface AccountNotice {
  id: number;
  kind: 'takedown' | 'takedown_lifted' | 'account_closed';
  body: string;
  refs: Array<{ collection: string; id: string; title: string | null }>;
  createdAt: string;
  readAt: string | null;
}

/** GET /api/admin/accounts/:id：只有 metadata，沒有內容 */
export interface AdminAccountView {
  account: {
    id: string;
    createdAt: string;
    lastSeenAt: string;
    closedAt: string | null;
    closedReason: string | null;
    identities: Array<{ provider: string; createdAt: string }>;
    usageBytes: number;
  };
  items: Array<{ collection: TakedownCollection; id: string; title: string | null; size: number; updatedAt: string }>;
  takedowns: Array<{ collection: string; id: string; title: string | null; createdAt: string; noticeId: number | null }>;
  notices: AccountNotice[];
}
