import { majorKeyFifths } from '@arpeglow/midi-core/noteNames';
import { estimatePhase } from '@arpeglow/midi-core/tempo';
import type { Note } from './engine';

/**
 * 從音符本身猜樂譜需要、但檔案裡沒有的資訊（轉譜結果一定沒有）：調號、第一小節從哪裡開始、拍號。
 * 速度由 tempo.ts 偵測（或使用者自己設），這裡只在已知速度下排小節。
 * 都是統計上的猜測，猜不出來就回傳保守的預設值；使用者仍可以手動改。
 */

/* Krumhansl–Kessler 調性輪廓（C 大調 / C 小調，依音級 C, C#, …, B） */
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
/** 大調音階（也就是調號）的七個音級 */
const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];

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

/** 相關係數和最高分差多少以內算「差不多」 */
const KEY_CLOSE = 0.06;
/** 音階外的音量（占全曲比例）要少多少才算「明顯比較合」 */
const KEY_FIT_GAIN = 0.04;

/**
 * 猜調號（Krumhansl–Schmuckler）：音級的出現量（依長度加權）和 24 個大小調的輪廓比相關係數。
 * 小調用關係大調的調號。音太少或不像任何調時回傳 0（不加調號）。
 *
 * 只看相關係數會偏向主音、屬音多的調：C 大調的歡樂頌 G 很多，G 大調分數略高，但曲子裡的 F 都沒有升。
 * 所以分數差不多（KEY_CLOSE）的調裡，有調號的音階外的音明顯比較少的（KEY_FIT_GAIN），就改用它；有好幾個時取分數最高的。
 * 兩個門檻都取小：和聲小調的導音、副屬和弦、藍調的變化音本來就在音階外，放寬會把這些曲子改錯。
 */
export function estimateKey(notes: Note[]): number {
  if (notes.length < 16) return 0;
  const hist = new Array(12).fill(0);
  for (const n of notes) hist[n.pitch % 12] += Math.min(n.duration, 2) * (0.5 + n.velocity);
  const total = hist.reduce((s, x) => s + x, 0);
  const keys: { fifths: number; score: number; outside: number }[] = [];
  for (let tonic = 0; tonic < 12; tonic++) {
    const rot = (profile: number[]) => profile.map((_, i) => profile[(i - tonic + 12) % 12]);
    const add = (profile: number[], relativeMajor: number) => {
      const inScale = MAJOR_SCALE.reduce((s, x) => s + hist[(relativeMajor + x) % 12], 0);
      keys.push({ fifths: majorKeyFifths(relativeMajor), score: correlate(hist, rot(profile)), outside: 1 - inScale / total });
    };
    add(MAJOR, tonic);
    add(MINOR, tonic + 3);
  }
  const highest = (list: typeof keys) => list.reduce((a, b) => (b.score > a.score ? b : a));
  const best = highest(keys);
  if (!(best.score >= 0.5)) return 0;
  const better = keys.filter((k) => k.score >= best.score - KEY_CLOSE && k.outside < best.outside - KEY_FIT_GAIN);
  return (better.length ? highest(better) : best).fifths;
}

interface Onset {
  t: number;
  /** 重要性：越響、同時按越多音、音越低（低音常落在強拍）越大 */
  w: number;
  bass: number;
}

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

/**
 * 已知速度（tempo.ts 偵測的或使用者設的），找第一小節的開頭與拍號：
 * 1. 第一個音落在拍點格線上（格線相位 = tempo.ts estimatePhase：起音點最集中的位置，對到十六分音符格線）。
 *    第一個音明顯早於最近的拍點就算前一拍。
 * 2. 每小節 3 或 4 拍、第一個音在第幾拍（弱起），看重音（低音加重）最集中在每小節第一拍的組合。
 * 差不多時偏好 4 拍、沒有弱起（猜錯成 3 拍比猜錯成 4 拍更礙眼）。
 * 起音點太少時回傳 null。
 */
export function placeBars(notes: Note[], bpm: number): { origin: number; num: number } | null {
  const onsets = onsetsOf(notes);
  if (onsets.length < 8 || !(bpm > 0)) return null;
  const beat = 60 / bpm;
  // 拍點格線：起音點的拍層平均，再對到十六分音符格線的正中間（和 MIDI 匯出的格線同一個函式，見 tempo.ts estimatePhase）
  const phase = estimatePhase(notes, bpm);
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
  // 只挪整數拍，第一拍仍在 estimatePhase 的格線上
  return { origin: best.origin, num: best.num };
}
