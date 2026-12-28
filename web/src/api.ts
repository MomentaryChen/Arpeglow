import { currentInstrument } from './instrumentMode';
import { getLocale, getMessages, withMessages } from './i18n';
import { apiMessages } from './api.messages';
import { DEFAULT_LOCALE } from '@arpeglow/midi-core/i18n';
import type { Coded } from './codeText';
import type { Dashboard, LinkCheck, ReportReason, SearchResponse, SheetInstrumentParam, SiteConfig, VideoChords } from './types';

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public retryAfterSec?: number,
  ) {
    super(message);
  }
}

/** 各種錯誤的說明（apiErrors 目錄）出錯時才下載，首頁的入口不包含它；下載不到就用伺服器給的 message */
let errorTexts: typeof import('./apiErrors.messages') | undefined;
const loadErrorTexts = () =>
  withMessages(() => import('./apiErrors.messages'), 'apiErrors')().then(
    (m) => void (errorTexts = m),
    () => {},
  );

/**
 * 伺服器的錯誤代碼 → 目前語言的說明。目錄裡沒有的代碼（或目錄還沒下載）用伺服器給的 message（中文）。
 * 代碼有好幾種意思的（NOT_FOUND、INVALID_REQUEST、QUOTA_EXCEEDED）不進目錄：看伺服器附加的 detail，或由呼叫的地方自己說明
 */
export function apiErrorText(status: number, code?: string, message?: string, extra?: Coded): string {
  return errorTexts?.errorText(code, extra) ?? message ?? getMessages(apiMessages).failed(status);
}

async function failed(res: Response): Promise<never> {
  const [body] = await Promise.all([res.json().catch(() => null), loadErrorTexts()]);
  throw new ApiError(body?.error ?? 'HTTP_' + res.status, apiErrorText(res.status, body?.error, body?.message, body ?? undefined), body?.retryAfterSec);
}

const VISITOR_KEY = 'yt2midi.visitorId';
/** 跟彈練習目前選的練習人（practiceApi.ts） */
export const PRACTICE_PLAYER_KEY = 'yt2midi.practicePlayer';

/** 產生 UUID v4。crypto.randomUUID 只在 HTTPS / localhost 可用，所以備援用 getRandomValues */
export function uuid(): string {
  if (typeof crypto.randomUUID === 'function' && window.isSecureContext) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** 只讀取、不建立：同意前不能在使用者裝置上產生 ID */
export function peekVisitorId(): string | null {
  try {
    return localStorage.getItem(VISITOR_KEY);
  } catch {
    return (window as any).__yt2midiVid ?? null;
  }
}

/** 匿名訪客 ID：存在 localStorage，用來計算「多少人」使用，不含任何個資 */
export function getVisitorId(): string {
  try {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = uuid();
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    // 無痕模式或停用 storage 時，只在這次頁面有效
    return (window as any).__yt2midiVid ??= uuid();
  }
}

export async function searchVideos(
  q: string,
  opts: { pageToken?: string; page?: number; signal?: AbortSignal; instrument?: SheetInstrumentParam } = {},
): Promise<SearchResponse> {
  const params = new URLSearchParams({ q });
  if (opts.pageToken) params.set('pageToken', opts.pageToken);
  if (opts.page) params.set('page', String(opts.page));
  // 和弦模式找譜：帶樂器，結果依「拿到譜的難易度」排序；鋼琴不帶
  if (opts.instrument) params.set('instrument', opts.instrument);
  const res = await fetch(`/api/search?${params}`, {
    signal: opts.signal,
    headers: { 'X-Visitor-Id': getVisitorId() },
  });
  if (!res.ok) return failed(res);
  return res.json();
}

/** 影片說明裡的和弦原文（會用到 YouTube 配額：只在使用者按「匯入練習」時呼叫）。沒有和弦時丟 ApiError('NO_CHORDS') */
export async function getVideoChords(
  videoId: string,
  instrument: SheetInstrumentParam,
  signal?: AbortSignal,
): Promise<VideoChords> {
  const res = await fetch(`/api/videos/${encodeURIComponent(videoId)}/chords?${new URLSearchParams({ instrument })}`, {
    signal,
    headers: { 'X-Visitor-Id': getVisitorId() },
  });
  if (!res.ok) return failed(res);
  return res.json();
}

export async function getDashboard(signal?: AbortSignal): Promise<Dashboard> {
  const res = await fetch('/api/dashboard', { signal });
  if (!res.ok) return failed(res);
  return res.json();
}

let configPromise: Promise<SiteConfig> | null = null;
/** 點連結時的安全檢查：展開短網址、回傳警告與真正的目的地 */
export async function checkLink(url: string, signal?: AbortSignal): Promise<LinkCheck> {
  const res = await fetch(`/api/link-check?${new URLSearchParams({ u: url })}`, { signal });
  if (!res.ok) await failed(res);
  return res.json();
}

export function getConfig(): Promise<SiteConfig> {
  // 每一頁都會讀設定：順便先下載錯誤說明，直接呼叫 apiErrorText 的地方（practiceApi.ts）第一次出錯也不會是中文
  if (!errorTexts && getLocale() !== DEFAULT_LOCALE) void loadErrorTexts();
  configPromise ??= fetch('/api/config')
    .then((r) => (r.ok ? r.json() : failed(r)))
    .catch((e) => {
      configPromise = null;
      throw e;
    });
  return configPromise;
}

export async function submitReport(r: {
  videoId: string;
  url?: string;
  reason: ReportReason;
  message?: string;
  contact?: string;
}): Promise<number> {
  const res = await fetch('/api/reports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorId: getVisitorId(), ...r }),
  });
  if (!res.ok) return failed(res);
  return (await res.json()).reportId;
}

