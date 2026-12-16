export type LinkKind = 'midi' | 'download' | 'other';

export interface ExtractedLink {
  url: string;
  host: string;
  label: string;
  kind: LinkKind;
  /** 來自已確認採自由授權政策的網站（舊資料可能沒有這個欄位） */
  trusted?: boolean;
}

export type LicenseHint = 'public-domain' | 'creative-commons' | 'free-use';

export interface VideoResult {
  id: string;
  title: string;
  channelTitle: string;
  channelId: string;
  /** UTC ISO 8601 */
  publishedAt: string;
  thumbnail: string;
  duration: string | null;
  viewCount: number | null;
  /** 作者隱藏讚數時為 null */
  likeCount: number | null;
  links: ExtractedLink[];
  hasMidiLink: boolean;
  hasDownloadLink: boolean;
  mentionsMidi: boolean;
  // 以下欄位舊資料可能沒有：缺少時視為「未知」
  licenseHint?: LicenseHint | null;
  youtubeCreativeCommons?: boolean;
  trustedSource?: boolean;
  madeForKids?: boolean;
  /** 只有搜尋結果才有：跟輸入的歌名對上的關鍵詞比例（0–1） */
  relevance?: number;
  /** 只有搜尋結果才有：false = 標題與說明都對不上歌名；缺少時視為相關 */
  relevant?: boolean;
  // 以下是和弦模式找譜（/api/search?instrument=guitar|ukulele）才有的欄位；鋼琴搜尋不會有
  /** 拿到譜的難易度：1 說明裡就有和弦、2 免費和弦譜、3 免費 TAB、4 付費、null 沒有附譜 */
  sheetTier?: SheetTier | null;
  /** 影片說明裡寫著和弦，可以直接匯入 */
  descriptionChords?: boolean;
  /** 說明裡看起來像譜的連結 */
  sheets?: SheetLink[];
}

/** 找譜：拿到譜的難易度（數字越小越容易） */
export type SheetTier = 1 | 2 | 3 | 4;

export type SheetKind = 'chords' | 'tab' | 'pdf' | 'cloud' | 'site' | 'unknown';

/** 找譜：影片說明裡的譜連結 */
export interface SheetLink {
  url: string;
  host: string;
  label: string;
  kind: SheetKind;
  tier: 2 | 3 | 4 | null;
  paid: boolean;
}

export type SheetInstrumentParam = 'guitar' | 'ukulele';

/** GET /api/videos/:id/chords：影片說明裡的和弦（原文） */
export interface VideoChords {
  videoId: string;
  title: string;
  channel: string;
  text: string;
  capo?: number;
  key?: string;
}

export interface SiteConfig {
  siteName: string;
  operatorName: string | null;
  contactEmail: string | null;
  contactGithub: string | null;
  governingLaw: string | null;
  legalEffectiveDate: string | null;
  consentVersion: string;
  eventsRetentionDays: number;
  searchCacheHours: number;
  takedownResponseDays: number;
  /** 選用登入：啟用中的登入方式；空陣列（或舊版後端沒有這個欄位）= 功能關閉 */
  account?: { providers: string[] };
}

export type ReportReason = 'copyright' | 'broken' | 'inappropriate' | 'other';

export interface SearchResponse {
  query: string;
  items: VideoResult[];
  nextPageToken: string | null;
  cached: boolean;
  /**
   * 結果來源：memory / database = 快取；stale = 過期快取（背景更新中）；shared = 搭上同時進行的相同查詢；
   * catalog = 本站已收錄的影片（站內搜尋，沒有打 YouTube；nextPageToken 會改問 YouTube 第一頁）；
   * null = 這次真的打了 YouTube
   */
  cacheSource: 'memory' | 'database' | 'stale' | 'shared' | 'catalog' | null;
  /** 和弦模式找譜才有：這次搜尋用的樂器 */
  instrument?: SheetInstrumentParam;
}

export interface DashboardVideo extends VideoResult {
  note?: string | null;
  /** UTC ISO 8601 */
  lastSelectedAt?: string | null;
  selects?: number;
  linkClicks?: number;
}

export interface Dashboard {
  generatedAt: string;
  featured: DashboardVideo[];
  trending: DashboardVideo[];
  recent: DashboardVideo[];
  searchedMidi: DashboardVideo[];
}

export interface LinkWarning {
  code: string;
  level: 'danger' | 'warn' | 'info';
  message: string;
}

/** /api/link-check 的回應 */
export interface LinkCheck {
  url: string;
  host: string;
  finalUrl: string;
  finalHost: string;
  shortener: boolean;
  expanded: boolean;
  hops: string[];
  verdict: 'ok' | 'warn' | 'danger' | 'blocked';
  blocked: boolean;
  warnings: LinkWarning[];
}
