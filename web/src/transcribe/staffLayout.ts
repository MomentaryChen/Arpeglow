import { staffStep } from '@arpeglow/midi-core/score'; // pragma: allowlist secret

/**
 * 大譜表上下要留多少（VexFlow 單位）。捲動譜和全譜共用同一套加線／符桿算法。
 * above：高音譜第一條線再往上。gap：高音譜 Stave 的 y 到低音譜 Stave 的 y。
 * below：低音譜最後一條線再往下。
 *
 * 兩種譜的兩行距離分開設定：捲動譜邊彈邊看，兩行拉得比較開（DEFAULT_STAVE_GAP、STRIP_INNER_PAD）；
 * 全譜和匯出用 FULL_SCORE_STAVE_GAP（100）和 INNER_PAD，一頁放得下的行數才不變。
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
/** 加線之間再留一點，避免兩行的符桿貼在一起（全譜） */
const INNER_PAD = 24;
/** 捲動譜的同一段留白：大一點，中間有加線的曲子（大部分的曲子）兩行才真的分得開 */
export const STRIP_INNER_PAD = 44;
const EDGE_PAD = 8;
/** 符桿、符槓外面留的空間 */
const STEM_PAD = 4;

/** 捲動譜兩行 Stave 至少的距離（譜線間 70） */
export const DEFAULT_STAVE_GAP = 110;
/** 全譜兩行 Stave 原本的距離：譜線間至少 60，再加高音譜的 40 */
export const FULL_SCORE_STAVE_GAP = 100;
/** 捲動譜整張放大的倍數（線距 12.5px） */
export const STRIP_SCALE = 1.25;
/** 專注版面的同一個倍數：畫面上的大小由外層的 CSS zoom 決定（FOCUS_STAFF_MAX_SCALE、FOCUS_MIN_WIDTH 都以這個大小為準） */
export const FOCUS_STRIP_SCALE = 1.15;

export interface StaffExtent {
  above: number;
  gap: number;
  below: number;
  /** 捲動譜：和弦、符槓的符桿要的上、下空間（stripExtent）。符桿在小節號右邊，上面不必再讓出小節號那一列 */
  stemAbove?: number;
  stemBelow?: number;
  /** 標指法時疊在音符外面的數字要的上、下空間（above、below 已經含這段，stemAbove、stemBelow 沒有） */
  fingerAbove?: number;
  fingerBelow?: number;
}

/** 高音譜、低音譜上的 MIDI 音高（休止符不要放進來）。fifths 是調號。距離預設是全譜的，捲動譜用 stripExtent。 */
export function grandStaffExtent(
  treble: readonly number[],
  bass: readonly number[],
  fifths: number,
  minGap = FULL_SCORE_STAVE_GAP,
  innerPad = INNER_PAD,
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
    gap: Math.max(minGap, inner + innerPad + 40),
    below: Math.max(0, below) * STEP + EDGE_PAD,
  };
}

export function extentOfMeasures(
  measures: readonly { treble: readonly { pitches: readonly number[] }[]; bass: readonly { pitches: readonly number[] }[] }[],
  fifths: number,
  minGap = FULL_SCORE_STAVE_GAP,
  innerPad = INNER_PAD,
): StaffExtent {
  const treble: number[] = [];
  const bass: number[] = [];
  for (const m of measures) {
    for (const ev of m.treble) treble.push(...ev.pitches);
    for (const ev of m.bass) bass.push(...ev.pitches);
  }
  return grandStaffExtent(treble, bass, fifths, minGap, innerPad);
}

interface StripMeasure {
  start: number;
  den: number;
  treble: readonly { start: number; dur: number; pitches: readonly number[] }[];
  bass: readonly { start: number; dur: number; pitches: readonly number[] }[];
}

/**
 * 捲動譜要的空間。grandStaffExtent 一個音一個音看，算不到和弦、符槓的符桿：低音帶著高音一起朝上（或反過來）時，
 * 符桿會從最高的音再往上 7 級。捲動譜上下的留白比較少，要另外算這種符桿。
 */
export function stripExtent(measures: readonly StripMeasure[], fifths: number): StaffExtent {
  const base = extentOfMeasures(measures, fifths, DEFAULT_STAVE_GAP, STRIP_INNER_PAD);
  let up = 0;
  let down = 0;
  for (const m of measures) {
    // 同一拍（八分音符為單位的拍號是三個八分音符）的八分音符以下連成一條符槓，方向照 VexFlow：整組的音離中線的總和
    const beam = m.den === 8 ? 6 : 4;
    for (const staff of ['treble', 'bass'] as const) {
      const mid = staff === 'treble' ? TREBLE_MID : BASS_MID;
      const groups = new Map<string, { lo: number; hi: number; weight: number }>();
      for (const ev of m[staff]) {
        if (!ev.pitches.length) continue;
        const steps = ev.pitches.map((p) => staffStep(p, fifths));
        const key = ev.dur < 4 ? `b${Math.floor((ev.start - m.start) / beam)}` : `n${ev.start}`;
        const g = groups.get(key) ?? { lo: Infinity, hi: -Infinity, weight: 0 };
        const lo = Math.min(...steps);
        const hi = Math.max(...steps);
        const weight = ev.dur < 4 ? steps.reduce((sum, st) => sum + st - mid, 0) : lo + hi - 2 * mid;
        groups.set(key, { lo: Math.min(g.lo, lo), hi: Math.max(g.hi, hi), weight: g.weight + weight });
      }
      for (const { lo, hi, weight } of groups.values()) {
        if (staff === 'treble' && weight < 0) up = Math.max(up, hi + STEM - TREBLE_TOP_STEP);
        if (staff === 'bass' && weight >= 0) down = Math.max(down, BASS_BOTTOM_STEP - (lo - STEM));
      }
    }
  }
  return { ...base, stemAbove: up * STEP + STEM_PAD, stemBelow: down * STEP + STEM_PAD };
}

