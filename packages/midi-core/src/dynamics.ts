/**
 * 力度回饋：練完一輪後，看這一輪彈得多大聲、平不平均、兩手誰比較大聲、哪幾小節特別大聲或小聲。
 * 純計算，可在 Node 測試；只供參考，不碰分數、判定、熟練度，也不存、不上傳。
 *
 * - 只看接上的琴送來的力度（take.touch）。螢幕鍵盤、電腦鍵盤固定 90，麥克風沒有力度：回 null，什麼都不顯示。
 * - 有些琴每個音都送同一個力度：回 fixed，不能說成「彈得非常平均」。
 * - 很多 MIDI 檔的力度是平的（全部 64、80、100…，或一隻手一個值）：只看平均度和兩手，不跟檔案比。
 * - 音太少就不說（各項有自己的下限）。
 *
 * 力度一律用 MIDI 的 1–127。下面的門檻是推理加合成資料定的，沒有在真的琴上量過。
 */
import type { Note } from './note';
import type { Practice } from './practice';
import { leftHandNotes } from './score';
import { takeSteps, type Take } from './takeCompare';

/** 彈對的音不到這麼多：整份不顯示。判斷「琴沒送力度」也至少要這麼多下按鍵 */
export const MIN_RUN_NOTES = 12;
/** 一隻手至少這麼多個音，才說這隻手的平均度、才比兩手 */
export const MIN_HAND_NOTES = 8;
/** 檔案的力度扣掉各手的中位數後，第 10 到第 90 百分位至少差這麼多，才算檔案有寫強弱 */
export const SCORE_MIN_RANGE = 12;
/** 整體跟原曲差這麼多以內算差不多。放得寬：每台琴的觸鍵曲線不同，同樣的手感送出的數字不一樣 */
export const OVERALL_SAME = 14;
/** 平均度（一個音跟前後的音差多少，近似標準差）：到這裡算很平均 */
export const EVEN_MAX = 6;
/** 到這裡算還算平均，再大就是忽大忽小 */
export const FAIRLY_EVEN_MAX = 11;
/** 看平均度時，跟前後各幾組音的中位數比（漸強、段落的強弱才不會算成不平均） */
export const EVEN_WINDOW = 3;
/** 兩手的中位數差這麼多以內算差不多大聲 */
export const BALANCE_SAME = 6;
/** 一小節至少這麼多個音才看 */
export const MIN_BAR_NOTES = 3;
/** 至少這麼多個小節有足夠的音，才說哪一小節特別 */
export const MIN_BARS = 4;
/** 一小節平均差這麼多以上才算特別大聲／小聲 */
export const BAR_STAND_OUT = 14;
/** 而且要大於這麼多倍的標準誤差（音少又忽大忽小的小節不算） */
export const BAR_STAND_OUT_SE = 2;
/** 最多列幾處（差最多的優先） */
export const MAX_SPOTS = 4;
/** 小節線前這麼多秒開始的音算下一小節（真人彈的檔案常提早一點） */
const BAR_EPS = 0.03;

export type DynHand = 'left' | 'right';

/** 一個彈對的音。time 是原曲那一組的時間，同一組的音 time 相同 */
export interface DynNote {
  time: number;
  hand: DynHand;
  /** 你彈的力度，1–127 */
  velocity: number;
  /** 原曲這個音的力度，1–127 */
  score: number;
}

export interface DynSpot {
  /** 第幾小節到第幾小節（從 1 開始，含頭尾） */
  bars: [number, number];
  start: number;
  end: number;
  /** 正的是比較大聲 */
  diff: number;
}

export type Evenness = 'even' | 'fair' | 'uneven';

export interface DynamicsDetail {
  kind: 'ok';
  /** 有沒有跟原曲比（檔案真的有寫強弱） */
  compared: boolean;
  /** 你的力度中位數 */
  level: number;
  /** 跟原曲比；沒比是 null */
  overall: { verdict: 'louder' | 'softer' | 'same'; diff: number; score: number } | null;
  /** 音夠多的手才有 */
  evenness: { hand: DynHand; verdict: Evenness; spread: number }[];
  /** 右手減左手；只練一隻手或音太少是 null。score 是原曲的差（有比才有） */
  balance: { verdict: DynHand | 'same'; diff: number; score: number | null } | null;
  /** 特別大聲或小聲的地方，依小節排 */
  spots: DynSpot[];
  /** 這一輪彈對的音，依時間（畫圖用） */
  notes: DynNote[];
}

