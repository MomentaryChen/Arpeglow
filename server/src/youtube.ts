import { detectLicense, extractLinks, mentionsMidi, type ExtractedLink, type LicenseHint } from './links.js';
import { queryTerms, scoreRelevance } from './relevance.js';
import type { ErrorExtra } from './errors.js';
import type { SearchProfile } from './searchProfiles.js';
import { activeTemplates } from './searchTemplates.js';
import type { SheetLink, SheetTier } from './sheetTiers.js';

/** 測試時可用 YOUTUBE_API_BASE 指向假的 API 伺服器（執行時才讀，因為 .env 比模組晚載入） */
const apiBase = () => process.env.YOUTUBE_API_BASE || 'https://www.googleapis.com/youtube/v3';

/**
 * 每次搜尋（第一頁或每次用 pageToken 載入更多）最多回傳的影片數。
 * search.list 不論 maxResults 多少都是 100 units，videos.list 每 50 個 ID 1 unit，
 * 所以取到上限 50：同樣的配額拿到最多影片，使用者也比較少需要「載入更多」（又花 100 units）。
 */
export const PAGE_SIZE = 50;

export class YouTubeError extends Error {
  constructor(public status: number, public code: string, message: string, public extra: ErrorExtra = {}) {
    super(message);
  }
}

export interface VideoResult {
  id: string;
  title: string;
  channelTitle: string;
  channelId: string;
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
  /** 作者在說明中自行聲明的授權（自動偵測），null = 沒有聲明 */
  licenseHint: LicenseHint | null;
  /** 影片在 YouTube 上被標示為 CC BY（這是影片本身的授權，不一定涵蓋 MIDI 檔） */
  youtubeCreativeCommons: boolean;
  /** 說明中有指向 TRUSTED_HOSTS 的 MIDI 連結 */
  trustedSource: boolean;
  /** YouTube「為兒童打造」的影片：依 YouTube 政策，本站不記錄與它相關的互動 */
  madeForKids: boolean;
  /** 只有搜尋結果才有：跟使用者輸入的歌名對上的關鍵詞比例（0–1），見 relevance.ts */
  relevance?: number;
  /** 只有搜尋結果才有：false = 標題與說明都對不上歌名，前端會收起來 */
  relevant?: boolean;
  /** 只有吉他 / 烏克麗麗搜尋才有：拿得到譜的難易度（見 sheetTiers.ts），null = 沒有 */
  sheetTier?: SheetTier | null;
  /** 只有吉他 / 烏克麗麗搜尋才有：說明裡有可以匯入的和弦（tier 1） */
  descriptionChords?: boolean;
  /** 只有吉他 / 烏克麗麗搜尋才有：說明裡的譜連結 */
  sheets?: SheetLink[];
}

/** 授權資訊明確：作者有聲明、YouTube 標示 CC，或來自自由授權網站 */
export const isLicenseClear = (v: Pick<VideoResult, 'licenseHint' | 'youtubeCreativeCommons' | 'trustedSource'>) =>
  Boolean(v.licenseHint || v.youtubeCreativeCommons || v.trustedSource);

export interface SearchResponse {
  query: string;
  items: VideoResult[];
  nextPageToken: string | null;
  cached: boolean;
  /** 吉他 / 烏克麗麗搜尋才有（鋼琴搜尋不帶這個欄位） */
  instrument?: 'guitar' | 'ukulele';
}

