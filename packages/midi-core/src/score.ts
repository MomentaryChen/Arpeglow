import type { Note } from './note';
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

/**
 * 分左右手（低音譜 / 高音譜）。不用固定的中央 C 切：左手的和弦常常跨過中央 C，
 * 硬切會把它們塞進高音譜、和旋律黏成一串長符桿的和弦。
 *
 * 同時按下的音為一組，每組從低到高切一刀（低的給左手）。切在哪裡看代價：
 * 每個音離該手「最近彈的音域」（指數移動平均）和「上一組最接近的音」多遠、一隻手的跨度超過 14 個半音、
 * 太高的音給左手或太低的音給右手、切在靠得很近的兩個音之間（自然的切點是最大的間隙）。
 * 跑兩遍：第二遍的起始音域用第一遍分出來的結果，曲子開頭才不會因為還不知道音域而切錯。
 *
 * 音符有 hand（MIDI 檔的分軌看得出左右手，見 trackHands.ts）就照它，不猜。只有一部分音有 hand 時，
 * 沒有的照上面的方法猜，但有 hand 的音會算進那隻手的音域與跨度，猜的時候才知道兩手在哪裡
 * （高於 72 不猜左手、低於 48 不猜右手的偏好還在）。
 */
export function splitHands(notes: Note[]): { treble: Note[]; bass: Note[] } {
  const sorted = [...notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch);
  const mean = (xs: number[], fallback: number) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : fallback);
  const low = (n: Note) => (n.hand ? n.hand === 'left' : n.pitch < 60);
  const first = splitPass(sorted, mean(sorted.filter(low).map((n) => n.pitch), 48), mean(sorted.filter((n) => !low(n)).map((n) => n.pitch), 72));
  return splitPass(sorted, mean(first.bass.map((n) => n.pitch), 48), mean(first.treble.map((n) => n.pitch), 72));
}

function splitPass(sorted: Note[], cL: number, cR: number): { treble: Note[]; bass: Note[] } {
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const hand = { l: { c: cL, last: [] as number[] }, r: { c: cR, last: [] as number[] } };
  const treble: Note[] = [];
  const bass: Note[] = [];

  const cost = (ps: number[], h: typeof hand.l, left: boolean) => {
    if (!ps.length) return 0;
    let s = 0;
    for (const p of ps) {
      s += Math.abs(p - h.c);
      // 和上一組接近（級進）的音比較可能是同一隻手；跳太遠就不再多算
      if (h.last.length) s += 0.5 * Math.min(7, ...h.last.map((x) => Math.abs(p - x)));
      if (left ? p > 72 : p < 48) s += 100;
    }
    const span = ps[ps.length - 1] - ps[0];
    if (span > 14) s += (span - 14) * 4;
    return s;
  };

  for (let i = 0; i < sorted.length; ) {
    let j = i + 1;
    while (j < sorted.length && sorted[j].start - sorted[i].start < 0.035) j++;
    // 轉譜結果同一個和弦的音不會剛好同時開始，組內要重新依音高排序
    const group = sorted.slice(i, j).sort((a, b) => a.pitch - b.pitch);
    // 已經知道是哪隻手的音不動，只替其他的音找切點
    const free = group.filter((n) => !n.hand);
    const ps = free.map((n) => n.pitch);
    const fixedL = group.filter((n) => n.hand === 'left').map((n) => n.pitch);
    const fixedR = group.filter((n) => n.hand === 'right').map((n) => n.pitch);
    const together = (fixed: number[], cut: number[]) => (fixed.length ? [...fixed, ...cut].sort((a, b) => a - b) : cut);
    let bestK = 0;
    let best = Infinity;
    for (let k = 0; k <= ps.length; k++) {
      let c = cost(together(fixedL, ps.slice(0, k)), hand.l, true) + cost(together(fixedR, ps.slice(k)), hand.r, false);
      if (k > 0 && k < ps.length) c += Math.max(0, 7 - (ps[k] - ps[k - 1])) * 1.5;
      if (c < best) [best, bestK] = [c, k];
    }
    const cutLeft = new Set(free.slice(0, bestK));
    for (const n of group) (n.hand === 'left' || cutLeft.has(n) ? bass : treble).push(n);
    for (const [h, part] of [[hand.l, together(fixedL, ps.slice(0, bestK))], [hand.r, together(fixedR, ps.slice(bestK))]] as const) {
      if (!part.length) continue;
      h.c = 0.7 * h.c + 0.3 * mean(part);
      h.last = part;
    }
    // 兩手的音域不要重疊在一起，不然之後每個音都會在兩手間跳
    if (hand.r.c - hand.l.c < 10) {
      const mid = (hand.r.c + hand.l.c) / 2;
      hand.l.c = mid - 5;
      hand.r.c = mid + 5;
    }
    i = j;
  }
  return { treble, bass };
}