export type DynamicsReport = { kind: 'fixed'; velocity: number } | DynamicsDetail;

const toMidi = (v: number) => Math.max(1, Math.min(127, Math.round(v * 127)));
const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** p：0–1，線性內插。xs 不能是空的 */
function quantile(xs: readonly number[], p: number): number {
  const s = [...xs].sort((a, b) => a - b);
  const k = (s.length - 1) * p;
  const lo = Math.floor(k);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (k - lo);
}
const median = (xs: readonly number[]) => quantile(xs, 0.5);

/** 檔案有沒有寫強弱：各手先扣掉自己的中位數，一隻手一個固定值（常見的編曲檔）才不會被當成有 */
export function scoreHasDynamics(notes: readonly { hand: DynHand; velocity: number }[]): boolean {
  const rest: number[] = [];
  for (const hand of ['right', 'left'] as const) {
    const vs = notes.filter((n) => n.hand === hand).map((n) => n.velocity);
    if (!vs.length) continue;
    const mid = median(vs);
    for (const v of vs) rest.push(v - mid);
  }
  return rest.length >= MIN_RUN_NOTES && quantile(rest, 0.9) - quantile(rest, 0.1) >= SCORE_MIN_RANGE;
}

/** 每一組（和弦先取平均）跟前後幾組的中位數差多少，換算成近似的標準差 */
function localSpread(notes: readonly DynNote[], value: (n: DynNote) => number): number {
  const groups: number[] = [];
  for (let i = 0; i < notes.length; ) {
    let j = i;
    let sum = 0;
    while (j < notes.length && notes[j].time === notes[i].time) sum += value(notes[j++]);
    groups.push(sum / (j - i));
    i = j;
  }
  const off = groups.map((v, i) => Math.abs(v - median(groups.slice(Math.max(0, i - EVEN_WINDOW), i + EVEN_WINDOW + 1))));
  // 常態分布的平均絕對差 × 1.2533 = 標準差
  return mean(off) * 1.2533;
}

function findSpots(notes: readonly DynNote[], value: (n: DynNote) => number, bars: readonly number[]): DynSpot[] {
  if (bars.length < 2) return [];
  // 各手扣掉自己的中位數：只有左手的小節才不會因為左手本來就小聲而被挑出來
  const all = median(notes.map(value));
  const base = { left: all, right: all };
  for (const hand of ['left', 'right'] as const) {
    const vs = notes.filter((n) => n.hand === hand).map(value);
    if (vs.length >= MIN_HAND_NOTES) base[hand] = median(vs);
  }
  const perBar: number[][] = Array.from({ length: bars.length - 1 }, () => []);
  let b = 0;
  for (const n of notes) {
    while (b < perBar.length - 1 && bars[b + 1] <= n.time + BAR_EPS) b++;
    perBar[b].push(value(n) - base[n.hand]);
  }
  if (perBar.filter((d) => d.length >= MIN_BAR_NOTES).length < MIN_BARS) return [];

  const spots: (DynSpot & { n: number })[] = [];
  perBar.forEach((d, i) => {
    if (d.length < MIN_BAR_NOTES) return;
    const m = mean(d);
    const se = Math.sqrt(d.reduce((s, x) => s + (x - m) ** 2, 0) / (d.length - 1) / d.length);
    if (Math.abs(m) < BAR_STAND_OUT || Math.abs(m) < BAR_STAND_OUT_SE * se) return;
    const prev = spots[spots.length - 1];
    if (prev && prev.bars[1] === i && prev.diff > 0 === m > 0) {
      prev.diff = (prev.diff * prev.n + m * d.length) / (prev.n + d.length);
      prev.n += d.length;
      prev.bars[1] = i + 1;
      prev.end = bars[i + 1];
    } else spots.push({ bars: [i + 1, i + 1], start: bars[i], end: bars[i + 1], diff: m, n: d.length });
  });
  return spots
    .sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff))
    .slice(0, MAX_SPOTS)
    .sort((x, y) => x.start - y.start)
    .map(({ n: _n, diff, ...s }) => ({ ...s, diff: Math.round(diff) }));
}

