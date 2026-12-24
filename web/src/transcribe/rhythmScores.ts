/**
 * 跟彈「節奏」模式的成績（鋼琴，以及用麥克風練的吉他、烏克麗麗）：存在瀏覽器（localStorage）。沒登入時只在這台裝置上；
 * 登入後也會私人同步到帳號（collection rhythmScore，docs/account-sync-design.md §7）。
 * 伺服器的練習分數（/api/practice）是等待模式的「正確率」，欄位（彈對的音、錯音、一次就彈對的組數）
 * 跟節奏模式的準 / 早 / 晚 / 漏彈對不上，混進去會把兩種成績算在一起，所以分開放。
 */
import { parseRhythmLevel, type RhythmLevel, type RhythmStats } from '@arpeglow/midi-core/rhythm';
import { noteLocalWrite } from '../sync/hooks';

export const RHYTHM_SCORES_KEY = 'yt2midi.pianoRhythmScores';
/** 每一把琴最多留幾筆（鋼琴、吉他、烏克麗麗各自算），超過時那把琴最舊的先刪 */
export const MAX_RHYTHM_SCORES = 100;

/**
 * 每一把琴只留最近 max 筆，順序不變（陣列是舊到新）。
 * 上限分開算：鋼琴練得多，也不會把吉他、烏克麗麗的成績擠掉。沒有樂器標記的舊成績由 instOf 決定算哪一把（節奏成績算鋼琴）。
 */
export function capPerInstrument<T>(list: T[], max: number, instOf: (r: T) => string): T[] {
  const kept = new Map<string, number>();
  const out: T[] = [];
  for (let i = list.length - 1; i >= 0; i--) {
    const k = instOf(list[i]);
    const n = kept.get(k) ?? 0;
    if (n >= max) continue;
    kept.set(k, n + 1);
    out.push(list[i]);
  }
  return out.reverse();
}

