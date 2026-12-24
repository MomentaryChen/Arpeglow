/**
 * 段落熟練度：每一首曲子（照曲子的識別碼）、每隻手、每個模式，每一段最近幾次的成績。
 * 存在瀏覽器（localStorage）。沒登入時只在這台裝置上；登入後也會私人同步到帳號（collection sectionMastery，
 * docs/account-sync-design.md §7）。等待模式記正確率、節奏模式記準時率，分開放。
 * 段落的切法（@arpeglow/midi-core/sections）變了（簽名對不上）就當沒練過。
 */
import type { SectionPassScore } from '@arpeglow/midi-core/practiceLoop';
import { hashBytes } from '@arpeglow/midi-core/songKey';
import { mergeMastery } from '@arpeglow/midi-core/sync/mastery';
import type { SectionMasteryData } from '@arpeglow/midi-core/sync/types';
import { noteLocalWrite } from '../sync/hooks';

export const SECTION_MASTERY_KEY = 'yt2midi.sectionMastery';
/** 每一段留最近幾次 */
export const MASTERY_RECENT = 3;
/** 最多記幾首（曲子 × 手 × 模式），超過時最久沒練的先刪 */
export const MAX_MASTERY_SONGS = 60;

export type MasteryMode = 'wait' | 'rhythm';

interface Entry {
  /** 段落簽名（sectionSignature） */
  sig: string;
  /** 最後練的時間（epoch ms） */
  at: number;
  /** 每一段最近幾次的成績（0–1，兩位小數）；沒練過是 null */
  s: (number[] | null)[];
}
type Store = Record<string, Entry>;

interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

function storage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export const masteryKey = (songKey: string, hand: string, mode: MasteryMode) => `${songKey}|${hand}|${mode}`;

function validEntry(v: unknown): v is Entry {
  if (!v || typeof v !== 'object') return false;
  const e = v as Entry;
  return (
    typeof e.sig === 'string' &&
    Number.isFinite(e.at) &&
    Array.isArray(e.s) &&
    e.s.every((x) => x === null || (Array.isArray(x) && x.every((y) => typeof y === 'number' && y >= 0 && y <= 1)))
  );
}

function loadStore(s: StorageLike | null): Store {
  try {
    const v = JSON.parse(s?.getItem(SECTION_MASTERY_KEY) ?? '{}') as unknown;
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const out: Store = {};
    for (const [k, e] of Object.entries(v as Record<string, unknown>)) if (validEntry(e)) out[k] = e;
    return out;
  } catch {
    return {};
  }
}

/** 這首（這隻手、這個模式）每一段最近的成績；段落變了或沒練過是全部 null */
export function loadMastery(key: string, sig: string, count: number, s: StorageLike | null = storage()): (number[] | null)[] {
  const e = loadStore(s)[key];
  const empty = new Array<number[] | null>(count).fill(null);
  if (!e || e.sig !== sig || e.s.length !== count) return empty;
  return e.s.map((x) => (x && x.length ? x : null));
}

/** 把這一輪的成績加進去（每段留最近 MASTERY_RECENT 次），回傳更新後的每一段 */
export function addMastery(prev: (number[] | null)[], scores: readonly SectionPassScore[]): (number[] | null)[] {
  const next = prev.slice();
  for (const sc of scores) {
    if (sc.index < 0 || sc.index >= next.length || !Number.isFinite(sc.score)) continue;
    const v = Math.round(Math.max(0, Math.min(1, sc.score)) * 100) / 100;
    next[sc.index] = [...(next[sc.index] ?? []), v].slice(-MASTERY_RECENT);
  }
  return next;
}

/** 存起來（記不下就算了） */
export function saveMastery(key: string, sig: string, list: (number[] | null)[], s: StorageLike | null = storage(), now = Date.now()) {
  const store = loadStore(s);
  // 一定比上一次大：別台的時鐘可能比較快，合併時（mergeMastery）比時間，這一次的才不會輸給它讀到的那份
  store[key] = { sig, at: Math.max(now, (store[key]?.at ?? 0) + 1), s: list };
  try {
    if (!s) return;
    writeStore(store, s);
    noteLocalWrite('sectionMastery', masteryItemId(key), 'put');
  } catch {
    /* 存不下就算了 */
  }
}

/** 寫回去；超過上限時最久沒練的先刪（canDrop 說不行的留著） */
function writeStore(store: Store, s: StorageLike | null, canDrop: (key: string) => boolean = () => true) {
  const keys = Object.keys(store).sort((a, b) => store[b].at - store[a].at);
  for (const k of keys.slice(MAX_MASTERY_SONGS)) if (canDrop(k)) delete store[k];
  s?.setItem(SECTION_MASTERY_KEY, JSON.stringify(store));
}

// ---------- 同步用（sync/adapters.ts）：直接寫，不排進同步佇列 ----------

/** 同步項目的 id：key 裡的「|」不能放進 id，用雜湊 */
export const masteryItemId = (key: string) => hashBytes(new TextEncoder().encode(key));

export function listMastery(s: StorageLike | null = storage()): SectionMasteryData[] {
  return Object.entries(loadStore(s)).map(([key, e]) => ({ key, sig: e.sig, at: e.at, s: e.s }));
}

/** 存一筆雲端來的：跟現在這台的合併（不直接蓋掉）；超過上限時只丟雲端已經有的（inCloud）。id 對不上、形狀不對的略過 */
export function putSyncedMastery(id: string, raw: unknown, inCloud: ReadonlySet<string>, s: StorageLike | null = storage()) {
  const key = (raw as SectionMasteryData | null)?.key;
  if (!validEntry(raw) || typeof key !== 'string' || masteryItemId(key) !== id) return;
  const store = loadStore(s);
  const mine = store[key];
  const next = mine ? mergeMastery({ key, ...mine }, { key, sig: raw.sig, at: raw.at, s: raw.s }) : raw;
  store[key] = { sig: next.sig, at: next.at, s: next.s };
  writeStore(store, s, (k) => k === key || inCloud.has(masteryItemId(k)));
}

export function removeSyncedMastery(id: string, s: StorageLike | null = storage()) {
  const store = loadStore(s);
  for (const k of Object.keys(store)) if (masteryItemId(k) === id) delete store[k];
  writeStore(store, s);
}

/** 熱度條上顯示的熟練度：最近幾次的平均；沒練過是 null */
export function masteryLevel(recent: number[] | null): number | null {
  if (!recent || !recent.length) return null;
  return recent.reduce((a, b) => a + b, 0) / recent.length;
}

/** 熟練度 → 顏色：0 紅、0.5 黃、1 綠 */
export function masteryColor(level: number): string {
  const x = Math.max(0, Math.min(1, level));
  return `hsl(${Math.round(x * 120)} 70% 45%)`;
}
