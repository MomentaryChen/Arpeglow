/**
 * 段落熟練度：每一首曲子（照曲子的識別碼）、每隻手、每個模式，每一段最近幾次的成績。
 * 只存在這台裝置的瀏覽器（localStorage），不上傳。等待模式記正確率、節奏模式記準時率，分開放。
 * 段落的切法（@arpeglow/midi-core/sections）變了（簽名對不上）就當沒練過。
 */
import type { SectionPassScore } from '@arpeglow/midi-core/practiceLoop';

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
    typeof e.at === 'number' &&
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
  store[key] = { sig, at: now, s: list };
  const keys = Object.keys(store).sort((a, b) => store[b].at - store[a].at);
  for (const k of keys.slice(MAX_MASTERY_SONGS)) delete store[k];
  try {
    s?.setItem(SECTION_MASTERY_KEY, JSON.stringify(store));
  } catch {
    /* 存不下就算了 */
  }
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