export interface RhythmScore {
  /** 這一輪的 id（同一輪只記一次） */
  id: string;
  songKey: string;
  hand: 'both' | 'right' | 'left';
  /** 練的時候的速度 */
  rate: number;
  /** 判定的寬嚴。這個欄位加進來之前記的成績都是標準 */
  level: RhythmLevel;
  /** 練的樂器。沒有這個欄位的是鋼琴（吉他、烏克麗麗加進來之前記的） */
  instrument?: 'piano' | 'guitar' | 'ukulele';
  /** 吉他、烏克麗麗的練法（旋律／和弦／照原譜）；鋼琴沒有 */
  method?: 'melody' | 'chords' | 'original';
  /** 曲名（練習紀錄頁顯示用）。這個欄位加進來之前記的成績沒有 */
  title?: string;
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

function isRhythmScore(r: unknown): r is RhythmScore {
  return (
    !!r &&
    typeof r === 'object' &&
    typeof (r as RhythmScore).id === 'string' &&
    typeof (r as RhythmScore).songKey === 'string' &&
    ['both', 'right', 'left'].includes((r as RhythmScore).hand) &&
    ['rate', 'at', 'judged', 'onTime', 'early', 'late', 'missed', 'wrong'].every((k) => num((r as unknown as Record<string, unknown>)[k])) &&
    [undefined, 'piano', 'guitar', 'ukulele'].includes((r as RhythmScore).instrument) &&
    [undefined, 'melody', 'chords', 'original'].includes((r as RhythmScore).method) &&
    ((r as RhythmScore).title === undefined || typeof (r as RhythmScore).title === 'string')
  );
}

export function loadRhythmScores(s: StorageLike | null = storage()): RhythmScore[] {
  try {
    const v = JSON.parse(s?.getItem(RHYTHM_SCORES_KEY) ?? '[]') as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter(isRhythmScore).map((r) => ({ ...r, level: parseRhythmLevel(r.level) }));
  } catch {
    return [];
  }
}

/** 曲名最多記幾個字（太長的檔名截掉） */
export const MAX_TITLE = 120;

/** 吉他、烏克麗麗：哪一把琴、哪一種練法。鋼琴不給（舊的紀錄格式） */
export interface StringPart {
  instrument: 'guitar' | 'ukulele';
  method: 'melody' | 'chords' | 'original';
}

export function scoreFrom(
  id: string,
  songKey: string,
  hand: RhythmScore['hand'],
  rate: number,
  level: RhythmLevel,
  s: RhythmStats,
  at = Date.now(),
  part: StringPart | null = null,
  title?: string,
): RhythmScore {
  const base: RhythmScore = { id, songKey, hand, rate, level, at, judged: s.judged, onTime: s.onTime, early: s.early, late: s.late, missed: s.missed, wrong: s.wrong, meanOffsetMs: s.meanOffsetMs };
  const t = title?.trim().slice(0, MAX_TITLE);
  const named = t ? { ...base, title: t } : base;
  return part ? { ...named, instrument: part.instrument, method: part.method } : named;
}

/** 同一種練法：鋼琴看手，吉他、烏克麗麗看琴與練法（彼此、跟鋼琴都不混在一起） */
const samePart = (a: RhythmScore, b: RhythmScore) =>
  (a.instrument ?? 'piano') === (b.instrument ?? 'piano') && a.method === b.method && a.hand === b.hand;

/** 記一筆（同一個 id 不重複記）。回傳記之前、同一首同一種練法（鋼琴是同一隻手）同一個寬嚴等級的紀錄（最佳成績只跟同等級比） */
export function saveRhythmScore(score: RhythmScore, s: StorageLike | null = storage()): RhythmScore[] {
  const all = loadRhythmScores(s);
  const before = all.filter((r) => r.songKey === score.songKey && samePart(r, score) && r.level === score.level && r.id !== score.id);
  if (score.judged > 0 && !all.some((r) => r.id === score.id)) {
    const next = capPerInstrument([...all, score], MAX_RHYTHM_SCORES, scoreInstrument);
    try {
      if (s) {
        s.setItem(RHYTHM_SCORES_KEY, JSON.stringify(next));
        noteLocalWrite('rhythmScore', score.id, 'put');
      }
    } catch {
      /* 存不下就算了 */
    }
  }
  return before;
}

// ---------- 同步用（sync/adapters.ts）：直接寫，不排進同步佇列 ----------

/**
 * 存一筆雲端來的（同一個 id 換掉）。依練的時間排，每一把琴留最新的；
 * 比較舊的只丟雲端已經有的（inCloud）。形狀不對的略過
 */
export function putSyncedRhythmScore(raw: unknown, inCloud: ReadonlySet<string>, s: StorageLike | null = storage()) {
  if (!isRhythmScore(raw)) return;
  const all = [...loadRhythmScores(s).filter((r) => r.id !== raw.id), raw].sort((a, b) => a.at - b.at);
  const newest = new Set(capPerInstrument(all, MAX_RHYTHM_SCORES, scoreInstrument));
  const kept = all.filter((r) => newest.has(r) || (r.id !== raw.id && !inCloud.has(r.id)));
  s?.setItem(RHYTHM_SCORES_KEY, JSON.stringify(kept));
}

export function removeSyncedRhythmScore(id: string, s: StorageLike | null = storage()) {
  s?.setItem(RHYTHM_SCORES_KEY, JSON.stringify(loadRhythmScores(s).filter((r) => r.id !== id)));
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

// ---------- 練習紀錄頁（/practice）用 ----------

export type ScoreInstrument = NonNullable<RhythmScore['instrument']>;

/** 這筆成績是哪一把琴練的：沒有標記的是鋼琴（吉他、烏克麗麗加進來之前只有鋼琴會記） */
export const scoreInstrument = (r: Pick<RhythmScore, 'instrument'>): ScoreInstrument => r.instrument ?? 'piano';

/** 只留這一把琴的成績（鋼琴、吉他、烏克麗麗彼此不混） */
export const scoresFor = (list: RhythmScore[], inst: ScoreInstrument) => list.filter((r) => scoreInstrument(r) === inst);

/** 一首曲子 × 一種練法（鋼琴是手）的成績摘要 */
export interface RhythmGroup {
  songKey: string;
  /** 最近一筆有記到的曲名；都沒有是 null */
  title: string | null;
  /** 吉他、烏克麗麗的練法；鋼琴沒有 */
  method: RhythmScore['method'] | null;
  hand: RhythmScore['hand'];
  /** 練了幾輪 */
  count: number;
  /** 最好的一輪（準時率最高，同分取較新的）；判定寬嚴不同的成績不好比，畫面要跟著標等級 */
  best: RhythmScore;
  /** 最近一輪 */
  latest: RhythmScore;
  /** 新到舊 */
  runs: RhythmScore[];
}

/** 照曲子與練法分組，最近練過的在前 */
export function groupRhythmScores(list: RhythmScore[]): RhythmGroup[] {
  const map = new Map<string, RhythmScore[]>();
  for (const r of list) {
    const k = `${scoreInstrument(r)}|${r.songKey}|${r.method ?? ''}|${r.method ? 'both' : r.hand}`;
    const arr = map.get(k);
    if (arr) arr.push(r);
    else map.set(k, [r]);
  }
  const groups: RhythmGroup[] = [];
  for (const arr of map.values()) {
    const runs = [...arr].sort((a, b) => b.at - a.at);
    let best = runs[0];
    for (const r of runs) if ((onTimeRate(r) ?? -1) > (onTimeRate(best) ?? -1)) best = r;
    groups.push({
      songKey: runs[0].songKey,
      title: runs.find((r) => r.title)?.title ?? null,
      method: runs[0].method ?? null,
      hand: runs[0].method ? 'both' : runs[0].hand,
      count: runs.length,
      best,
      latest: runs[0],
      runs,
    });
  }
  return groups.sort((a, b) => b.latest.at - a.latest.at);
}
