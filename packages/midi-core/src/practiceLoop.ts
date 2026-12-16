/**
 * 循環練習的判定（純計算，Node 測試直接用）：
 * - 一輪（從 A 練到 B、練完整首、或中途停下）每一組的結果：passOutcomes
 * - 這一輪循環算不算「沒錯」：judgeLoopPass。等待模式是這一段沒有錯音；節奏模式是每一組都準或只差一點、沒有漏彈與錯音
 * - 自動加速：連續 N 輪沒錯就快一級，彈錯一輪慢一級（不低於開始的速度），到原速再連續 N 輪沒錯就是「練好了」
 * - 段落熟練度：這一輪在每一段的正確率（等待）或準時率（節奏）
 */
import { Practice, type Step } from './practice';
import { RhythmPractice, type TimingVerdict } from './rhythm';
import { sectionIndexAt, SECTION_EPS, type Section } from './sections';

/** 一組在這一輪的結果 */
export interface StepOutcome {
  index: number;
  time: number;
  waitAt: number;
  /** 這一組有幾個音 */
  notes: number;
  /** 算在這一組的錯音數 */
  wrong: number;
  /** 節奏模式的判定；等待模式是 null（彈完才會往下走，沒有早晚） */
  verdict: TimingVerdict | null;
  deltaMs: number | null;
  /** 節奏模式：和弦沒彈到的音數 */
  missing: number;
  /** 節奏模式：這一組算準的範圍（ms）；等待模式是 0 */
  toleranceMs: number;
}

/** 節奏模式「只差一點」：早或晚不超過判定範圍的這麼多倍，自動加速還是算沒錯 */
export const CLOSE_FACTOR = 1.5;

/** 這一組在 [a, b) 的循環裡練得到：跟 PracticePanel 的時鐘一樣，播放線到 B − SECTION_EPS 就回到 A */
export function stepInRange(step: Pick<Step, 'waitAt'>, a: number, b: number): boolean {
  return step.waitAt >= a - SECTION_EPS && step.waitAt < b - SECTION_EPS;
}

/** 這一輪從第幾組開始（seek 的位置） */
function startStep(p: Practice): number {
  return p instanceof RhythmPractice ? p.rhythmStats().startStep : p.stats(0).startStep;
}

/**
 * 這一輪已經有結果的組，依組的順序。
 * 等待模式：彈完的組（從開始的那一組到 idx 前一組），錯音照按錯時等的那一組算。
 * 節奏模式：判完的組。until 有給（循環回到 A 的那一刻）時，在它之前還沒判的組當漏彈：
 * 回到 A 就沒有機會再彈了（還沒彈齊的照沒彈到算）。
 */
export function passOutcomes(p: Practice, until?: number): StepOutcome[] {
  const first = startStep(p);
  const wrongAt = new Map<number, number>();
  for (const s of p.missSpots()) wrongAt.set(s.at, (wrongAt.get(s.at) ?? 0) + 1);
  const wrongFor = (step: Step) => wrongAt.get(step.waitAt) ?? 0;
  const out: StepOutcome[] = [];
  if (p instanceof RhythmPractice) {
    for (let i = first; i < p.steps.length; i++) {
      const step = p.steps[i];
      const r = p.result(i);
      const tol = p.window(i)?.toleranceMs ?? 0;
      if (r) {
        out.push({ index: i, time: step.time, waitAt: step.waitAt, notes: step.pitches.length, wrong: wrongFor(step), verdict: r.verdict, deltaMs: r.deltaMs, missing: r.missing, toleranceMs: tol });
      } else if (until !== undefined && step.waitAt < until - SECTION_EPS) {
        const played = p.playedIn(i).length;
        out.push({ index: i, time: step.time, waitAt: step.waitAt, notes: step.pitches.length, wrong: wrongFor(step), verdict: 'missed', deltaMs: null, missing: step.pitches.length - played, toleranceMs: tol });
      }
    }
    return out;
  }
  for (let i = first; i < Math.min(p.idx, p.steps.length); i++) {
    const step = p.steps[i];
    out.push({ index: i, time: step.time, waitAt: step.waitAt, notes: step.pitches.length, wrong: wrongFor(step), verdict: null, deltaMs: null, missing: 0, toleranceMs: 0 });
  }
  return out;
}

/** 這一組算不算「沒錯」 */
export function cleanOutcome(o: StepOutcome): boolean {
  if (o.wrong > 0 || o.missing > 0) return false;
  if (o.verdict === null || o.verdict === 'onTime') return true;
  if (o.verdict === 'missed' || o.deltaMs === null) return false;
  return Math.abs(o.deltaMs) <= o.toleranceMs * CLOSE_FACTOR;
}

/**
 * 回到 A 時（或循環裡練完最後一組時）判這一輪：
 * clean = 循環裡的每一組都有結果而且都沒錯；fail = 有錯；
 * void = 不算這一輪（循環裡沒有這隻手要彈的音，或這一輪不是從 A 開始的，例如在循環中間開始或拖動過）
 */
export function judgeLoopPass(p: Practice, range: { a: number; b: number }): 'clean' | 'fail' | 'void' {
  const inside: number[] = [];
  p.steps.forEach((s, i) => {
    if (stepInRange(s, range.a, range.b)) inside.push(i);
  });
  if (!inside.length) return 'void';
  if (startStep(p) > inside[0]) return 'void';
  const byIndex = new Map(passOutcomes(p, range.b).map((o) => [o.index, o]));
  for (const i of inside) {
    const o = byIndex.get(i);
    if (!o || !cleanOutcome(o)) return 'fail';
  }
  return 'clean';
}

