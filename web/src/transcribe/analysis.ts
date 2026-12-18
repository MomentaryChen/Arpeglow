import { majorKeyFifths } from '@arpeglow/midi-core/noteNames';
import type { Note } from './engine';

/**
 * 從音符本身猜樂譜需要、但檔案裡沒有的資訊（轉譜結果一定沒有）：調號、第一小節從哪裡開始、拍號。
 * 速度由 tempo.ts 偵測（或使用者自己設），這裡只在已知速度下排小節。
 * 都是統計上的猜測，猜不出來就回傳保守的預設值；使用者仍可以手動改。
 */

/* Krumhansl–Kessler 調性輪廓（C 大調 / C 小調，依音級 C, C#, …, B） */
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function correlate(a: number[], b: number[]) {
  const n = a.length;
  const ma = a.reduce((s, x) => s + x, 0) / n;
  const mb = b.reduce((s, x) => s + x, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

/**
 * 猜調號（Krumhansl–Schmuckler）：音級的出現量（依長度加權）和 24 個大小調的輪廓比相關係數。
 * 小調用關係大調的調號。音太少或不像任何調時回傳 0（不加調號）。
 */
export function estimateKey(notes: Note[]): number {
  if (notes.length < 16) return 0;
  const hist = new Array(12).fill(0);
  for (const n of notes) hist[n.pitch % 12] += Math.min(n.duration, 2) * (0.5 + n.velocity);
  let best = -Infinity;
  let fifths = 0;
  for (let tonic = 0; tonic < 12; tonic++) {
    const rot = (profile: number[]) => profile.map((_, i) => profile[(i - tonic + 12) % 12]);
    const maj = correlate(hist, rot(MAJOR));
    const min = correlate(hist, rot(MINOR));
    if (maj > best) [best, fifths] = [maj, majorKeyFifths(tonic)];
    if (min > best) [best, fifths] = [min, majorKeyFifths(tonic + 3)];
  }
  return best >= 0.5 ? fifths : 0;
}

interface Onset {
  t: number;
  /** 重要性：越響、同時按越多音、音越低（低音常落在強拍）越大 */
  w: number;
  bass: number;
}

/** 十六分音符層的同步程度低於這個值就不微調第一拍（alignToSixteenths） */
const MIN_SIXTEENTH_SYNC = 0.3;

/** 同時（40 ms 內）開始的音合成一個起音點 */
function onsetsOf(notes: Note[]): Onset[] {
  const sorted = [...notes].sort((a, b) => a.start - b.start);
  const out: Onset[] = [];
  for (const n of sorted) {
    const last = out[out.length - 1];
    const w = 0.3 + n.velocity;
    const bass = n.pitch < 55 ? w : 0;
    if (last && n.start - last.t < 0.04) {
      last.w += w * 0.5;
      last.bass += bass;
    } else out.push({ t: n.start, w, bass });
  }
  return out;
}

/** 起音點對週期 period 的同步程度（0…1）與相位（秒，0 ≤ phase < period） */
function sync(onsets: Onset[], period: number, weight: (o: Onset) => number = (o) => o.w) {
  let re = 0;
  let im = 0;
  let sum = 0;
  for (const o of onsets) {
    const a = (2 * Math.PI * o.t) / period;
    const w = weight(o);
    re += w * Math.cos(a);
    im += w * Math.sin(a);
    sum += w;
  }
  const phase = ((Math.atan2(im, re) / (2 * Math.PI)) * period + period) % period;
  return { r: sum ? Math.hypot(re, im) / sum : 0, phase };
}

/**
 * 已知速度（tempo.ts 偵測的或使用者設的），找第一小節的開頭與拍號：
 * 1. 第一個音落在拍點格線上（格線相位取起音點最集中的位置）。第一個音明顯早於最近的拍點就算前一拍。
 * 2. 每小節 3 或 4 拍、第一個音在第幾拍（弱起），看重音（低音加重）最集中在每小節第一拍的組合。
 * 差不多時偏好 4 拍、沒有弱起（猜錯成 3 拍比猜錯成 4 拍更礙眼）。
 * 起音點太少時回傳 null。
 */
export function placeBars(notes: Note[], bpm: number): { origin: number; num: number } | null {
  const onsets = onsetsOf(notes);
  if (onsets.length < 8 || !(bpm > 0)) return null;
  const beat = 60 / bpm;
  const { phase } = sync(onsets, beat);
  const t0 = onsets[0].t;
  let firstBeat = phase + Math.round((t0 - phase) / beat) * beat;
  if (t0 < firstBeat - beat / 8) firstBeat -= beat;

  // 拍號與小節的第一拍：每小節 n 拍、第一個音在第 k+1 拍（k > 0 是弱起），
  // 看重音（低音加重）有多集中在每小節的第一拍，取最集中的組合
  const downbeat = (origin: number, n: number) => {
    const period = beat * n;
    let s = 0;
    let sum = 0;
    for (const o of onsets) {
      const w = o.w + 2 * o.bass;
      s += w * Math.cos((2 * Math.PI * (o.t - origin)) / period);
      sum += w;
    }
    return sum ? s / sum : 0;
  };
  let best = { origin: firstBeat, num: 4, s: -Infinity };
  for (const n of [4, 3]) {
    for (let k = 0; k < n; k++) {
      const origin = firstBeat - k * beat;
      // 4 拍優先：差不多時不要猜成 3 拍；沒有弱起優先：差不多時第一個音就是第一拍
      const s = downbeat(origin, n) - (n === 3 ? 0.1 : 0) - (k > 0 ? 0.03 : 0);
      if (s > best.s) best = { origin, num: n, s };
    }
  }
  return { origin: alignToSixteenths(notes, best.origin, beat), num: best.num };
}

/** 把 origin 挪到週期 period、相位 phase 的格線上最近的那一條（挪動不超過半個週期） */
function snapTo(origin: number, period: number, phase: number): number {
  let shift = (phase - origin) % period;
  if (shift >= period / 2) shift -= period;
  else if (shift < -period / 2) shift += period;
  return origin + shift;
}

/**
 * 把第一拍的位置微調到十六分音符格線的正中間（樂譜的量化用這個格線，buildScore → quantizeNote）。
 * 拍層的相位是起音點在一拍裡的加權平均，不一定在格線上：例如附點八分 + 十六分（每拍第 1、4 個十六分音符）
 * 平均起來剛好落在兩條格線中間，所有的音都卡在四捨五入的邊界，同一個和弦被拆成兩格、左右手對不齊。
 * 1. 拍層的集中度太低（平穩的八分音符，正拍只比反拍稍重）時，拍層的平均會被零星的十六分音符拉偏超過半個
 *    十六分音符，直接對十六分音符格線會對到隔壁那一條。這時先對到八分音符格線（與 tempo.ts phaseOf 同一個判斷，
 *    MIDI 匯出的格線也是這樣找的），挪動不超過一個十六分音符。
 * 2. 再對到十六分音符格線，挪動不超過半個十六分音符。十六分音符層不集中（例如三連音為主）時不動。
 * 兩步加起來也不到半拍，拍號與哪一拍是第一拍都不變。
 * 用每個音各自的起音時間，不用合併後的起音點：合併後取的是最早的那個音，和弦越大越偏早。
 */
function alignToSixteenths(notes: Note[], origin: number, beat: number): number {
  const events = notes.map((n) => ({ t: n.start, w: 0.3 + n.velocity, bass: 0 }));
  const beatLevel = sync(events, beat);
  const half = sync(events, beat / 2);
  if (beatLevel.r < 0.5 * half.r) origin = snapTo(origin, beat / 2, half.phase);
  const sixteenth = sync(events, beat / 4);
  return sixteenth.r < MIN_SIXTEENTH_SYNC ? origin : snapTo(origin, beat / 4, sixteenth.phase);
}
