/**
 * 小練習「打拍子」：出節奏型、換成要拍的時間、把判定收成分數。判定本身用 rhythm.ts 的 RhythmPractice。
 *
 * 位置的單位是 q（十六分音符 = 1，一拍 4 q），全部是 4/4。
 * - 鋼琴：兩小節的音符與休止符，看譜拍。
 * - 吉他、烏克麗麗：一小節的刷法，手一直上下擺（拍點往下、反拍往上），有箭頭的才刷到弦；一小節重複四次，像伴奏一樣。
 *   烏克麗麗多一級「切音」（chuck）：第 2、4 拍用手掌悶住弦。
 */
import type { Rng } from './drillQuiz';
import type { Step } from './practice';
import type { RhythmStats } from './rhythm';

export type TapInstrument = 'piano' | 'guitar' | 'ukulele';
/** D 下刷、U 上刷、X 切音 */
export type DrillStroke = 'D' | 'U' | 'X';

export const Q_PER_BAR = 16;
export const BEATS_PER_BAR = 4;

export interface TapFigure {
  q: number;
  dur: number;
  rest: boolean;
}

export interface TapPattern {
  bars: number;
  /** 要拍的位置，由前到後 */
  hits: { q: number; stroke?: DrillStroke }[];
  /** 鋼琴：音符與休止符（弦樂器是空的） */
  figures: TapFigure[];
  /** 弦樂器：每拍幾格，與每一格的刷法（'-' = 手擺過去、不碰弦） */
  perBeat: number;
  strokes: (DrillStroke | '-')[];
}

export interface TapLevel {
  id: string;
  label: string;
  detail: string;
  bpm: number;
  /**
   * 積木。鋼琴寫長度（q），負的是休止；弦樂器寫一拍的刷法。
   * focus = 這一級要練的東西，每個節奏型一定有
   */
  cells: readonly { notes?: readonly number[]; strum?: string; focus?: boolean; beats?: readonly number[] }[];
  perBeat?: number;
  /** 第一題固定的節奏型（這一級最有代表性的刷法） */
  first?: string;
}

