/**
 * 找譜（/chords/find）的純邏輯：結果的標記與篩選、譜連結的說明、從影片說明匯入和弦譜。不碰 DOM。
 */
import { convertChordsOverLyrics, convertMetaLines, looksLikeChordsOverLyrics } from '@arpeglow/midi-core/chordsOverLyrics';
import { parseChordSheet } from '@arpeglow/midi-core/chordSheet';
import type { SheetInstrumentParam, SheetKind, SheetLink, SheetTier, VideoChords, VideoResult } from '../types';

/** 這部影片拿到譜的難易度；舊資料沒有 sheetTier 時，說明裡有和弦就當 1，其他當沒有附譜 */
export function videoTier(v: VideoResult): SheetTier | null {
  if (v.sheetTier !== undefined && v.sheetTier !== null) return v.sheetTier;
  return v.descriptionChords ? 1 : null;
}

/** 有免費的譜：說明裡的和弦、免費和弦譜或免費 TAB */
export function hasFreeSheet(v: VideoResult): boolean {
  const t = videoTier(v);
  return t !== null && t <= 3;
}

/** 可以一鍵匯入：說明裡寫著和弦 */
export function canImport(v: VideoResult): boolean {
  return videoTier(v) === 1 || v.descriptionChords === true;
}

export type BadgeTone = 'import' | 'free' | 'paid' | 'none';

export interface TierBadge {
  label: string;
  tone: BadgeTone;
}

export function tierBadge(tier: SheetTier | null): TierBadge {
  switch (tier) {
    case 1:
      return { label: '說明裡有和弦，可直接匯入', tone: 'import' };
    case 2:
      return { label: '免費和弦譜', tone: 'free' };
    case 3:
      return { label: '免費 TAB', tone: 'free' };
    case 4:
      return { label: '付費', tone: 'paid' };
    default:
      return { label: '沒有附譜', tone: 'none' };
  }
}

/**
 * 結果的順序：免費（1–3）→ 付費（4）→ 沒有附譜，同一組保留伺服器給的順序。
 * 第一頁本來就是這個順序；「載入更多」接上去的結果也排回對應的組。
 */
export function groupBySheet(items: VideoResult[]): VideoResult[] {
  const group = (v: VideoResult) => {
    const t = videoTier(v);
    return t === null ? 2 : t <= 3 ? 0 : 1;
  };
  return items
    .map((v, i) => ({ v, i }))
    .sort((a, b) => group(a.v) - group(b.v) || a.i - b.i)
    .map((x) => x.v);
}

/** 「只看有免費譜的」的預設：跟鋼琴找曲子一樣，有一部符合就先只顯示它們，一部都沒有才顯示全部 */
export function defaultOnlyFree(items: VideoResult[]): boolean {
  return items.some(hasFreeSheet);
}

export const SHEET_KIND_LABEL: Record<SheetKind, string> = {
  chords: '和弦譜',
  tab: 'TAB',
  pdf: 'PDF',
  cloud: '雲端檔案',
  site: '網站',
  unknown: '連結',
};

export const SHEET_KIND_ICON: Record<SheetKind, string> = {
  chords: '🎸',
  tab: '🎼',
  pdf: '📄',
  cloud: '☁️',
  site: '🌐',
  unknown: '🔗',
};

/** 常見的短網址與連結整理服務：看不出真正的目的地 */
const SHORTENERS = [
  'bit.ly', 'reurl.cc', 'linktr.ee', 'tinyurl.com', 'goo.gl', 'lihi.cc', 'lihi1.cc', 'lihi1.com', 'pse.is', 'msha.ke', 'shorturl.at',
  'is.gd', 'ow.ly', 'beacons.ai', 'linkin.bio', 'portaly.cc', 'lnk.bio', 'tr.ee', 'rb.gy', 'tiny.cc', 'snbr.link', 'reurl.tw', 't.co',
];

const hostIn = (host: string, list: string[]) => {
  const h = host.toLowerCase().replace(/^www\./, '');
  return list.some((x) => h === x || h.endsWith('.' + x));
};

/** 要多提醒一句的連結：短網址，或看不出是什麼的連結 */
export function needsCaution(l: Pick<SheetLink, 'host' | 'kind'>): boolean {
  return l.kind === 'unknown' || hostIn(l.host, SHORTENERS);
}

/** 譜連結排序：免費的在前（和弦譜 → TAB），付費與看不出來的在後；同一級保留原本順序 */
export function sortSheets(sheets: SheetLink[]): SheetLink[] {
  const rank = (l: SheetLink) => (l.paid || l.tier === 4 ? 4 : (l.tier ?? 5));
  return sheets
    .map((l, i) => ({ l, i }))
    .sort((a, b) => rank(a.l) - rank(b.l) || a.i - b.i)
    .map((x) => x.l);
}

/** 找譜用哪個樂器：烏克麗麗以外都當吉他（鋼琴模式直接開這頁時也是） */
export function sheetInstrument(profileId: string): SheetInstrumentParam {
  return profileId === 'ukulele' ? 'ukulele' : 'guitar';
}

/** 網址上的 ?q= */
export function readFindQuery(search: string): string {
  return (new URLSearchParams(search).get('q') ?? '').trim().slice(0, 100);
}

export function findUrl(q: string): string {
  return q ? `/chords/find?${new URLSearchParams({ q })}` : '/chords/find';
}

/** 等多久可以再試：搜尋上限、配額用完時伺服器會給秒數 */
export function formatWait(sec?: number): string {
  if (!sec) return '';
  if (sec < 90) return `（約 ${sec} 秒後）`;
  if (sec < 5400) return `（約 ${Math.ceil(sec / 60)} 分鐘後）`;
  return `（約 ${Math.ceil(sec / 3600)} 小時後）`;
}

export interface ImportedSheet {
  title: string;
  text: string;
  /** 原文是「和弦寫在歌詞上一行」，已經轉成行內和弦 */
  converted: boolean;
}

/** 指令裡不能出現的字：大括號、方括號、換行 */
const cleanDirective = (s: string) => s.replace(/[{}[\]\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * 影片說明裡的和弦 → 要存進「我的和弦譜」的內容。
 * - 和弦寫在歌詞上一行的就轉成行內和弦；不用整份轉換的（已經是行內和弦、只有小節行），
 *   也把整行的說明（`Time: 6/8`、`BPM：72`、`Capo 2`）與段落標籤（`【主歌】`、`Verse 1`）轉成指令、標籤；
 * - 最上面加一行來源註解 `{c: 來源：<頻道> YouTube}`；
 * - 伺服器給的移調夾、調，原文裡沒寫才補上。
 */
export function buildImportedSheet(res: VideoChords, fallbackTitle = ''): ImportedSheet {
  const raw = res.text.replace(/\r\n?/g, '\n').trim();
  const converted = looksLikeChordsOverLyrics(raw);
  const body = converted ? convertChordsOverLyrics(raw) : convertMetaLines(raw);
  const meta = parseChordSheet(body).meta;

  const head: string[] = [];
  const channel = cleanDirective(res.channel ?? '');
  head.push(`{c: 來源：${channel ? `${channel} ` : ''}YouTube}`);
  if (meta.capo === undefined && typeof res.capo === 'number' && Number.isFinite(res.capo) && res.capo > 0) {
    head.push(`{capo: ${Math.round(res.capo)}}`);
  }
  const key = cleanDirective(res.key ?? '');
  if (meta.key === undefined && key) head.push(`{key: ${key}}`);

  const title = cleanDirective(res.title || fallbackTitle) || '未命名的和弦譜';
  return { title, text: `${head.join('\n')}\n\n${body}\n`, converted };
}
