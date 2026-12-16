/**
 * 把一首曲子切成幾段（段落熟練度、點一段就循環那一段）。純計算，Node 測試直接用。
 *
 * - 檔案有拍子資訊（速度、拍號）：照小節切，預設每 4 小節一段，拍號中途改了也照小節線走。
 * - 沒有（轉譜結果、沒寫速度的檔案）：照音符的空隙切成大約 8 秒一段（4–14 秒），挑空隙最大的地方斷。
 *   不用樂譜那邊猜的小節（placeBars 只在打開五線譜時才算，段落會跟著開關變，存下來的熟練度就對不上）。
 * - 沒有任何音頭的段併到旁邊那一段（開頭、結尾的空白不單獨成一段）。
 *
 * 段落用 [start, end) 的歌曲秒表示，第一段從 0 開始、最後一段到曲子結尾，中間首尾相接。
 */
import type { Note } from './note';
import { beatToSec, type Timing } from './timing';

export interface Section {
  /** 從 0 開始 */
  index: number;
  start: number;
  end: number;
  /** 照小節切的：第幾小節到第幾小節（從 1 開始，含頭尾）。照空隙切的沒有 */
  bars?: [number, number];
}

/** 照小節切時每段幾小節 */
export const BARS_PER_SECTION = 4;
/** 段數超過這麼多時，每段的小節數加倍（很長的曲子不要切得太碎，熱度條才點得到） */
export const MAX_SECTIONS = 48;
/**
 * 跟循環結尾比較用的誤差（秒）：播放線走到 B − 這麼多就回到 A（PracticePanel 的時鐘），
 * 所以音頭（waitAt）在這之後的那一組練不到，算在下一段
 */
export const SECTION_EPS = 1e-3;

export interface GapOptions {
  /** 一段至少幾秒 */
  minSec: number;
  /** 想要的長度：空隙一樣大時挑最接近這個長度的地方斷 */
  targetSec: number;
  /** 一段最多幾秒 */
  maxSec: number;
}
export const DEFAULT_GAP_OPTIONS: GapOptions = { minSec: 4, targetSec: 8, maxSec: 14 };

/** 一小節幾拍（以四分音符為一拍） */
const barBeats = (m: { num: number; den: number }) => (m.num * 4) / m.den;

/** 每一小節開始的歌曲秒（第一小節在第 0 拍），到 duration 為止。拍號中途改了就從改的那一拍重新數 */
export function barStarts(timing: Timing, duration: number): number[] {
  const out: number[] = [];
  const meters = timing.meters.length ? timing.meters : [{ beat: 0, num: 4, den: 4 }];
  let beat = 0;
  for (let guard = 0; guard < 20000; guard++) {
    const sec = beatToSec(timing, beat);
    if (sec >= duration - SECTION_EPS) break;
    out.push(sec);
    let m = meters[0];
    for (const x of meters) {
      if (x.beat > beat + 1e-6) break;
      m = x;
    }
    let next = beat + Math.max(0.25, barBeats(m));
    // 拍號在這一小節中間改了：在改的那一拍開始新的一小節
    const change = meters.find((x) => x.beat > beat + 1e-6 && x.beat < next - 1e-6);
    if (change) next = change.beat;
    beat = next;
  }
  return out;
}

/** 照小節切：每 barsPer 小節一段（段數太多時加倍） */
export function sectionsByBars(timing: Timing, duration: number, barsPer = BARS_PER_SECTION): Section[] {
  if (!(duration > 0)) return [];
  const bars = barStarts(timing, duration);
  if (!bars.length) return [{ index: 0, start: 0, end: duration }];
  let per = Math.max(1, Math.round(barsPer));
  while (Math.ceil(bars.length / per) > MAX_SECTIONS) per *= 2;
  const out: Section[] = [];
  for (let i = 0; i < bars.length; i += per) {
    const last = Math.min(bars.length, i + per);
    out.push({ index: out.length, start: out.length ? bars[i] : 0, end: last < bars.length ? bars[last] : duration, bars: [i + 1, last] });
  }
  // 最後一段不到一半的小節數：併到前一段
  const tail = out[out.length - 1];
  if (out.length > 1 && tail.bars && tail.bars[1] - tail.bars[0] + 1 < per / 2) {
    out.pop();
    const prev = out[out.length - 1];
    prev.end = tail.end;
    prev.bars = [prev.bars![0], tail.bars[1]];
  }
  return out;
}