export const TAP_LEVELS: Readonly<Record<TapInstrument, readonly TapLevel[]>> = {
  piano: [
    { id: 'quarters', label: '四分音符', detail: '四分與二分音符', bpm: 80, cells: [{ notes: [4] }, { notes: [4], focus: true }, { notes: [8] }] },
    { id: 'eighths', label: '八分音符', detail: '一拍兩下', bpm: 80, cells: [{ notes: [4] }, { notes: [2, 2], focus: true }] },
    {
      id: 'rests',
      label: '休止符',
      detail: '四分與八分休止',
      bpm: 80,
      cells: [{ notes: [4] }, { notes: [2, 2] }, { notes: [-4], focus: true }, { notes: [2, -2], focus: true }, { notes: [-2, 2], focus: true }],
    },
    {
      id: 'syncopation',
      label: '切分與附點',
      detail: '重音落在反拍',
      bpm: 76,
      cells: [{ notes: [4] }, { notes: [2, 2] }, { notes: [2, 4, 2], focus: true }, { notes: [6, 2], focus: true }],
    },
    {
      id: 'sixteenths',
      label: '十六分音符',
      detail: '一拍四下',
      bpm: 66,
      cells: [{ notes: [4] }, { notes: [2, 2] }, { notes: [1, 1, 1, 1], focus: true }, { notes: [2, 1, 1], focus: true }, { notes: [1, 1, 2], focus: true }, { notes: [3, 1], focus: true }],
    },
  ],
  guitar: [
    { id: 'quarters', label: '每拍下刷', detail: '跟著拍子往下刷，有時讓和弦多響一拍', bpm: 80, perBeat: 1, first: 'DDDD', cells: [{ strum: 'D', focus: true }, { strum: 'D' }, { strum: '-' }] },
    { id: 'eighths', label: '上下刷', detail: '反拍往上刷', bpm: 80, perBeat: 2, first: 'D-DUD-DU', cells: [{ strum: 'D-' }, { strum: 'DU', focus: true }] },
    { id: 'rests', label: '空一拍', detail: '有一拍不刷，手照樣擺', bpm: 80, perBeat: 2, first: 'D-DU--DU', cells: [{ strum: 'D-' }, { strum: 'DU' }, { strum: '--', focus: true }] },
    { id: 'syncopation', label: '民謠刷法', detail: '第 3 拍往下空刷，只有往上刷到弦', bpm: 80, perBeat: 2, first: 'D-DU-UDU', cells: [{ strum: 'D-' }, { strum: 'DU' }, { strum: '-U', focus: true }] },
    {
      id: 'sixteenths',
      label: '十六分刷法',
      detail: '一拍上下兩次',
      bpm: 60,
      perBeat: 4,
      first: 'D---D-DUD---D-DU',
      cells: [{ strum: 'D---' }, { strum: 'D-D-' }, { strum: 'D-DU', focus: true }, { strum: 'DUD-', focus: true }, { strum: 'DUDU', focus: true }],
    },
  ],
  ukulele: [
    { id: 'quarters', label: '每拍下刷', detail: '用食指跟著拍子往下刷', bpm: 84, perBeat: 1, first: 'DDDD', cells: [{ strum: 'D', focus: true }, { strum: 'D' }, { strum: '-' }] },
    { id: 'eighths', label: '上下刷', detail: '反拍往上刷', bpm: 84, perBeat: 2, first: 'DUDUDUDU', cells: [{ strum: 'D-' }, { strum: 'DU', focus: true }] },
    { id: 'syncopation', label: '島嶼刷法', detail: '下、下上、上下上：邊彈邊唱最常用', bpm: 84, perBeat: 2, first: 'D-DU-UDU', cells: [{ strum: 'D-' }, { strum: 'DU' }, { strum: '-U', focus: true }] },
    {
      id: 'chuck',
      label: '切音',
      detail: '第 2、4 拍用手掌悶住弦，刷出「嚓」',
      bpm: 80,
      perBeat: 2,
      first: 'D-XUD-XU',
      cells: [{ strum: 'D-', beats: [0, 2] }, { strum: 'DU', beats: [0, 2] }, { strum: 'X-', beats: [1, 3], focus: true }, { strum: 'XU', beats: [1, 3], focus: true }],
    },
    { id: 'rests', label: '空一拍', detail: '有一拍不刷，留給歌聲', bpm: 84, perBeat: 2, first: 'D-DUD---', cells: [{ strum: 'D-' }, { strum: 'DU' }, { strum: '--', focus: true }] },
    { id: 'sixteenths', label: '十六分刷法', detail: '慢歌裡一拍上下兩次', bpm: 60, perBeat: 4, first: 'D---D-DUD---D-DU', cells: [{ strum: 'D---' }, { strum: 'D-D-' }, { strum: 'D-DU', focus: true }, { strum: 'DUDU', focus: true }] },
  ],
};

/** 一輪幾題、每一題重複幾次：預備拍加起來約兩分鐘 */
export const TAP_ROUNDS = 6;
export const TAP_REPEATS: Readonly<Record<TapInstrument, number>> = { piano: 2, guitar: 4, ukulele: 4 };

/** 'D-DU-UDU' → 一小節的刷法 */
export function strumTapPattern(steps: string, perBeat: number): TapPattern {
  const strokes = steps.split('') as TapPattern['strokes'];
  const cell = 4 / perBeat;
  const hits = strokes.flatMap((s, i) => (s === '-' ? [] : [{ q: i * cell, stroke: s }]));
  return { bars: 1, hits, figures: [], perBeat, strokes };
}

function pick<T>(xs: readonly T[], rng: Rng): T {
  return xs[Math.min(xs.length - 1, Math.floor(rng() * xs.length))];
}

function tryPiano(level: TapLevel, rng: Rng): { pattern: TapPattern; focus: number } {
  const figures: TapFigure[] = [];
  let focus = 0;
  for (let q = 0; q < 2 * Q_PER_BAR; ) {
    const fits = level.cells.filter((c) => {
      const len = c.notes!.reduce((a, n) => a + Math.abs(n), 0);
      // 兩拍長的積木只從第 1、3 拍開始，不跨過小節中間，譜才好讀；第一個一定是音，不是休止
      return q % Math.max(4, len) === 0 && (q > 0 || c.notes![0] > 0);
    });
    const cell = pick(fits, rng);
    if (cell.focus) focus++;
    for (const n of cell.notes!) {
      figures.push({ q, dur: Math.abs(n), rest: n < 0 });
      q += Math.abs(n);
    }
  }
  const hits = figures.filter((f) => !f.rest).map((f) => ({ q: f.q }));
  return { pattern: { bars: 2, hits, figures, perBeat: 0, strokes: [] }, focus };
}