async function call<T>(path: string, params: Record<string, string>, key: string): Promise<T> {
  const url = new URL(`${apiBase()}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set('key', key);

  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new YouTubeError(502, 'YOUTUBE_UNREACHABLE', '暫時連不到 YouTube，請稍後再試');
  }
  const body = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) {
    const reason: string = body?.error?.errors?.[0]?.reason ?? 'unknown';
    const message: string = body?.error?.message ?? res.statusText;
    if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
      throw new YouTubeError(429, 'QUOTA_EXCEEDED', '今日 YouTube API 配額已用完，請明天再試', { detail: 'YOUTUBE_QUOTA_EXCEEDED' });
    }
    if (reason === 'keyInvalid' || res.status === 400 && /API key/i.test(message)) {
      throw new YouTubeError(500, 'API_KEY_INVALID', 'YouTube API key 無效，請檢查 server/.env');
    }
    throw new YouTubeError(502, `YOUTUBE_${reason.toUpperCase()}`, `YouTube API 錯誤：${message}`, { detail: 'YOUTUBE_ERROR', params: { reason: message } });
  }
  return body as T;
}

/** ISO 8601 時長 (PT3M25S) 轉成 3:25 */
function formatDuration(iso?: string): string | null {
  if (!iso) return null;
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return null;
  const [h, min, s] = [Number(m[1] ?? 0), Number(m[2] ?? 0), Number(m[3] ?? 0)];
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(min)}:${pad(s)}` : `${min}:${pad(s)}`;
}

/**
 * 鋼琴的查詢：使用者輸入的歌名若沒有 MIDI 相關字眼，自動補上。
 * 依目前生效的鋼琴範本（searchTemplates.ts，後台可以改）；預設範本與以前逐字相同
 */
export function buildQuery(input: string): string {
  return activeTemplates().piano.buildQuery(input);
}

export async function searchMidiVideos(
  input: string,
  key: string,
  pageToken?: string,
): Promise<Omit<SearchResponse, 'cached'>> {
  return searchVideos(PIANO, input, key, pageToken);
}

/**
 * 鋼琴 profile 的最小定義：youtube.ts 不能在載入時引用 searchProfiles.ts（兩邊互相 import），
 * 所以 searchMidiVideos 自己帶一份，內容與 searchProfiles 的 piano 相同。
 */
const PIANO: Pick<SearchProfile, 'buildQuery' | 'terms' | 'rank' | 'youtubeParams'> = {
  buildQuery,
  terms: (input) => queryTerms(activeTemplates().piano.stripIgnored(input)),
  rank: (items) => sortRecommended(items),
};

/** 依樂器的 profile 搜尋：查詢字串、相關度關鍵詞、說明抽取、排序都由 profile 決定 */
export async function searchVideos(
  profile: Pick<SearchProfile, 'buildQuery' | 'terms' | 'rank' | 'extract' | 'youtubeParams'>,
  input: string,
  key: string,
  pageToken?: string,
): Promise<Omit<SearchResponse, 'cached'>> {
  const query = profile.buildQuery(input);

  // 1) search.list：找影片（只取可嵌入的）
  const search = await call<any>(
    'search',
    {
      part: 'snippet',
      type: 'video',
      videoEmbeddable: 'true',
      maxResults: String(PAGE_SIZE),
      safeSearch: 'moderate',
      q: query,
      ...profile.youtubeParams,
      ...(pageToken ? { pageToken } : {}),
    },
    key,
  );

  const ids: string[] = (search.items ?? []).map((it: any) => it.id?.videoId).filter(Boolean);
  if (ids.length === 0) {
    return { query, items: [], nextPageToken: search.nextPageToken ?? null };
  }

  // 2) videos.list：取得完整說明（search 回傳的說明會被截斷）、時長、觀看數、讚數，
  //    順便用完整說明判斷跟歌名的相關度（用使用者原本的輸入，不含自動補上的 midi / 樂器字）
  const items = profile.rank(await fetchVideosByIds(ids, key, profile.terms(input), profile.extract));

  return { query, items, nextPageToken: search.nextPageToken ?? null };
}

/**
 * 只取一部影片的標題、頻道與完整說明（videos.list，1 unit），給「從說明匯入和弦」用。
 * 說明可能含歌詞：呼叫端不得儲存、快取或記錄它。影片不存在回傳 null。
 */
export async function fetchVideoDescription(
  id: string,
  key: string,
): Promise<{ id: string; title: string; channelTitle: string; channelId: string; description: string } | null> {
  const details = await call<any>('videos', { part: 'snippet', id }, key);
  const v = (details.items ?? []).find((x: any) => x?.id === id);
  if (!v) return null;
  const sn = v.snippet ?? {};
  return { id, title: sn.title ?? '', channelTitle: sn.channelTitle ?? '', channelId: sn.channelId ?? '', description: sn.description ?? '' };
}

const toNumber = (v: unknown) => (v == null || v === '' ? null : Number(v));

type Extract = SearchProfile['extract'];

function toVideoResult(v: any, terms?: string[], extract?: Extract): VideoResult {
  const sn = v.snippet ?? {};
  const description: string = sn.description ?? '';
  const links = extractLinks(description);
  const thumbs = sn.thumbnails ?? {};
  return {
    id: v.id,
    title: sn.title ?? '',
    channelTitle: sn.channelTitle ?? '',
    channelId: sn.channelId ?? '',
    publishedAt: sn.publishedAt ?? '',
    thumbnail: (thumbs.medium ?? thumbs.high ?? thumbs.default)?.url ?? '',
    duration: formatDuration(v.contentDetails?.duration),
    viewCount: toNumber(v.statistics?.viewCount),
    likeCount: toNumber(v.statistics?.likeCount),
    links,
    hasMidiLink: links.some((l) => l.kind === 'midi'),
    hasDownloadLink: links.some((l) => l.kind === 'download'),
    mentionsMidi: mentionsMidi(`${sn.title ?? ''}\n${description}`),
    licenseHint: detectLicense(description),
    youtubeCreativeCommons: v.status?.license === 'creativeCommon',
    // 只有「指向自由授權網站的 MIDI 連結」才算；連到 IMSLP 的樂譜不代表 MIDI 檔的授權
    trustedSource: links.some((l) => l.trusted && l.kind === 'midi'),
    madeForKids: Boolean(v.status?.madeForKids),
    ...(terms ? scoreRelevance(terms, sn.title ?? '', description) : {}),
    ...(extract ? extract(description, links, terms ?? []) : {}),
  };
}

/**
 * 依影片 ID 取得完整資料（每 50 個 ID 花 1 unit），回傳順序與 ids 相同；給了 terms 才計算相關度，
 * 給了 extract 才加上樂器自己的欄位（吉他 / 烏克麗麗的譜連結）
 */
export async function fetchVideosByIds(ids: string[], key: string, terms?: string[], extract?: Extract): Promise<VideoResult[]> {
  const out: VideoResult[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const details = await call<any>('videos', { part: 'snippet,contentDetails,statistics,status', id: chunk.join(',') }, key);
    const byId = new Map<string, any>((details.items ?? []).map((v: any) => [v.id, v]));
    for (const id of chunk) {
      const v = byId.get(id);
      if (v) out.push(toVideoResult(v, terms, extract));
    }
  }
  return out;
}

/** 推薦排序：跟歌名相關優先 → 授權明確 → 有 MIDI 連結 → 讚數多 → 觀看數多（讚數被隱藏的排在後面） */
export function sortRecommended(items: VideoResult[]): VideoResult[] {
  const n = (x: number | null) => x ?? -1;
  // 沒有相關度資料（不是搜尋結果）視為相關
  const rel = (v: VideoResult) => Number(v.relevant !== false);
  return [...items].sort(
    (a, b) =>
      rel(b) - rel(a) ||
      Number(isLicenseClear(b)) - Number(isLicenseClear(a)) ||
      Number(b.hasMidiLink) - Number(a.hasMidiLink) ||
      n(b.likeCount) - n(a.likeCount) ||
      n(b.viewCount) - n(a.viewCount),
  );
}

/** 從 YouTube 網址或 11 碼 ID 取出影片 ID */
export function parseVideoId(input: string): string | null {
  const s = input.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    if (host === 'youtu.be') {
      const m = u.pathname.match(/^\/([\w-]{11})/);
      return m ? m[1] : null;
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const v = u.searchParams.get('v');
      if (v && /^[\w-]{11}$/.test(v)) return v;
      const m = u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/);
      if (m) return m[1];
    }
  } catch {}
  return null;
}
