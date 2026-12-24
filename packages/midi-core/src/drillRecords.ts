/**
 * 小練習的紀錄：每一級的最佳成績、最近幾次，與還不熟的題。只存在這台裝置，不同步、不送到伺服器。
 * 這裡只管格式與規則；讀寫 localStorage 在 web/src/drills/drillStore.ts。
 */
import { MISS_MAX, type MissMap } from './drillQuiz';

export const DRILLS_KEY = 'yt2midi.drills';
/** 最近的成績留幾筆、最佳成績留幾級、不熟的題每一級留幾個 */
export const RECENT_MAX = 60;
export const BEST_MAX = 80;
export const MISS_ITEMS_MAX = 24;

export interface DrillResult {
  /** 哪一種樂器、哪個練習、哪一級、用什麼彈：見 drillKey */
  key: string;
  /** 0–100 */
  score: number;
  /** 平均作答時間（毫秒）；打拍子沒有 */
  avgMs?: number;
  /** 練完的時間（epoch ms） */
  at: number;
}

export interface DrillRecords {
  best: Record<string, DrillResult>;
  /** 新的在前面 */
  recent: DrillResult[];
  /** 每一級還不熟的題 */
  misses: Record<string, Record<string, number>>;
}

/**
 * 不同條件的成績分開比：variant 是「用什麼彈」或速度，例如 device / screen、slow / fast。
 * 螢幕鍵盤是試玩，不跟接上的琴混在一起。
 */
export function drillKey(instrument: string, drill: string, level: string, variant = ''): string {
  return [instrument, drill, level, variant].filter(Boolean).join('/');
}

export const emptyRecords = (): DrillRecords => ({ best: {}, recent: [], misses: {} });

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function parseResult(v: unknown): DrillResult | null {
  if (!isObj(v) || typeof v.key !== 'string' || !isNum(v.score) || !isNum(v.at) || v.score < 0 || v.score > 100) return null;
  return { key: v.key, score: v.score, at: v.at, ...(isNum(v.avgMs) && v.avgMs >= 0 ? { avgMs: v.avgMs } : {}) };
}

/** 讀存下的紀錄；壞掉的部分丟掉，其他留著 */
export function parseRecords(raw: string | null | undefined): DrillRecords {
  const out = emptyRecords();
  let v: unknown;
  try {
    v = raw ? JSON.parse(raw) : null;
  } catch {
    return out;
  }
  if (!isObj(v)) return out;
  if (isObj(v.best)) {
    for (const [k, b] of Object.entries(v.best)) {
      const r = parseResult(b);
      if (r && r.key === k) out.best[k] = r;
    }
  }
  if (Array.isArray(v.recent)) out.recent = v.recent.map(parseResult).filter((r): r is DrillResult => r !== null).slice(0, RECENT_MAX);
  if (isObj(v.misses)) {
    for (const [k, m] of Object.entries(v.misses)) if (isObj(m)) out.misses[k] = capMisses(m);
  }
  return out;
}

function capMisses(m: Record<string, unknown>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(m)
      .filter((e): e is [string, number] => isNum(e[1]) && e[1] > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, MISS_ITEMS_MAX)
      .map(([id, n]) => [id, Math.min(MISS_MAX, n)]),
  );
}

/** a 比 b 好：分數高；分數一樣時平均時間短 */
export function isBetter(a: DrillResult, b: DrillResult | undefined): boolean {
  if (!b) return true;
  if (a.score !== b.score) return a.score > b.score;
  return a.avgMs !== undefined && b.avgMs !== undefined && a.avgMs < b.avgMs;
}

/** 加一次成績。newBest：這次是不是新的最佳（第一次練不算「破紀錄」，用 previous 判斷） */
export function addResult(rec: DrillRecords, r: DrillResult): { records: DrillRecords; newBest: boolean; previous: DrillResult | undefined } {
  const previous = rec.best[r.key];
  const newBest = isBetter(r, previous);
  let best = newBest ? { ...rec.best, [r.key]: r } : rec.best;
  const keys = Object.keys(best);
  if (keys.length > BEST_MAX) {
    const keep = keys.sort((a, b) => best[b].at - best[a].at).slice(0, BEST_MAX);
    best = Object.fromEntries(keep.map((k) => [k, best[k]]));
  }
  return { records: { ...rec, best, recent: [r, ...rec.recent].slice(0, RECENT_MAX) }, newBest, previous };
}

/** 換掉某一級「還不熟的題」；都熟了就整筆拿掉 */
export function setMisses(rec: DrillRecords, key: string, m: MissMap): DrillRecords {
  const misses = { ...rec.misses };
  const capped = capMisses(m);
  if (Object.keys(capped).length) misses[key] = capped;
  else delete misses[key];
  return { ...rec, misses };
}