/** VexFlow 的 Stave y 到第一條線的距離（固定，不是留白） */
const LINE_TOP = 40;
/** 捲動譜上下的留白（VexFlow 單位） */
export interface StripPads {
  /** 高音譜第一條線上面、低音譜最後一條線下面至少留的空間。加線比這段長才把譜加高 */
  top: number;
  bottom: number;
  /** 和弦、符槓的符桿最多可以把上下撐到這麼多 */
  stemTop: number;
  stemBottom: number;
}
const STRIP_PADS: StripPads = { top: 40, bottom: 50, stemTop: Infinity, stemBottom: Infinity };
/** 小節號的基線，和它在最高的音上面佔掉的一列 */
const NUMBER_Y = 11;
const NUMBER_ROW = 10;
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

/**
 * 跟彈的專注版面：譜最多放大到自然大小的這麼多倍。橫向的疏密另外算（focusPxPerSec），放大不會讓一次看得到的拍子變少
 */
export const FOCUS_STAFF_MAX_SCALE = 3;
/** 專注版面：譜（放大後）至少要有這麼寬（px，放大前的單位）才放大到這個倍數，窄的視窗不要只剩譜號 */
export const FOCUS_MIN_WIDTH = 460;
/**
 * 專注版面：盒子高度固定，上下多留的都會讓整張譜變小，所以只留小節號、譜號和播放線頭尾的空間，高度讓給兩行中間。
 * 很長的符桿最多撐到 40／36：為了少數幾個音把整首的譜縮小不划算，超過的符桿尾端會被裁掉一點
 */
export const FOCUS_PADS: StripPads = { top: 28, bottom: 26, stemTop: 40, stemBottom: 36 };
/** 專注版面：播放線右邊大約看得到幾拍（原型大約 5–6 拍） */
export const FOCUS_BEATS_AHEAD = 5.5;
/** 專注版面：常見的最短音符間距至少這麼多 px（放大前），密的曲子寧可少看幾拍，符頭也不要擠在一起 */
export const FOCUS_MIN_NOTE_GAP = 22;

/**
 * 專注版面每秒幾 px（放大前的單位）：播放線右邊 aheadPx 放得下大約 FOCUS_BEATS_AHEAD 拍；
 * 但常見的最短音符間距（shortGapSec）不能小於 FOCUS_MIN_NOTE_GAP。
 */
export function focusPxPerSec(aheadPx: number, secPerBeat: number, shortGapSec: number): number {
  const want = secPerBeat > 0 && aheadPx > 0 ? aheadPx / FOCUS_BEATS_AHEAD / secPerBeat : 180;
  const floor = shortGapSec > 0 ? FOCUS_MIN_NOTE_GAP / shortGapSec : 0;
  return Math.round(Math.max(40, Math.min(600, Math.max(want, floor))));
}

/**
 * 常見的最短音符間距（秒）：每一行譜相鄰兩個音的開始時間差，取第 10 百分位（偶爾一個很快的音不要拖累整首）。
 * starts：每一行譜的音（不含休止符）的開始時間（秒），各自排序過。沒有間距時回 0
 */
export function shortNoteGap(starts: readonly (readonly number[])[]): number {
  const gaps: number[] = [];
  for (const list of starts) for (let i = 1; i < list.length; i++) if (list[i] - list[i - 1] > 1e-4) gaps.push(list[i] - list[i - 1]);
  if (!gaps.length) return 0;
  gaps.sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length * 0.1)];
}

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

/**
 * 一整條捲動譜的垂直位置。音域正常時高音譜 y=0、低音譜 y=110。
 * pads：上下的留白，專注版面傳 FOCUS_PADS。加線、指法比留白長時照樣撐開
 */
export function stripGeometry(extent: StaffExtent, scale = STRIP_SCALE, pads = STRIP_PADS): StripGeometry {
  // 最高的音上面再留小節號那一列，才不會壓到符頭
  const trebleTop = Math.max(pads.top, extent.above + NUMBER_ROW, Math.min(pads.stemTop, extent.stemAbove ?? 0) + (extent.fingerAbove ?? 0));
  const trebleY = trebleTop - LINE_TOP;
  const bassY = trebleY + extent.gap;
  const bassTop = bassY + LINE_TOP;
  const bassBottom = bassTop + 40;
  const bottomPad = Math.max(pads.bottom, extent.below, Math.min(pads.stemBottom, extent.stemBelow ?? 0) + (extent.fingerBelow ?? 0));
  const height = Math.round((bassBottom + bottomPad) * scale);
  const staffLineYs = [trebleTop, bassTop].flatMap((top) => [0, 1, 2, 3, 4].map((i) => Math.round((top + i * 10) * scale)));
  const cursorTop = (trebleTop - CURSOR_PAD) * scale;
  const cursorHeight = (bassBottom - trebleTop + CURSOR_PAD * 2) * scale;
  return { trebleY, bassY, trebleTop, bassBottom, numberY: NUMBER_Y, height, staffLineYs, cursorTop, cursorHeight, scale };
}
