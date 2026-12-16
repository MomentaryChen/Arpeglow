import type { HistoryData, HistoryKind } from './sync/types';

/**
 * 個人瀏覽紀錄「最近看過」的純邏輯（docs/account-sync-design.md §8）：去重、上限、過期、驗證。
 * 儲存（網頁是 IndexedDB `arpeglow-history`）與同步由平台處理；這裡沒有 I/O，網頁與之後的 App 共用。
 *
 * - 同一個 kind + ref 只留最新的一筆（openedAt 大的；一樣大時 id 大的），各裝置都用同一個規則，
 *   兩台各自開過同一首、同步後留下的會是同一筆，被比下去的那筆在兩台都刪掉。
 * - 最多 500 筆（跟伺服器一樣）：超過時本機只丟掉最舊的，不送刪除（伺服器自己也會刪最舊的）。
 * - YouTube 影片的紀錄 30 天後刪除：YouTube API 的資料（影片 ID、標題）最多保存 30 天（隱私權政策第 6 條）。
 */

export const HISTORY_KINDS: readonly HistoryKind[] = ['video', 'chordSheet', 'demo', 'song', 'tab'];
/** 本機與伺服器的上限（COLLECTION_RULES.history.maxItems） */
export const HISTORY_MAX = 500;
/** 影片紀錄保存多久 */
export const VIDEO_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** 標題與 ref 的長度上限（字元）：data 要遠低於 2 KB */
export const MAX_TITLE = 200;
export const MAX_REF = 200;

export interface HistoryEntry extends HistoryData {
  id: string;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** 去重用的鍵 */
export const historyKey = (e: Pick<HistoryData, 'kind' | 'ref'>) => `${e.kind}\u0000${e.ref}`;

/** a 比 b 新（openedAt 一樣時比 id，兩台裝置的結論才會一樣） */
export function isNewer(a: HistoryEntry, b: HistoryEntry): boolean {
  return a.openedAt !== b.openedAt ? a.openedAt > b.openedAt : a.id > b.id;
}

/** 同一個 kind + ref 只留最新的（顯示用，不刪資料） */
export function dedupeNewest(list: readonly HistoryEntry[]): HistoryEntry[] {
  const seen = new Set<string>();
  return sortNewest(list).filter((e) => {
    const k = historyKey(e);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** 由新到舊 */
export function sortNewest(list: readonly HistoryEntry[]): HistoryEntry[] {
  return [...list].sort((a, b) => (isNewer(a, b) ? -1 : isNewer(b, a) ? 1 : 0));
}

/** 標題去掉多餘空白並截短 */
export function cleanTitle(title: string): string {
  const t = title.replace(/\s+/g, ' ').trim();
  // 依字元（code point）截，不會切斷 emoji 等 surrogate pair
  const chars = Array.from(t);
  return chars.length > MAX_TITLE ? `${chars.slice(0, MAX_TITLE - 1).join('')}…` : t;
}

/** 檢查（雲端來的）資料的形狀；不對回 null。標題太長的截短 */
export function toHistoryData(d: unknown): HistoryData | null {
  if (!isObj(d)) return null;
  const { kind, ref, title, openedAt } = d;
  if (typeof kind !== 'string' || !(HISTORY_KINDS as readonly string[]).includes(kind)) return null;
  if (typeof ref !== 'string' || !ref || ref.length > MAX_REF) return null;
  if (typeof title !== 'string' || typeof openedAt !== 'number' || !Number.isFinite(openedAt)) return null;
  return { kind: kind as HistoryKind, ref, title: cleanTitle(title), openedAt };
}

/** 影片紀錄過了 30 天 */
export const isExpired = (e: HistoryData, now: number) => e.kind === 'video' && now - e.openedAt > VIDEO_TTL_MS;

/** 超過上限時要丟掉的（最舊的）。list 不必排序 */
export function overCap(list: readonly HistoryEntry[], max = HISTORY_MAX): string[] {
  if (list.length <= max) return [];
  return sortNewest(list)
    .slice(max)
    .map((e) => e.id);
}

/**
 * 新增一筆（使用者開了什麼）：同一個 kind + ref 的舊紀錄要刪掉（會同步刪除），超過上限的最舊的只在本機丟掉。
 */
export function planRecord(list: readonly HistoryEntry[], entry: HistoryEntry): { remove: string[]; evict: string[] } {
  const key = historyKey(entry);
  const remove = list.filter((e) => e.id !== entry.id && historyKey(e) === key).map((e) => e.id);
  const rest = list.filter((e) => e.id !== entry.id && !remove.includes(e.id));
  return { remove, evict: overCap([...rest, entry]) };
}

/**
 * 套用雲端來的一筆：本機已經有同一個 kind + ref、而且比較新的，就不存（keep = false），並把雲端那筆刪掉；
 * 本機的比較舊就刪掉本機的（也同步刪除）。remove：要刪除並同步刪除的 id（可能包含雲端那筆）。
 */
export function planApply(list: readonly HistoryEntry[], incoming: HistoryEntry): { keep: boolean; remove: string[]; evict: string[] } {
  const key = historyKey(incoming);
  const same = list.filter((e) => e.id !== incoming.id && historyKey(e) === key);
  const newest = same.reduce<HistoryEntry | null>((m, e) => (!m || isNewer(e, m) ? e : m), null);
  if (newest && isNewer(newest, incoming)) {
    // 本機留最新的一筆；比它舊的（包括雲端這筆）都刪掉
    return { keep: false, remove: [incoming.id, ...same.filter((e) => e !== newest).map((e) => e.id)], evict: [] };
  }
  const remove = same.map((e) => e.id);
  const rest = list.filter((e) => e.id !== incoming.id && !remove.includes(e.id));
  return { keep: true, remove, evict: overCap([...rest, incoming]) };
}