/** 節奏模式回到 A 之前多久（真實秒）內按的鍵，要帶進新的一輪 */
export const CARRY_WINDOW_SEC = 0.4;

/**
 * 節奏模式的循環回到 A 的那一刻，剛好在之前按的鍵（例如 A 的第一組提早一點點彈）：
 * 舊的一輪配不到循環裡的組（只會被當錯音或配到 B 之後的組），回到 A 又清掉了，新的一輪就判成漏彈。
 * 這裡挑出「循環裡的組用不到」的那些（song 是舊時鐘的歌曲秒），呼叫端用新時鐘換算後再交給新的一輪（play 的 countWrong = false）。
 */
export function carryAcrossWrap<T extends { pitch: number; song: number }>(p: RhythmPractice, presses: readonly T[], range: { a: number; b: number }): T[] {
  return presses.filter(
    (x) =>
      !p.steps.some(
        (s, i) =>
          stepInRange(s, range.a, range.b) &&
          s.pitches.includes(x.pitch) &&
          Math.abs(((x.song - s.time) / p.playbackRate) * 1000) <= (p.window(i)?.windowMs ?? 0),
      ),
  );
}

// ───────────────────────── 自動加速 ─────────────────────────

/** 每次加快或放慢多少（播放速度） */
export const COACH_RATE_STEP = 0.05;
/** 連續幾輪沒錯才加快 */
export const COACH_PASSES = 2;
/** 加到這個速度（原速）為止 */
export const COACH_TARGET_RATE = 1;

export interface CoachState {
  /** 開始時的速度（放慢不會低於它） */
  start: number;
  /** 現在的速度 */
  rate: number;
  /** 這個速度已經連續幾輪沒錯 */
  streak: number;
  /** 到原速（或開始就不慢）並連續 N 輪沒錯 */
  mastered: boolean;
  /** 上一輪之後發生了什麼；還沒判過是 null */
  last: 'up' | 'down' | 'stay' | 'mastered' | null;
  /** 判過幾輪 */
  passes: number;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

export function coachStart(rate: number): CoachState {
  const r = rate > 0 ? round2(rate) : 1;
  return { start: r, rate: r, streak: 0, mastered: false, last: null, passes: 0 };
}

/**
 * 判完一輪之後的狀態。沒錯：連續數加一，滿 passes 輪就快 step（不超過原速；已經到原速就是練好了）。
 * 彈錯：連續數歸零，慢 step（不低於開始的速度），練好了也取消。
 */
export function coachPass(s: CoachState, clean: boolean, passes = COACH_PASSES, step = COACH_RATE_STEP): CoachState {
  const n = Math.max(1, Math.round(passes));
  const target = Math.max(COACH_TARGET_RATE, s.start);
  const done = s.passes + 1;
  if (!clean) {
    const rate = Math.max(s.start, round2(s.rate - step));
    return { ...s, rate, streak: 0, mastered: false, last: rate < s.rate ? 'down' : 'stay', passes: done };
  }
  const streak = s.streak + 1;
  if (streak < n) return { ...s, streak, last: 'stay', passes: done };
  if (s.rate < target - 1e-9) {
    return { ...s, rate: Math.min(target, round2(s.rate + step)), streak: 0, last: 'up', passes: done };
  }
  return { ...s, streak, mastered: true, last: 'mastered', passes: done };
}

// ───────────────────────── 段落熟練度 ─────────────────────────

/** 這一輪在一段裡練到至少這麼多比例的組，才記一筆（只循環一兩個音的小段不會把整段算成練好了） */
export const MIN_SECTION_COVERAGE = 0.5;

export interface SectionPassScore {
  index: number;
  /** 0–1：等待模式是正確率（彈對的音 ÷（彈對的音 + 錯音）），節奏模式是準時率（準的組 ÷ 判過的組） */
  score: number;
  /** 這一輪在這一段練到幾組 */
  steps: number;
}

/** 這一輪在每一段的成績（只回練到夠多的段） */
export function sectionPassScores(sections: readonly Section[], steps: readonly Step[], outcomes: readonly StepOutcome[], rhythm: boolean): SectionPassScore[] {
  if (!sections.length) return [];
  const total = new Array<number>(sections.length).fill(0);
  for (const s of steps) {
    const k = sectionIndexAt(sections, s.waitAt);
    if (k >= 0) total[k]++;
  }
  const acc = sections.map(() => ({ steps: 0, notes: 0, wrong: 0, onTime: 0 }));
  for (const o of outcomes) {
    const k = sectionIndexAt(sections, o.waitAt);
    if (k < 0) continue;
    const a = acc[k];
    a.steps++;
    a.notes += o.notes - o.missing;
    a.wrong += o.wrong;
    if (o.verdict === 'onTime') a.onTime++;
  }
  const out: SectionPassScore[] = [];
  acc.forEach((a, k) => {
    if (!total[k] || a.steps / total[k] < MIN_SECTION_COVERAGE) return;
    const score = rhythm ? a.onTime / a.steps : a.notes + a.wrong > 0 ? a.notes / (a.notes + a.wrong) : 0;
    out.push({ index: k, score, steps: a.steps });
  });
  return out;
}
