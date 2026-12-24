/**
 * 彈完對照：記下這一輪實際彈的音（音高、歌曲時間、長度、力度）與踏板，練完後跟原曲的音對在一起，
 * 標出準 / 早了 / 晚了 / 漏彈 / 多彈。純計算，可在 Node 測試；只留在記憶體，不存、不上傳。
 *
 * 顏色跟成績卡一致：不重算判定，直接讀練習引擎的結果。
 * - 節奏模式：原曲的音照那一組的結果（RhythmPractice.result），那個音高沒彈到就是漏彈；
 *   你彈的音照它配到的那一組（playedIn 裡有這個音高、時間最近、還沒被別的按鍵配走的那一組）。
 * - 顏色是一組的判定（彈到的音平均差多少），不是每個音各自的早晚。
 * - 等待模式：播放會停下來等，沒有早晚可言，彈對的音一律是「彈對」（hit）。
 * - 按到附近沒有的音（引擎回 wrong）是多彈；只屬於另一隻手、重複按（ignored）不算錯，標成不判（other）。
 */
import type { Note } from './note';
import type { Practice, PressResult, Step } from './practice';
import { pedalSpans, type PedalEvent, type PedalSpan } from './recording';
import { RhythmPractice, type TimingVerdict } from './rhythm';

/** onTime / early / late / missed：節奏模式；hit：等待模式彈對；extra：多彈（錯音）；other：不判 */
export type CompareVerdict = TimingVerdict | 'hit' | 'extra' | 'other';

/** 這一輪彈的一個音（歌曲時間，已減掉延遲） */
export interface TakeNote {
  pitch: number;
  start: number;
  duration: number;
  /** 0–1 */
  velocity: number;
  /** 引擎怎麼看這一下 */
  kind: PressResult;
}

export interface Take {
  /** 哪一輪（PracticePanel 的 session id） */
  session: string;
  notes: readonly TakeNote[];
  pedal: readonly PedalEvent[];
  /** 這一輪每個音都是接上的琴送來的，力度是真的。有螢幕鍵盤、電腦鍵盤或麥克風的音就是 false（力度回饋不看，見 dynamics.ts） */
  touch: boolean;
}

/** 最多記這麼多個音；再多就不記（記憶體與畫圖都有上限） */
export const MAX_TAKE_NOTES = 4000;
/** 沒收到放開（例如練完時還按著）的音，畫成這個長度 */
const OPEN_NOTE_SEC = 0.25;
const MIN_NOTE_SEC = 0.05;

/**
 * 記錄一輪的彈奏。呼叫端每一下都帶這一輪的 session：換了（重新開始、拖進度、A–B 回到 A）就自動清空，
 * 不必在每個重來的地方各清一次。
 */
export class TakeRecorder {
  private sessionId = '';
  private list: TakeNote[] = [];
  private pedalList: PedalEvent[] = [];
  private touch = true;
  /** 還按著的鍵 → list 的索引、按下的真實時間（ms）與當時的速度 */
  private open = new Map<number, { i: number; ms: number; rate: number }>();

  private ensure(session: string) {
    if (session === this.sessionId) return;
    this.sessionId = session;
    this.list = [];
    this.pedalList = [];
    this.touch = true;
    this.open.clear();
  }

  /** 按下一個鍵。songSec：歌曲時間（已減掉延遲）；nowMs：真實時間，算不出放開的歌曲時間時用來估長度；touch：力度是琴送來的 */
  press(session: string, pitch: number, songSec: number, velocity: number, kind: PressResult, nowMs: number, rate = 1, touch = true) {
    this.ensure(session);
    if (!touch) this.touch = false;
    if (this.list.length >= MAX_TAKE_NOTES || !Number.isFinite(songSec)) return;
    this.closeOpen(pitch, songSec);
    this.open.set(pitch, { i: this.list.length, ms: nowMs, rate });
    this.list.push({ pitch, start: songSec, duration: OPEN_NOTE_SEC, velocity, kind });
  }

  /**
   * 放開一個鍵。endSec 有給（節奏模式：放開時的歌曲時間）就用它；
   * 沒給（等待模式：播放會停下來等，歌曲時間不準）就用真實的按住時間 × 速度。
   */
  release(session: string, pitch: number, endSec: number | null, nowMs: number) {
    this.ensure(session);
    const o = this.open.get(pitch);
    if (!o) return;
    this.open.delete(pitch);
    const n = this.list[o.i];
    const end = endSec !== null && Number.isFinite(endSec) ? endSec : n.start + ((nowMs - o.ms) / 1000) * o.rate;
    this.list[o.i] = { ...n, duration: Math.max(MIN_NOTE_SEC, end - n.start) };
  }