/** 刪除伺服器上這個瀏覽器的使用紀錄，並移除本機的匿名 ID（下次記錄時才會產生新的） */
export async function deleteMyData(): Promise<{ events: number; practicePlayers?: number }> {
  const visitorId = peekVisitorId();
  if (!visitorId) return { events: 0 };
  const res = await fetch('/api/privacy/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorId }),
  });
  if (!res.ok) return failed(res);
  try {
    localStorage.removeItem(VISITOR_KEY);
    // 跟彈練習：伺服器上的練習人已一起刪除，本機記住的「目前練習人」也拿掉
    localStorage.removeItem(PRACTICE_PLAYER_KEY);
  } catch {}
  delete (window as any).__yt2midiVid;
  return res.json();
}

// ---------- 同意（YouTube 政策要求使用者使用前同意隱私權政策） ----------
const CONSENT_KEY = 'yt2midi.consent';
export function hasConsent(version: string): boolean {
  try {
    return localStorage.getItem(CONSENT_KEY) === version;
  } catch {
    return (window as any).__yt2midiConsent === version;
  }
}
export function giveConsent(version: string): void {
  try {
    localStorage.setItem(CONSENT_KEY, version);
  } catch {
    (window as any).__yt2midiConsent = version;
  }
  // 在別的頁面（例如跟彈練習）同意的，讓 App 的狀態跟著更新
  dispatchEvent(new Event(CONSENT_EVENT));
}
export const CONSENT_EVENT = 'yt2midi:consent';

export type TrackEvent =
  /** instrument：樂器 id（piano / guitar / ukulele），後端只收認得的值 */
  | { type: 'page_view'; instrument?: string }
  | { type: 'video_select'; videoId: string }
  | { type: 'link_click'; videoId: string; url: string };

/** 送出使用紀錄；失敗就算了，不影響使用 */
export function track(event: TrackEvent): void {
  fetch('/api/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visitorId: getVisitorId(), ...event }),
    keepalive: true, // 點外部連結離開頁面時也送得出去
  }).catch(() => {});
}

let pageViewSent = false;
/** 每次載入頁面只記一次（React StrictMode 在開發模式會讓 effect 跑兩次） */
export function trackPageView(): void {
  if (pageViewSent) return;
  pageViewSent = true;
  // 記下進站時網站的樂器模式（沒選過 = 鋼琴），後台用來看各樂器的使用量
  track({ type: 'page_view', instrument: currentInstrument().profile.id });
}