function tryStrum(level: TapLevel, rng: Rng): { pattern: TapPattern; focus: number } {
  let steps = '';
  let focus = 0;
  for (let b = 0; b < BEATS_PER_BAR; b++) {
    const fits = level.cells.filter((c) => (!c.beats || c.beats.includes(b)) && (b > 0 || c.strum![0] !== '-'));
    const cell = pick(fits, rng);
    if (cell.focus) focus++;
    steps += cell.strum;
  }
  return { pattern: strumTapPattern(steps, level.perBeat!), focus };
}

/** 一樣的節奏型就是同一個字串 */
export const patternKey = (p: TapPattern) => (p.strokes.length ? p.strokes.join('') : p.figures.map((f) => (f.rest ? -f.dur : f.dur)).join(','));

/** 一輪的節奏型：第一題是代表性的那個（有的話），前後兩題不一樣，每一題都有這一級要練的東西 */
export function tapPatterns(instrument: TapInstrument, level: TapLevel, rng: Rng, rounds = TAP_ROUNDS): TapPattern[] {
  const out: TapPattern[] = [];
  const min = instrument === 'piano' ? 2 : 1;
  while (out.length < rounds) {
    if (!out.length && level.first) {
      out.push(strumTapPattern(level.first, level.perBeat!));
      continue;
    }
    const last = out.length ? patternKey(out[out.length - 1]) : '';
    let best: TapPattern | null = null;
    for (let i = 0; i < 60; i++) {
      const t = instrument === 'piano' ? tryPiano(level, rng) : tryStrum(level, rng);
      if (patternKey(t.pattern) === last) continue;
      best = t.pattern;
      if (t.focus >= min && t.pattern.hits.length >= 3) break;
    }
    out.push(best!);
  }
  return out;
}

/** 判定用的「音高」：每一下都是同一個，拍的人不用管音 */
export const TAP_PITCH = 60;

/** 節奏型重複 repeats 次 → RhythmPractice 的 steps（秒，第一小節從 0 開始） */
export function tapSteps(p: TapPattern, bpm: number, repeats: number): Step[] {
  const sec = 60 / bpm / 4;
  const len = p.bars * Q_PER_BAR;
  return Array.from({ length: repeats }, (_, r) =>
    p.hits.map((h) => {
      const time = (r * len + h.q) * sec;
      return { time, waitAt: time, pitches: [TAP_PITCH] };
    }),
  ).flat();
}

/** 整題（不含預備拍）幾秒 */
export const tapLengthSec = (p: TapPattern, bpm: number, repeats: number) => (p.bars * BEATS_PER_BAR * repeats * 60) / bpm;

export interface TapSummary {
  /** 0–100 的整數：準 ÷（要拍的 + 多拍的） */
  score: number;
  total: number;
  onTime: number;
  early: number;
  late: number;
  missed: number;
  extra: number;
  /** 平均差多少（ms，正的是晚）；一下都沒拍到是 null */
  meanOffsetMs: number | null;
}

/** 幾題的判定加起來 */
export function summarizeTaps(rounds: readonly RhythmStats[]): TapSummary {
  const s = { total: 0, onTime: 0, early: 0, late: 0, missed: 0, extra: 0 };
  let sum = 0;
  let played = 0;
  for (const r of rounds) {
    s.total += r.judged;
    s.onTime += r.onTime;
    s.early += r.early;
    s.late += r.late;
    s.missed += r.missed;
    s.extra += r.wrong;
    const n = r.judged - r.missed;
    if (r.meanOffsetMs !== null) sum += r.meanOffsetMs * n;
    played += n;
  }
  const den = s.total + s.extra;
  return { ...s, score: den ? Math.round((s.onTime / den) * 100) : 0, meanOffsetMs: played ? Math.round(sum / played) : null };
}

/** 練完要說的一句話是哪一種 */
export type TapAdvice = 'good' | 'missed' | 'extra' | 'early' | 'late' | 'uneven';

export function tapAdvice(s: TapSummary): TapAdvice {
  if (s.score >= 90) return 'good';
  const off = s.early + s.late;
  if (s.missed >= Math.max(off, s.extra)) return 'missed';
  if (s.extra > off) return 'extra';
  if (s.early >= 2 * s.late) return 'early';
  if (s.late >= 2 * s.early) return 'late';
  return 'uneven';
}