  /** 同一個鍵沒放開又按一次：前一個收在這裡 */
  private closeOpen(pitch: number, at: number) {
    const o = this.open.get(pitch);
    if (!o) return;
    this.open.delete(pitch);
    const n = this.list[o.i];
    this.list[o.i] = { ...n, duration: Math.max(MIN_NOTE_SEC, at - n.start) };
  }

  /** 踏板踩下 / 放開（歌曲時間）。重複的狀態不記 */
  pedal(session: string, down: boolean, value: number, songSec: number) {
    this.ensure(session);
    if (!Number.isFinite(songSec)) return;
    const last = this.pedalList[this.pedalList.length - 1];
    if (last ? last.down === down : !down) return;
    this.pedalList.push({ time: songSec, down, value });
  }

  /** 這一輪到目前為止的彈奏（複本）；session 不同就是空的 */
  take(session: string): Take {
    if (session !== this.sessionId) return { session, notes: [], pedal: [], touch: true };
    return { session, notes: this.list.slice(), pedal: this.pedalList.slice(), touch: this.touch };
  }
}

export interface CompareNote {
  pitch: number;
  start: number;
  duration: number;
  verdict: CompareVerdict;
}

export interface Comparison {
  mode: 'rhythm' | 'wait';
  /** 原曲（正在練的手、這一輪練到的組） */
  expected: CompareNote[];
  /** 你彈的 */
  played: CompareNote[];
  /** 你踩踏板的區間 */
  pedal: PedalSpan[];
  /** 這一輪的組：點一下對照圖時，找最近的一組設 A–B */
  steps: { time: number; waitAt: number }[];
  /** 畫面的時間範圍（秒） */
  from: number;
  to: number;
  /** 原曲的音各幾個（照音算，成績卡是照組算） */
  expectedCounts: Record<CompareVerdict, number>;
  /** 你彈的音各幾個 */
  playedCounts: Record<CompareVerdict, number>;
}

const zero = (): Record<CompareVerdict, number> => ({ onTime: 0, early: 0, late: 0, missed: 0, hit: 0, extra: 0, other: 0 });

