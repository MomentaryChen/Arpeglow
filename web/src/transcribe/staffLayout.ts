import { staffStep } from '@arpeglow/midi-core/score'; // pragma: allowlist secret

/**
 * 大譜表上下要留多少（VexFlow 單位）。捲動譜和全譜共用同一套加線／符桿算法。
 * above：高音譜第一條線再往上。gap：高音譜 Stave 的 y 到低音譜 Stave 的 y。
 * below：低音譜最後一條線再往下。
 *
 * 音域正常時 gap 維持捲動譜原本的 90。全譜原本譜線間至少 60，呼叫時傳
 * FULL_SCORE_STAVE_GAP（100），畫出來的距離才和改之前一樣。
 */

/** 一級 = 5（VexFlow 線距 10） */
const STEP = 5;
const TREBLE_TOP_STEP = 38; // F5
const TREBLE_BOTTOM_STEP = 30; // E4
const BASS_TOP_STEP = 26; // A3
const BASS_BOTTOM_STEP = 18; // G2
/** 符頭在這條中線以上，符桿朝下（和原本全譜相同） */
const TREBLE_MID = 34;
const BASS_MID = 22;
const STEM = 7;
/** 加線之間再留一點，避免兩行的符桿貼在一起 */
const INNER_PAD = 24;
const EDGE_PAD = 8;

/** 捲動譜兩行 Stave 原本的距離 */
export const DEFAULT_STAVE_GAP = 90;
/** 全譜兩行 Stave 原本的距離：譜線間至少 60，再加高音譜的 40 */
export const FULL_SCORE_STAVE_GAP = 100;
/** 捲動譜整張放大的倍數 */
export const STRIP_SCALE = 1.15;

export interface StaffExtent {
  above: number;
  gap: number;
  below: number;
}

/** 高音譜、低音譜上的 MIDI 音高（休止符不要放進來）。fifths 是調號。 */
export function grandStaffExtent(
  treble: readonly number[],
  bass: readonly number[],
  fifths: number,
  minGap = DEFAULT_STAVE_GAP,
): StaffExtent {
  let above = 0;
  let trebleBelow = 0;
  let bassAbove = 0;
  let below = 0;
  for (const p of treble) {
    const st = staffStep(p, fifths);
    const stemUp = st < TREBLE_MID;
    above = Math.max(above, (stemUp ? st + STEM : st) - TREBLE_TOP_STEP);
    trebleBelow = Math.max(trebleBelow, TREBLE_BOTTOM_STEP - (stemUp ? st : st - STEM));
  }
  for (const p of bass) {
    const st = staffStep(p, fifths);
    const stemUp = st < BASS_MID;
    bassAbove = Math.max(bassAbove, (stemUp ? st + STEM : st) - BASS_TOP_STEP);
    below = Math.max(below, BASS_BOTTOM_STEP - (stemUp ? st : st - STEM));
  }
  const inner = (Math.max(0, trebleBelow) + Math.max(0, bassAbove)) * STEP;
  return {
    above: Math.max(0, above) * STEP + EDGE_PAD,
    // 譜線之間原本有 minGap - 40。加線吃掉這段才把兩行撐開。
    gap: Math.max(minGap, inner + INNER_PAD + 40),
    below: Math.max(0, below) * STEP + EDGE_PAD,
  };
}

export function extentOfMeasures(
  measures: readonly { treble: readonly { pitches: readonly number[] }[]; bass: readonly { pitches: readonly number[] }[] }[],
  fifths: number,
  minGap = DEFAULT_STAVE_GAP,
): StaffExtent {
  const treble: number[] = [];
  const bass: number[] = [];
  for (const m of measures) {
    for (const ev of m.treble) treble.push(...ev.pitches);
    for (const ev of m.bass) bass.push(...ev.pitches);
  }
  return grandStaffExtent(treble, bass, fifths, minGap);
}

const LINE_TOP = 40;
/** 低音譜最後一條線下面原本留的空間。加線比這段長才把譜加高 */
const BOTTOM_PAD = 70;
const CURSOR_PAD = 22;

export interface StripGeometry {
  trebleY: number;
  bassY: number;
  trebleTop: number;
  bassBottom: number;
  /** 小節號的基線（VexFlow 單位） */
  numberY: number;
  /** 整條譜的高度（px，已經乘上 STRIP_SCALE） */
  height: number;
  /** 十條譜線的 y（px） */
  staffLineYs: number[];
  /** 播放線、懸停線（px） */
  cursorTop: number;
  cursorHeight: number;
  /** VexFlow 單位 → px 的倍數（STRIP_SCALE × 縮放）。譜線、符頭、譜號都用這一個，才會對在一起 */
  scale: number;
}

/** 跟彈的專注版面：譜最多放大到自然大小的這麼多倍（再大一次看得到的拍子太少） */
export const FOCUS_STAFF_MAX_SCALE = 2.4;

/**
 * 滿版時譜面盒子比自然高度矮，就把 STRIP_SCALE 乘上這個比例，整條譜縮進盒子。
 * max 預設 1：盒子夠高就回 1，不把譜放大。跟彈的專注版面傳 FOCUS_STAFF_MAX_SCALE，盒子比譜高時放大填滿（往下取整，不會超出盒子）。
 */
export function staffBoxScale(available: number, natural: number, max = 1): number {
  if (!(available > 0) || !(natural > 0)) return 1;
  const ratio = Math.min(max, (available - 1) / natural);
  if (ratio > 0.985 && ratio < 1.025) return 1;
  if (ratio > 1) return Math.floor(ratio * 40) / 40;
  return Math.max(0.38, Math.round(ratio * 40) / 40);
}

/** 一整條捲動譜的垂直位置。音域正常時和高音譜 y=0、低音譜 y=90、高度 276 相同。 */
export function stripGeometry(extent: StaffExtent, scale = STRIP_SCALE): StripGeometry {
  const topPad = Math.max(LINE_TOP, extent.above);
  // 加線已經佔掉譜表上方時，小節號再往上挪一列，才不會壓到符頭
  const numberBand = extent.above > LINE_TOP ? 18 : 0;
  const trebleY = topPad + numberBand - LINE_TOP;
  const bassY = trebleY + extent.gap;
  const trebleTop = trebleY + LINE_TOP;
  const bassTop = bassY + LINE_TOP;
  const bassBottom = bassTop + 40;
  const bottomPad = Math.max(BOTTOM_PAD, extent.below);
  const height = Math.round((bassBottom + bottomPad) * scale);
  const staffLineYs = [trebleTop, bassTop].flatMap((top) => [0, 1, 2, 3, 4].map((i) => Math.round((top + i * 10) * scale)));
  const numberY = numberBand > 0 ? 12 : trebleY + 11;
  const cursorTop = (trebleTop - CURSOR_PAD) * scale;
  const cursorHeight = (bassBottom - trebleTop + CURSOR_PAD * 2) * scale;
  return { trebleY, bassY, trebleTop, bassBottom, numberY, height, staffLineYs, cursorTop, cursorHeight, scale };
}