/** 左手的音符（跟 splitHands 同一批物件）。瀑布上色用：整首先算一次，每格每個音只查表 */
export function leftHandNotes(notes: Note[]): ReadonlySet<Note> {
  return new Set(splitHands(notes).bass);
}

const LETTERS = ['c', 'd', 'e', 'f', 'g', 'a', 'b'];
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
/** 離主音的半音數 → 第幾級、升降：變化音用最常見的寫法（#1、b3、#4、#5、b7） */
const DEGREE_OF = [0, 0, 1, 2, 2, 3, 3, 4, 4, 5, 6, 6];

/**
 * 依調號決定一個音的寫法，回傳字母（0 = C … 6 = B）、升降（-2…2）和八度，
 * 例如 F 大調裡的 C# 寫成升 C（D 小調的導音），不是降 D。
 */
export function spell(pitch: number, fifths: number): { letter: number; acc: number; octave: number } {
  const tonicLetter = (((4 * fifths) % 7) + 7) % 7;
  const tonicPc = (((7 * fifths) % 12) + 12) % 12;
  const letter = (tonicLetter + DEGREE_OF[(pitch - tonicPc + 120) % 12]) % 7;
  const acc = ((((pitch % 12) - LETTER_PC[letter] + 18) % 12) + 12) % 12 - 6;
  return { letter, acc, octave: Math.floor((pitch - acc) / 12) - 1 };
}

/** VexFlow 的音名，例如 "c#/4"、"bb/3" */
export function vexKey(pitch: number, fifths: number): string {
  const { letter, acc, octave } = spell(pitch, fifths);
  return `${LETTERS[letter]}${acc > 0 ? '#'.repeat(acc) : 'b'.repeat(-acc)}/${octave}`;
}

/** 譜表上的高度（以「一級」為單位，C4 = 28），算譜線外要留多少空間用 */
export function staffStep(pitch: number, fifths: number): number {
  const { letter, octave } = spell(pitch, fifths);
  return octave * 7 + letter;
}

/**
 * 把一個音（秒）量化到十六分音符格（q），樂譜顯示（buildScore）與 MIDI 的量化匯出共用同一套規則：
 * 開始點取最近的十六分音符；結束點方面，MIDI 的音通常比譜上寫的短一點點，
 * 八分音符以上的音對齊到八分音符，不然會拆出一堆十六分音符的尾巴。長度至少一個十六分音符。
 */
export function quantizeNote(n: Pick<Note, 'start' | 'duration'>, timing: Timing): { start: number; end: number } {
  const qf = (sec: number) => secToBeat(timing, sec) * Q_PER_BEAT;
  // 猜出來的第一拍可能比第一個音晚一點點，不要算成負的
  const start = Math.max(0, Math.round(qf(n.start)));
  const raw = qf(n.start + n.duration);
  const end = raw - start >= 1.5 ? Math.round(raw / 2) * 2 : Math.round(raw);
  return { start, end: Math.max(start + 1, end) };
}

export function buildScore(notes: Note[], timing: Timing, opts: { oneStaff?: boolean } = {}): Measure[] {
  // oneStaff：吉他、烏克麗麗沒有左右手，全部放在 treble，bass 每小節只有整小節休止符
  const staves = opts.oneStaff ? { treble: notes, bass: [] } : splitHands(notes);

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