/** notes 依開始時間排序：第一個 start ≥ t 的位置 */
function lowerBound(notes: readonly Note[], t: number): number {
  let lo = 0;
  let hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (notes[mid].start < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** 往前後找這麼多秒（歌曲時間）以內的組；配對範圍最寬 0.4 秒真實時間，快速播放也遠小於這個 */
const MATCH_SEC = 2;

/** [first, last) 裡離 t 最近、這個音高還能配的組；沒有是 -1 */
function nearestClaimable(steps: readonly Step[], claimable: Map<number, Set<number>>, first: number, last: number, pitch: number, t: number): number {
  // 第一個 time ≥ t 的組
  let lo = first;
  let hi = last;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (steps[mid].time < t) lo = mid + 1;
    else hi = mid;
  }
  let best = -1;
  let bestD = Infinity;
  for (let i = lo; i < last && steps[i].time - t <= MATCH_SEC; i++) {
    if (claimable.get(i)?.has(pitch)) {
      const d = steps[i].time - t;
      if (d < bestD) (bestD = d), (best = i);
      break;
    }
  }
  for (let i = lo - 1; i >= first && t - steps[i].time <= MATCH_SEC; i--) {
    if (claimable.get(i)?.has(pitch)) {
      if (t - steps[i].time < bestD) best = i;
      break;
    }
  }
  return best;
}

/** 這一輪練到的組：[first, last) */
function playedRange(practice: Practice): { first: number; last: number } {
  // 等待模式：彈過的組
  if (!(practice instanceof RhythmPractice)) return { first: practice.startStep, last: practice.idx };
  // 節奏模式：判完的組（練完時全部都判完了）
  const first = practice.rhythmStats().startStep;
  let last = first;
  for (let i = first; i < practice.steps.length; i++) if (practice.result(i)) last = i + 1;
  return { first, last };
}

/**
 * 這一輪每個按鍵配到第幾組（steps 的索引）；錯音、不判、配不到是 -1。跟 take.notes 同一個順序。
 * - 節奏模式：時間最近、playedIn 裡有這個音高、還沒被別的按鍵配走的那一組。
 *   每組彈到的音先算一次；只往前後找 MATCH_SEC 秒以內（配對範圍再寬也遠小於這個），長曲子也不會慢。
 * - 等待模式：一組彈齊（kind 是 step）才換下一組，照順序數就是。
 */
export function takeSteps(practice: Practice, take: Take): number[] {
  const { first, last } = playedRange(practice);
  const rhythm = practice instanceof RhythmPractice;
  let at = first;
  const claimable = new Map<number, Set<number>>();
  if (rhythm) for (let i = first; i < last; i++) claimable.set(i, new Set(practice.playedIn(i)));
  return take.notes.map((n) => {
    if (n.kind === 'wrong' || n.kind === 'ignored') return -1;
    if (!rhythm) {
      const i = at < last ? at : -1;
      if (n.kind === 'step') at++;
      return i;
    }
    const best = nearestClaimable(practice.steps, claimable, first, last, n.pitch, n.start);
    if (best >= 0) claimable.get(best)!.delete(n.pitch);
    return best;
  });
}

/**
 * 練完之後，把這一輪彈的音跟原曲對在一起。
 * @param practice 剛練完的那一個（不要在 seek 之後才呼叫，結果會被清掉）
 * @param notes 練習用的整首音符（依開始時間排序，跟建 steps 用的同一份）
 */
export function compareTake(practice: Practice, notes: readonly Note[], take: Take): Comparison {
  const rhythm = practice instanceof RhythmPractice ? practice : null;
  const steps = practice.steps;
  const { first, last } = playedRange(practice);

  const expected: CompareNote[] = [];
  const expectedCounts = zero();
  for (let i = first; i < last; i++) {
    const s = steps[i];
    const res = rhythm ? rhythm.result(i) : undefined;
    const played = practice.playedIn(i);
    for (const pitch of s.pitches) {
      let verdict: CompareVerdict;
      if (rhythm) verdict = !res ? 'other' : played.includes(pitch) ? res.verdict : 'missed';
      else verdict = 'hit';
      // 這個音高在這一組裡的原曲音符（同一組可能有兩個同音高的音，畫最長的那個）
      let dur = 0;
      for (let k = lowerBound(notes, s.time - 1e-6); k < notes.length && notes[k].start <= s.waitAt + 1e-6; k++) {
        const n = notes[k];
        if (n.pitch === pitch && practice.plays(n)) dur = Math.max(dur, n.duration);
      }
      expected.push({ pitch, start: s.time, duration: dur || OPEN_NOTE_SEC, verdict });
      expectedCounts[verdict]++;
    }
  }

  const stepOf = takeSteps(practice, take);
  const played: CompareNote[] = [];
  const playedCounts = zero();
  for (const [k, n] of take.notes.entries()) {
    let verdict: CompareVerdict;
    if (n.kind === 'wrong') verdict = 'extra';
    else if (n.kind === 'ignored') verdict = 'other';
    else if (!rhythm) verdict = 'hit';
    else verdict = stepOf[k] >= 0 ? (rhythm.result(stepOf[k])?.verdict ?? 'other') : 'other';
    played.push({ pitch: n.pitch, start: n.start, duration: n.duration, verdict });
    playedCounts[verdict]++;
  }

  let from = first < steps.length ? steps[first].time : 0;
  let to = from;
  for (const n of expected) to = Math.max(to, n.start + n.duration);
  for (const n of played) {
    from = Math.min(from, n.start);
    to = Math.max(to, n.start + n.duration);
  }
  const pedal = pedalSpans(take.pedal, to);
  for (const s of pedal) from = Math.min(from, s.from);

  return {
    mode: rhythm ? 'rhythm' : 'wait',
    expected,
    played,
    pedal,
    steps: steps.slice(first, last).map((s) => ({ time: s.time, waitAt: s.waitAt })),
    from: Math.max(0, from - 0.5),
    to: to + 0.5,
    expectedCounts,
    playedCounts,
  };
}

/** 點對照圖的 sec 秒：最近的一組（開始時間在 sec 之前、最晚的那組；都在後面就第一組）。沒有組是 null */
export function stepNear(steps: readonly { time: number; waitAt: number }[], sec: number): { time: number; waitAt: number } | null {
  if (!steps.length) return null;
  let pick = steps[0];
  for (const s of steps) {
    if (s.time <= sec + 0.05) pick = s;
    else break;
  }
  return pick;
}
