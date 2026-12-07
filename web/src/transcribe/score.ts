import type { Note } from './engine';
import { secToBeat, type Timing } from './timing';

/**
 * 把音符（秒）整理成可以印成樂譜的結構：量化到十六分音符、分高低音譜、切小節、補休止符、
 * 把長度拆成寫得出來的音符值（跨小節或拆開的地方用連結線）。
 *
 * 單位：q = 一個十六分音符（四分音符 = 4q）。
 * 每個譜表只有一個聲部：同時開始的音合成和弦，和弦長度到下一個和弦開始為止。
 * 這是簡化（真正的鋼琴譜常有多聲部），但對大多數 MIDI 讀起來夠用。
 */

export const Q_PER_BEAT = 4;

/** 寫得出來的長度（q）→ VexFlow 的 duration 與附點數 */
export const DURATIONS: Record<number, { code: string; dots: number }> = {
  16: { code: 'w', dots: 0 },
  12: { code: 'h', dots: 1 },
  8: { code: 'h', dots: 0 },
  6: { code: 'q', dots: 1 },
  4: { code: 'q', dots: 0 },
  3: { code: '8', dots: 1 },
  2: { code: '8', dots: 0 },
  1: { code: '16', dots: 0 },
};
const SIZES = [16, 12, 8, 6, 4, 3, 2, 1];

export interface ScoreEvent {
  /** 從曲首算起的開始位置（q） */
  start: number;
  /** 長度（q），一定是 DURATIONS 裡的值；整小節休止符例外，是小節長度 */
  dur: number;
  /** MIDI 音高；空陣列 = 休止符 */
  pitches: number[];
  /** 和下一個事件用連結線連起來（同一個音被拆開） */
  tie: boolean;
  /** 整小節休止符 */
  wholeRest?: boolean;
}

export interface Measure {
  index: number;
  start: number;
  length: number;
  num: number;
  den: number;
  /** 拍號和前一小節不同（或第一小節），要印出來 */
  showMeter: boolean;
  treble: ScoreEvent[];
  bass: ScoreEvent[];
}

interface Chord {
  start: number;
  end: number;
  pitches: number[];
}

/** 中央 C 以上放高音譜 */
export const SPLIT_PITCH = 60;

/**
 * 把一個音（秒）量化到十六分音符格（q），樂譜顯示（buildScore）與 MIDI 的量化匯出共用同一套規則：
 * 開始點取最近的十六分音符；結束點方面，MIDI 的音通常比譜上寫的短一點點，
 * 八分音符以上的音對齊到八分音符，不然會拆出一堆十六分音符的尾巴。長度至少一個十六分音符。
 */
export function quantizeNote(n: Pick<Note, 'start' | 'duration'>, timing: Timing): { start: number; end: number } {
  const qf = (sec: number) => secToBeat(timing, sec) * Q_PER_BEAT;
  const start = Math.round(qf(n.start));
  const raw = qf(n.start + n.duration);
  const end = raw - start >= 1.5 ? Math.round(raw / 2) * 2 : Math.round(raw);
  return { start, end: Math.max(start + 1, end) };
}

export function buildScore(notes: Note[], timing: Timing): Measure[] {
  const staves: Record<'treble' | 'bass', Note[]> = { treble: [], bass: [] };
  for (const n of notes) staves[n.pitch >= SPLIT_PITCH ? 'treble' : 'bass'].push(n);

  let lastQ = 0;
  const chordsOf = (list: Note[]): Chord[] => {
    const byStart = new Map<number, Chord>();
    for (const n of list) {
      const { start: s, end: e } = quantizeNote(n, timing);
      const c = byStart.get(s);
      if (c) {
        if (!c.pitches.includes(n.pitch)) c.pitches.push(n.pitch);
        c.end = Math.max(c.end, e);
      } else byStart.set(s, { start: s, end: e, pitches: [n.pitch] });
    }
    const chords = [...byStart.values()].sort((a, b) => a.start - b.start);
    for (let i = 0; i < chords.length; i++) {
      if (i + 1 < chords.length) {
        const next = chords[i + 1].start;
        // 斷奏造成的小空隙（一個十六分音符以內）補起來，不要印一堆小休止符
        if (next - chords[i].end <= 1 && chords[i].end - chords[i].start >= 2) chords[i].end = next;
        chords[i].end = Math.min(chords[i].end, next);
      }
      chords[i].pitches.sort((a, b) => a - b);
      lastQ = Math.max(lastQ, chords[i].end);
    }
    return chords;
  };
  const treble = chordsOf(staves.treble);
  const bass = chordsOf(staves.bass);

  // 小節：依拍號切，最後一個音所在的小節為止
  const measures: Measure[] = [];
  let pos = 0;
  let prev = '';
  const meterQ = timing.meters.map((m) => ({ ...m, q: Math.round(m.beat * Q_PER_BEAT) }));
  while (pos < Math.max(lastQ, 1)) {
    let m = meterQ[0];
    for (const x of meterQ) if (x.q <= pos) m = x;
    const length = Math.max(1, Math.round((m.num * 4 * Q_PER_BEAT) / m.den));
    const sig = `${m.num}/${m.den}`;
    measures.push({ index: measures.length, start: pos, length, num: m.num, den: m.den, showMeter: sig !== prev, treble: [], bass: [] });
    prev = sig;
    pos += length;
  }

  for (const [key, chords] of [['treble', treble], ['bass', bass]] as const) {
    let ci = 0;
    for (const m of measures) {
      const end = m.start + m.length;
      const out: ScoreEvent[] = [];
      let cur = m.start;
      while (ci < chords.length && chords[ci].end <= m.start) ci++;
      for (let i = ci; i < chords.length && chords[i].start < end; i++) {
        const c = chords[i];
        const s = Math.max(c.start, m.start);
        if (s > cur) pushPieces(out, m.start, cur, s, [], false);
        const e = Math.min(c.end, end);
        // 這個和弦延續到下一小節：最後一段也要連結線
        pushPieces(out, m.start, s, e, c.pitches, c.end > end);
        cur = e;
      }
      if (cur < end) pushPieces(out, m.start, cur, end, [], false);
      if (out.every((e) => e.pitches.length === 0)) {
        m[key] = [{ start: m.start, dur: m.length, pitches: [], tie: false, wholeRest: true }];
      } else m[key] = out;
    }
  }
  return measures;
}

/**
 * 把 [from, to) 拆成寫得出來的音符值，盡量對齊拍點（長的音從拍點開始，比較好讀）。
 * pitches 非空時，拆開的每段之間加連結線；tieLast 表示最後一段也要連到下一小節。
 */
function pushPieces(out: ScoreEvent[], measureStart: number, from: number, to: number, pitches: number[], tieLast: boolean) {
  let p = from;
  while (p < to) {
    const rel = p - measureStart;
    const left = to - p;
    // 四分音符以上從拍點開始、八分音符從半拍開始，十六分音符不限
    const size = SIZES.find((v) => v <= left && rel % (v >= 4 ? 4 : v >= 2 ? 2 : 1) === 0) ?? 1;
    p += size;
    out.push({ start: p - size, dur: size, pitches, tie: pitches.length > 0 && (p < to || tieLast) });
  }
}