/** 不重複、排好的音頭 */
function onsets(notes: readonly Pick<Note, 'start'>[]): number[] {
  const xs = notes.map((n) => n.start).filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  const out: number[] = [];
  for (const x of xs) if (!out.length || x - out[out.length - 1] > 0.02) out.push(x);
  return out;
}

/**
 * 照空隙切：從這一段的開頭往後，在 [minSec, maxSec] 之間挑前面空得最久的那個音頭斷開。
 * 斷點放在那個音頭前面一點（前一個音頭到它的一半，最多 0.2 秒），從這一段循環時聽得到怎麼進來。
 */
export function sectionsByGaps(notes: readonly Pick<Note, 'start'>[], duration: number, opts: GapOptions = DEFAULT_GAP_OPTIONS): Section[] {
  if (!(duration > 0)) return [];
  const on = onsets(notes);
  const cuts: number[] = [];
  let from = 0;
  let i = 0;
  while (duration - from > opts.maxSec) {
    let best = -1;
    let bestGap = -1;
    for (let k = Math.max(1, i); k < on.length; k++) {
      const t = on[k];
      if (t <= from + opts.minSec) continue;
      if (t > from + opts.maxSec) break;
      const gap = t - on[k - 1];
      const closer = best >= 0 && Math.abs(gap - bestGap) < 1e-3 && Math.abs(t - from - opts.targetSec) < Math.abs(on[best] - from - opts.targetSec);
      if (gap > bestGap + 1e-3 || closer) {
        best = k;
        bestGap = gap;
      }
    }
    if (best < 0) {
      // 中間一大段沒有音：在下一個音頭斷；後面都沒有音就不再切
      const k = on.findIndex((t, j) => j >= 1 && t > from + opts.minSec);
      if (k < 0) break;
      best = k;
    }
    const t = on[best];
    const cut = t - Math.min(0.2, (t - on[best - 1]) / 2);
    if (duration - cut < opts.minSec / 2) break;
    cuts.push(cut);
    from = cut;
    i = best + 1;
  }
  const bounds = [0, ...cuts, duration];
  return bounds.slice(0, -1).map((start, k) => ({ index: k, start, end: bounds[k + 1] }));
}

/** 沒有音頭的段併到下一段（最後一段併到前一段），重新編號 */
export function mergeEmptySections(sections: Section[], notes: readonly Pick<Note, 'start'>[]): Section[] {
  const on = onsets(notes);
  const has = (s: Section) => on.some((t) => t >= s.start - SECTION_EPS && t < s.end - SECTION_EPS);
  const out: Section[] = [];
  let carry: Section | null = null;
  for (const s of sections) {
    const cur: Section = carry ? { ...s, start: carry.start, bars: carry.bars && s.bars ? [carry.bars[0], s.bars[1]] : s.bars } : { ...s };
    if (has(cur)) {
      out.push(cur);
      carry = null;
    } else carry = cur;
  }
  if (carry) {
    const prev = out[out.length - 1];
    if (prev) {
      prev.end = carry.end;
      if (prev.bars && carry.bars) prev.bars = [prev.bars[0], carry.bars[1]];
    } else out.push(carry);
  }
  return out.map((s, index) => ({ ...s, index }));
}

/** 這首曲子的段落：有拍子資訊照小節，沒有照空隙 */
export function songSections(notes: readonly Note[], duration: number, timing?: Timing | null): Section[] {
  if (!(duration > 0)) return [];
  const raw = timing && !timing.assumed ? sectionsByBars(timing, duration) : sectionsByGaps(notes, duration);
  return mergeEmptySections(raw, notes);
}

/** 歌曲秒 sec（或一組的 waitAt）落在第幾段；跟循環結尾同一套誤差。沒有段落是 -1 */
export function sectionIndexAt(sections: readonly Section[], sec: number): number {
  let idx = -1;
  for (const s of sections) {
    if (s.start - SECTION_EPS <= sec) idx = s.index;
    else break;
  }
  return idx;
}

/** 段落的簽名：存下來的熟練度只在段落沒變時才用（曲子換了版本、切法改了就丟掉） */
export function sectionSignature(sections: readonly Section[]): string {
  return sections.map((s) => s.start.toFixed(2)).join(',') + (sections.length ? `|${sections[sections.length - 1].end.toFixed(2)}` : '');
}