/**
 * @param presses 這一輪琴送來的每一下力度（1–127，含錯音）：只用來看琴有沒有送力度
 * @param notes 彈對的音，依時間排序
 * @param compared 檔案的力度能不能拿來比
 * @param bars 每一小節的開始，最後一個是曲子的結尾；沒有就不說哪一小節
 */
export function analyseDynamics(presses: readonly number[], notes: readonly DynNote[], compared: boolean, bars: readonly number[]): DynamicsReport | null {
  if (presses.length >= MIN_RUN_NOTES && presses.every((v) => v === presses[0])) return { kind: 'fixed', velocity: presses[0] };
  if (notes.length < MIN_RUN_NOTES) return null;

  const played = (n: DynNote) => n.velocity;
  const beyond = (n: DynNote) => n.velocity - n.score;

  let overall: DynamicsDetail['overall'] = null;
  if (compared) {
    const diff = median(notes.map(beyond));
    overall = { verdict: Math.abs(diff) <= OVERALL_SAME ? 'same' : diff > 0 ? 'louder' : 'softer', diff: Math.round(diff), score: Math.round(median(notes.map((n) => n.score))) };
  }

  const evenness: DynamicsDetail['evenness'] = [];
  const hands = { right: notes.filter((n) => n.hand === 'right'), left: notes.filter((n) => n.hand === 'left') };
  for (const hand of ['right', 'left'] as const) {
    if (hands[hand].length < MIN_HAND_NOTES) continue;
    // 有跟原曲比時，照原曲的重音彈不算不平均；原曲的力度忽大忽小而你彈得平，也不算
    const spread = Math.min(localSpread(hands[hand], played), compared ? localSpread(hands[hand], beyond) : Infinity);
    evenness.push({ hand, verdict: spread <= EVEN_MAX ? 'even' : spread <= FAIRLY_EVEN_MAX ? 'fair' : 'uneven', spread: Math.round(spread) });
  }

  let balance: DynamicsDetail['balance'] = null;
  if (evenness.length === 2) {
    const gap = (value: (n: DynNote) => number) => median(hands.right.map(value)) - median(hands.left.map(value));
    const diff = gap(played);
    balance = { verdict: Math.abs(diff) <= BALANCE_SAME ? 'same' : diff > 0 ? 'right' : 'left', diff: Math.round(diff), score: compared ? Math.round(gap((n) => n.score)) : null };
  }

  return {
    kind: 'ok',
    compared,
    level: Math.round(median(notes.map(played))),
    overall,
    evenness,
    balance,
    spots: findSpots(notes, compared ? beyond : played, bars),
    notes: [...notes],
  };
}

/**
 * 練完的這一輪。跟 compareTake 一樣要在 seek 之前呼叫。
 * @param notes 練習用的整首音符（跟建 steps 用的同一份，依開始時間排序）
 * @param opts.guessed 檔案的力度是轉譜估出來的，不拿來比
 */
export function dynamicsOfTake(practice: Practice, notes: readonly Note[], take: Take, opts: { bars?: readonly number[]; guessed?: boolean } = {}): DynamicsReport | null {
  if (!take.touch || take.notes.length < MIN_RUN_NOTES) return null;
  const left = leftHandNotes([...notes]);
  const handOf = (n: Note): DynHand => (left.has(n) ? 'left' : 'right');
  const mine = notes.filter((n) => practice.plays(n));

  // (組, 音高) → 原曲的音。steps 和 mine 都依時間排，一起往前走
  const where = new Map<string, Note>();
  let i = 0;
  for (const n of mine) {
    while (i < practice.steps.length && practice.steps[i].waitAt < n.start - 1e-6) i++;
    const key = `${i}:${n.pitch}`;
    if (!where.has(key)) where.set(key, n);
  }

  const stepOf = takeSteps(practice, take);
  const matched: DynNote[] = [];
  take.notes.forEach((t, k) => {
    const n = where.get(`${stepOf[k]}:${t.pitch}`);
    if (n) matched.push({ time: practice.steps[stepOf[k]].time, hand: handOf(n), velocity: toMidi(t.velocity), score: toMidi(n.velocity) });
  });
  matched.sort((a, b) => a.time - b.time);

  const compared = !opts.guessed && scoreHasDynamics(mine.map((n) => ({ hand: handOf(n), velocity: toMidi(n.velocity) })));
  return analyseDynamics(take.notes.map((t) => toMidi(t.velocity)), matched, compared, opts.bars ?? []);
}
