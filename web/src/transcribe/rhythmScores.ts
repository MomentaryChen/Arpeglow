/**
 * 鋼琴跟彈「節奏」模式的成績：v1 只存在這台裝置的瀏覽器（localStorage），不上傳。
 * 伺服器的練習分數（/api/practice）是等待模式的「正確率」，欄位（彈對的音、錯音、一次就彈對的組數）
 * 跟節奏模式的準 / 早 / 晚 / 漏彈對不上，混進去會把兩種成績算在一起，所以分開放。
 */
import { parseRhythmLevel, type RhythmLevel, type RhythmStats } from '@arpeglow/midi-core/rhythm';

export const RHYTHM_SCORES_KEY = 'yt2midi.pianoRhythmScores';
/** 最多留幾筆，超過時最舊的先刪 */
export const MAX_RHYTHM_SCORES = 100;

export interface RhythmScore {
  /** 這一輪的 id（同一輪只記一次） */
  id: string;
  songKey: string;
  hand: 'both' | 'right' | 'left';
  /** 練的時候的速度 */
  rate: number;
  /** 判定的寬嚴。這個欄位加進來之前記的成績都是標準 */
  level: RhythmLevel;
  /** epoch ms */
  at: number;
  judged: number;
  onTime: number;
  early: number;
  late: number;
  missed: number;
  wrong: number;
  meanOffsetMs: number | null;
}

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

const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x);

export function loadRhythmScores(s: StorageLike | null = storage()): RhythmScore[] {
  try {
    const v = JSON.parse(s?.getItem(RHYTHM_SCORES_KEY) ?? '[]') as unknown;
    if (!Array.isArray(v)) return [];
    return v
      .filter(
      (r): r is RhythmScore =>
        !!r &&
        typeof r === 'object' &&
        typeof (r as RhythmScore).id === 'string' &&
        typeof (r as RhythmScore).songKey === 'string' &&
        ['both', 'right', 'left'].includes((r as RhythmScore).hand) &&
        ['rate', 'at', 'judged', 'onTime', 'early', 'late', 'missed', 'wrong'].every((k) => num((r as unknown as Record<string, unknown>)[k])),
      )
      .map((r) => ({ ...r, level: parseRhythmLevel(r.level) }));
  } catch {
    return [];
  }
}

export function scoreFrom(id: string, songKey: string, hand: RhythmScore['hand'], rate: number, level: RhythmLevel, s: RhythmStats, at = Date.now()): RhythmScore {
  return { id, songKey, hand, rate, level, at, judged: s.judged, onTime: s.onTime, early: s.early, late: s.late, missed: s.missed, wrong: s.wrong, meanOffsetMs: s.meanOffsetMs };
}

/** 記一筆（同一個 id 不重複記）。回傳記之前、同一首同一隻手同一個寬嚴等級的紀錄（最佳成績只跟同等級比） */
export function saveRhythmScore(score: RhythmScore, s: StorageLike | null = storage()): RhythmScore[] {
  const all = loadRhythmScores(s);
  const before = all.filter((r) => r.songKey === score.songKey && r.hand === score.hand && r.level === score.level && r.id !== score.id);
  if (score.judged > 0 && !all.some((r) => r.id === score.id)) {
    const next = [...all, score].slice(-MAX_RHYTHM_SCORES);
    try {
      s?.setItem(RHYTHM_SCORES_KEY, JSON.stringify(next));
    } catch {
      /* 存不下就算了 */
    }
  }
  return before;
}

/** 準時率（0–1）；沒判任何一組是 null */
export const onTimeRate = (r: Pick<RhythmScore, 'judged' | 'onTime'>) => (r.judged ? r.onTime / r.judged : null);

/** 最好的準時率 */
export function bestRate(list: RhythmScore[]): number | null {
  let best: number | null = null;
  for (const r of list) {
    const x = onTimeRate(r);
    if (x !== null && (best === null || x > best)) best = x;
  }
  return best;
}
