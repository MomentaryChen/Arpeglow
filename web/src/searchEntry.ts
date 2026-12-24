/**
 * 找曲子／找譜的共同入口：三種樂器用同一個搜尋框與同意流程，但每次只用「一個」樂器搜尋
 * （每個樂器是不同的 YouTube 查詢與快取，每次新的搜尋都會用到本站的配額，所以不會一次搜全部樂器）。
 *
 * - 鋼琴：找曲子（`/find?q=歌名`），結果是找 MIDI 的卡片。以前在首頁（`/?q=歌名`），舊的連結會轉過來。
 * - 吉他、烏克麗麗：找譜（`/chords/find?q=歌名`），結果是譜的卡片；`&in=ukulele` 指定用哪個樂器搜尋
 *   （「換樂器再找」用，不切換網站的樂器模式）。
 *
 * 只有純邏輯，不碰 DOM、不 import 和弦相關的程式（首頁的入口 JS 也會載入這個檔案）。
 */
import type { SheetInstrumentParam, SheetKind } from './types';
import { getMessages } from './i18n';
import { shellMessages } from './shell/messages';

export type SearchInstrument = 'piano' | SheetInstrumentParam;

export const SEARCH_INSTRUMENTS: readonly SearchInstrument[] = ['piano', 'guitar', 'ukulele'];

export const SEARCH_INSTRUMENT_LABEL: Record<SearchInstrument, string> = {
  piano: '鋼琴',
  guitar: '吉他',
  ukulele: '烏克麗麗',
};

/** 導覽列上搜尋的名字：鋼琴找的是曲子（MIDI），吉他、烏克麗麗找的是譜 */
export function searchNavLabel(id: SearchInstrument): string {
  const t = getMessages(shellMessages);
  return id === 'piano' ? t.findSongs : t.findSheets;
}

/** 網站的樂器（profile id）→ 搜尋用哪個樂器；不認得的當鋼琴 */
export function searchInstrumentOf(profileId: string): SearchInstrument {
  return profileId === 'guitar' || profileId === 'ukulele' ? profileId : 'piano';
}

/** 找譜頁用哪個樂器：烏克麗麗以外都當吉他（鋼琴模式直接開這頁時也是） */
export function sheetInstrument(profileId: string): SheetInstrumentParam {
  return profileId === 'ukulele' ? 'ukulele' : 'guitar';
}

/** 網址上的 ?q=（去掉前後空白，最多 100 字） */
export function readSearchQuery(search: string): string {
  return (new URLSearchParams(search).get('q') ?? '').trim().slice(0, 100);
}

/** 網址上的 &in=：找譜頁指定的樂器（吉他或烏克麗麗）；沒有或不認得回 null，照網站的樂器 */
export function readSheetInstrument(search: string): SheetInstrumentParam | null {
  const v = new URLSearchParams(search).get('in');
  return v === 'guitar' || v === 'ukulele' ? v : null;
}

/** 找譜頁的網址；instrument 有給就帶 &in=（不照網站的樂器） */
export function findUrl(q: string, instrument?: SheetInstrumentParam | null): string {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (instrument) params.set('in', instrument);
  const s = params.toString();
  return s ? `/chords/find?${s}` : '/chords/find';
}

/** 使用者打的（或影片標題的）歌名 → 網址上的寫法，跟 readSearchQuery 讀回來的一樣 */
export function normalizeQuery(raw: string): string {
  return raw.trim().slice(0, 100).trim();
}

/** 鋼琴找曲子的網址 */
export function pianoSearchUrl(q: string): string {
  return q ? `/find?${new URLSearchParams({ q })}` : '/find';
}

/**
 * 以前鋼琴的搜尋在首頁：分享出去的 `/?q=歌名` 要轉到的新網址，其他參數與 # 後面照原樣帶過去；不是舊連結回 null。
 * 在畫面出來之前處理（main.tsx），用取代的，不多一筆上一頁紀錄。
 */
export function oldSearchRedirect({ pathname, search, hash }: { pathname: string; search: string; hash: string }): string | null {
  return pathname === '/' && readSearchQuery(search) ? `/find${search}${hash}` : null;
}

/**
 * 用某個樂器搜尋這個歌名的網址。
 * 吉他、烏克麗麗一律帶 &in=：從別的樂器換過來時，不管網站現在是什麼模式，都用指定的樂器搜尋。
 */
export function searchUrl(instrument: SearchInstrument, q: string): string {
  return instrument === 'piano' ? pianoSearchUrl(q) : findUrl(q, instrument);
}

/** 「換樂器再找」可以換成的樂器：目前這個以外的，照固定順序 */
export function otherSearchInstruments(current: SearchInstrument): SearchInstrument[] {
  return SEARCH_INSTRUMENTS.filter((id) => id !== current);
}

/** 連到外部（MIDI、TAB、和弦譜）之後，帶使用者回本站練習的按鈕 */
export interface PracticeTarget {
  href: string;
  /** 按鈕文字 */
  label: string;
  /** 「下載後到練習開啟」下面的一句說明 */
  hint: string;
}

/** 外部連結的種類：鋼琴的 MIDI／下載連結，或找譜的譜連結（tier 3 是免費 TAB） */
export type ExternalLinkKind = { kind: 'midi' | 'download' | 'other' } | { kind: SheetKind; tier?: number | null };

/**
 * 外部連結下載後到哪裡練：
 * - 鋼琴：MIDI 檔 → /midi
 * - 吉他、烏克麗麗：TAB（含標成免費 TAB 的 PDF、雲端檔案）→ /tab；和弦譜與其他 → /chords/edit 貼上
 * 本站不替使用者下載第三方的檔案，只告訴他下載後到哪裡開。
 */
export function practiceTargetFor(instrument: SearchInstrument, link: ExternalLinkKind): PracticeTarget {
  if (instrument === 'piano') {
    return { href: '/midi', label: '到練習開啟', hint: '下載好的 .mid 檔可以在「練習」打開或拖進去，跟著瀑布音符彈。' };
  }
  const isTab = link.kind === 'tab' || ('tier' in link && link.tier === 3 && link.kind !== 'chords');
  if (isTab) {
    return { href: '/tab', label: '到 TAB 指彈開啟', hint: '下載好的 TAB 檔（Guitar Pro、MusicXML 或 MIDI）可以在「TAB 指彈」打開。' };
  }
  return { href: '/chords/edit', label: '貼到我的和弦譜', hint: '把網頁上的和弦譜複製下來，貼進「我的和弦譜」，就能跟著刷。' };
}
