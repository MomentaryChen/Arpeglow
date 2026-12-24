/**
 * TAB 跑道的繪圖：弦橫過整個畫面，品數是大字，滑到判定線時彈；下一小節在淡藍底上。
 *
 * 每一格都會跑，所以這裡不建立陣列、物件、漸層：排版（哪根弦、多大、下一個音是誰）在 TabLane 先算好放進 LaneScene，
 * 這裡只讀。字型字串依整數字級快取。顏色是 --sc-* 變數的計算值（readLaneColors），主題或樂器換了才重讀。
 */
import type { Practice } from '@arpeglow/midi-core/practice'; // pragma: allowlist secret
import type { RhythmPractice } from '@arpeglow/midi-core/rhythm'; // pragma: allowlist secret
import {
  BADGE_Y,
  badgeR,
  badgeX,
  burstProgress,
  digitHalf,
  LANE_PAD_TOP,
  type ChordMark,
  type JudgeFx,
  type LaneFit,
  type LaneNote,
  type LaneRows,
} from '../transcribe/tabLaneGame';

export interface LaneColors {
  paper: string;
  ink: string;
  ink2: string;
  faint: string;
  ghost: string;
  rule: string;
  next: string;
  blue: string;
  inst: string;
  ok: string;
}

const TOKENS: Record<keyof LaneColors, string> = {
  paper: '--sc-paper',
  ink: '--sc-ink',
  ink2: '--sc-ink2',
  faint: '--sc-faint',
  ghost: '--sc-ghost',
  rule: '--sc-rule',
  next: '--sc-next',
  blue: '--sc-blue',
  inst: '--sc-inst',
  ok: '--sc-v-ok',
};

/** canvas 不吃 CSS 變數：從元素的計算樣式讀 */
export function readLaneColors(el: Element): LaneColors {
  const cs = getComputedStyle(el);
  const out = {} as LaneColors;
  for (const k of Object.keys(TOKENS) as (keyof LaneColors)[]) out[k] = cs.getPropertyValue(TOKENS[k]).trim() || '#888';
  return out;
}

/** 整首排好的音（依開始時間）。索引跟 fit、ends、steps 對得上 */
export interface LaneSong {
  notes: LaneNote[];
  /** 延音畫到哪裡（同一根弦的下一個音開始就停） */
  ends: Float64Array;
  /** 到第 i 個音為止最晚的結束時間：用來找畫面左緣第一個還看得到的音 */
  reach: Float64Array;
  /** 每個音屬於練習的第幾組，不用彈的是 -1；沒在練是 null */
  steps: Int32Array | null;
  pitches: Int16Array;
  /** 使用者自己換過位置的音（tabPlaces.ts）；一個都沒有是 null */
  edited: Uint8Array | null;
  /** 跟同時的音一起按不下去的音：放在最接近的弦上，用 ✕ 標 */
  loose: { start: number; string: number }[];
}

export interface LaneScene {
  w: number;
  h: number;
  dpr: number;
  colors: LaneColors;
  strings: number;
  guitar: boolean;
  /** 弦號欄的字：由上到下，[弦號, 音名] */
  labels: readonly (readonly [string, string])[];
  gutter: number;
  rows: LaneRows;
  hitX: number;
  pxPerSec: number;
  song: LaneSong;
  fit: LaneFit;
  chords: readonly ChordMark[];
  bars: readonly number[] | null;
  /** 小節線畫在第一個音左邊多遠（px） */
  barLead: number;
  /** 音比這個長（秒）才畫延音：一般長度的音都畫的話，整條弦都是粗線 */
  holdSec: number;
  position: number;
  waiting: boolean;
  practice: Practice | null;
  rhythm: boolean;
  fx: JudgeFx | null;
  still: boolean;
  /** 現在這一小節（用來知道什麼時候翻到下一小節） */
  bar: number;
  turnedAt: number;
  /** 上一格每個音實際畫在哪個 x（停在判定線上的跟照時間算的不一樣）；沒畫是 NaN。點音符時用，畫的時候填 */
  drawn: Float32Array;
}

const TAU = Math.PI * 2;
const SYSTEM = 'system-ui, sans-serif';
const TURN_MS = 260;
const NUM: string[] = Array.from({ length: 200 }, (_, i) => String(i));
const num = (n: number) => NUM[n] ?? String(n);
const BAR_FONT = `500 14px ${SYSTEM}`;
const CHORD_FONT = `700 18px ${SYSTEM}`;
const NO_FONT = `700 16px ${SYSTEM}`;
const NO_FONT_SMALL = `700 14px ${SYSTEM}`;
const NAME_FONT = `600 13px ${SYSTEM}`;
const NAME_FONT_SMALL = `600 12px ${SYSTEM}`;
const digitFonts: string[] = [];
const digitFont = (px: number) => (digitFonts[px] ??= `700 ${px}px ${SYSTEM}`);

/** 有序陣列裡第一個 ≥ t 的位置 */
function firstReach(reach: Float64Array, t: number): number {
  let lo = 0;
  let hi = reach.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (reach[mid] >= t) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** 這一小節是第幾個（最後一個 ≤ t 的小節線）；第一條之前是 -1 */
function barAt(bars: readonly number[], t: number): number {
  let lo = 0;
  let hi = bars.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/** 字底下的紙：弦和判定線不從數字中間穿過去。跨在小節線（washX）上時左邊是紙、右邊是淡藍 */
function plate(g: CanvasRenderingContext2D, c: LaneColors, washX: number, x: number, y: number, hw: number, hh: number) {
  const l = x - hw;
  const r = x + hw;
  if (l < washX) {
    g.fillStyle = c.paper;
    g.fillRect(l, y - hh, Math.min(r, washX) - l, hh * 2);
  }
  if (r > washX) {
    g.fillStyle = c.next;
    const from = Math.max(l, washX);
    g.fillRect(from, y - hh, r - from, hh * 2);
  }
}

/** 畫一格。會更新 s.bar、s.turnedAt；回傳還有沒有動畫要接著畫 */
export function paintLane(g: CanvasRenderingContext2D, s: LaneScene, now: number): boolean {
  const { w: W, h: H, colors: c, song, fit, hitX, pxPerSec: pps, gutter, strings } = s;
  const { top, gap, digit } = s.rows;
  const pos = s.position;
  /** 0 弦（最粗）的 y；第 i 弦是 base - i * gap。時間 t 的 x 是 hitX + (t - pos) * pps。直接寫開，不每格建立函式 */
  const base = top + (strings - 1) * gap;
  const tLeft = s.position - hitX / pps;
  const tRight = s.position + (W - hitX) / pps;
  let moving = false;

  g.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
  g.globalAlpha = 1;
  g.fillStyle = c.paper;
  g.fillRect(0, 0, W, H);

  // 下一小節：淡藍底從下一條小節線一直到右邊，邊緣是藍線。翻到新的小節時底從判定線退回去（減少動態效果時直接換）
  let washX = W + 1;
  const bars = s.bars;
  if (bars && bars.length) {
    const bar = barAt(bars, s.position + s.barLead / pps);
    if (bar !== s.bar) {
      s.turnedAt = bar === s.bar + 1 && s.bar >= 0 && !s.still ? now : -Infinity;
      s.bar = bar;
    }
    if (bar + 1 < bars.length) {
      const target = Math.max(hitX, (hitX + (bars[bar + 1] - pos) * pps) - s.barLead);
      const p = Math.min(1, (now - s.turnedAt) / TURN_MS);
      const e = 1 - (1 - p) * (1 - p);
      washX = hitX + (target - hitX) * e;
      if (p < 1) moving = true;
    }
    if (washX < W) {
      g.fillStyle = c.next;
      g.fillRect(washX, 0, W - washX, H);
    }
    // 小節線與小節數
    g.font = BAR_FONT;
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    for (let i = Math.max(0, barAt(bars, tLeft)); i < bars.length && bars[i] <= tRight + 1; i++) {
      const x = (hitX + (bars[i] - pos) * pps) - s.barLead;
      if (x < gutter || x > W) continue;
      if (i !== bar + 1) {
        g.fillStyle = c.rule;
        g.fillRect(Math.round(x), top, 1.5, base - top);
      }
      g.fillStyle = c.ink2;
      g.fillText(num(i + 1), x + 6, H - 5);
    }
  }

  // 弦：越粗的弦畫得越粗，橫過整個畫面
  g.fillStyle = c.rule;
  for (let i = 0; i < strings; i++) {
    const th = s.guitar ? 1.4 + (strings - 1 - i) * 0.5 : 2;
    g.fillRect(gutter, (base - i * gap) - th / 2, W - gutter, th);
  }

  // 判定線：樂器色，上面一個小三角
  const lineW = Math.max(4, Math.min(8, gap * 0.07));
  // 有和弦名稱時不畫三角形，把上面讓給名稱
  const named = s.chords.length > 0;
  const lineTop = Math.max(named ? LANE_PAD_TOP - 5 : 16, top - gap * 0.62);
  g.fillStyle = c.inst;
  g.fillRect(hitX - lineW / 2, lineTop, lineW, base + gap * 0.45 - lineTop);
  if (!named) {
    g.beginPath();
    g.moveTo(hitX - 10, lineTop - 12);
    g.lineTo(hitX + 10, lineTop - 12);
    g.lineTo(hitX, lineTop + 2);
    g.fill();
  }

  // 下一小節的邊：在字的紙片下面，跨在邊上的字才看得清楚
  if (washX < W) {
    g.fillStyle = c.blue;
    g.fillRect(washX - 1.5, 0, 3, H);
  }

  const p = s.practice;
  const pulse = s.still ? 1 : 0.5 + 0.5 * Math.sin((now / 1000) * TAU * 1.2);
  const { notes, ends, steps } = song;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';

  // 延音先畫（在所有品數下面）
  s.drawn.fill(NaN);
  const first = firstReach(song.reach, tLeft);
  for (let i = first; i < notes.length; i++) {
    const n = notes[i];
    if (n.start > tRight) break;
    if (ends[i] < tLeft) continue;
    const x0 = Math.max(gutter, (hitX + (n.start - pos) * pps) + fit.size[i] * digitHalf(n.fret));
    const x1 = (hitX + (ends[i] - pos) * pps) - 6;
    if (ends[i] - n.start < s.holdSec || x1 <= x0) continue;
    const past = steps !== null && p !== null && steps[i] >= 0 && steps[i] < p.idx;
    g.globalAlpha = past ? 0.4 : 1;
    g.fillStyle = c.ink2;
    const th = Math.max(4, gap * 0.06);
    g.fillRect(x0, (base - n.string * gap) - th / 2, x1 - x0, th);
  }
  g.globalAlpha = 1;

  for (let i = first; i < notes.length; i++) {
    const n = notes[i];
    let fz = fit.size[i];
    if (n.start > tRight + (fz * 0.7) / pps) break;
    if (ends[i] < tLeft) continue;
    const x0 = (hitX + (n.start - pos) * pps);
    const sounding = n.start <= s.position && ends[i] > s.position;
    const step = steps ? steps[i] : -1;

    let target = false;
    let held = false;
    let judged = false;
    let missed = false;
    if (p && step >= 0) {
      if (step === p.idx) {
        target = true;
        held = p.hit.has(song.pitches[i]);
      } else if (s.rhythm) {
        const r = (p as RhythmPractice).result(step);
        judged = r !== undefined;
        missed = r?.verdict === 'missed';
      } else judged = step < p.idx;
    }

    // 還在響（或正在等你彈）的音停在判定線上，直到同一根弦的下一個音推過來
    let x = x0;
    if ((sounding || (target && !s.rhythm)) && x0 < hitX && !missed) {
      const j = fit.next[i];
      x = hitX;
      if (j >= 0) x = Math.min(x, (hitX + (notes[j].start - pos) * pps) - fz * (fit.badge[i] ? badgeX(n.fret) + 0.27 : digitHalf(n.fret)) - fit.size[j] * digitHalf(notes[j].fret) - 4);
      x = Math.max(x, x0);
    }
    const past = x < hitX - 1 && !target;
    let alpha = 1;
    if (p && step < 0) alpha = 0.35;
    else if (missed) alpha = 0.55;
    // 走過判定線的往左淡出，不會撞到弦號
    if (x < hitX) alpha *= Math.max(0, Math.min(1, (x - gutter - fz * 0.2) / Math.max(1, (hitX - gutter) * 0.45)));
    if (alpha <= 0.02) continue;
    s.drawn[i] = x;
    if (x === hitX && (target || sounding) && (fit.next[i] < 0 || (notes[fit.next[i]].start - s.position) * pps > fz * 1.6)) fz = Math.min(fz * 1.12, digit * 1.05);

    const y = (base - n.string * gap);
    const size = Math.round(fz);
    g.globalAlpha = 1;
    plate(g, c, washX, x, y, fz * (digitHalf(n.fret) + 0.05), Math.min(fz * 0.44, gap * 0.46));
    if (target && s.waiting && !held) {
      // 正在等這個音：樂器色的圈慢慢呼吸
      g.globalAlpha = 0.45 + 0.55 * pulse;
      g.strokeStyle = c.inst;
      g.lineWidth = 4;
      g.beginPath();
      g.arc(x, y, Math.min(gap * 0.5, fz * 0.56), 0, TAU);
      g.stroke();
      moving = moving || !s.still;
    } else if (held) {
      g.globalAlpha = 1;
      g.strokeStyle = c.ok;
      g.lineWidth = 4;
      g.beginPath();
      g.arc(x, y, Math.min(gap * 0.5, fz * 0.56), 0, TAU);
      g.stroke();
    }
    g.globalAlpha = alpha;
    g.fillStyle = past || judged ? c.faint : c.ink;
    g.font = digitFont(size);
    g.fillText(num(n.fret), x, y + size * 0.355);

    if (song.edited?.[i]) {
      // 使用者換過位置的音：左上角一個實心菱形（形狀，不是只用顏色）
      const r = Math.max(4.5, fz * 0.09);
      const ex = x - fz * digitHalf(n.fret) - r * 0.6;
      const ey = y - Math.min(fz * 0.36, gap * 0.4);
      g.beginPath();
      g.moveTo(ex, ey - r);
      g.lineTo(ex + r, ey);
      g.lineTo(ex, ey + r);
      g.lineTo(ex - r, ey);
      g.fill();
    }
    if (fit.badge[i]) {
      const r = badgeR(fz);
      const bx = x + fz * badgeX(n.fret);
      const by = y + fz * BADGE_Y;
      g.fillStyle = c.paper;
      g.strokeStyle = c.ink;
      g.lineWidth = Math.max(2, r * 0.16);
      g.beginPath();
      g.arc(bx, by, r - g.lineWidth / 2, 0, TAU);
      g.fill();
      g.stroke();
      const f = Math.max(12, Math.round(r * 1.35));
      g.fillStyle = c.ink;
      g.font = digitFont(f);
      g.fillText(num(n.finger), bx, by + f * 0.355);
    }
  }
  g.globalAlpha = 1;

  // 按不下去的音：虛線圓加 ✕，不寫品數
  for (let i = 0; i < song.loose.length; i++) {
    const n = song.loose[i];
    if (n.start > tRight) break;
    const x = (hitX + (n.start - pos) * pps);
    if (x < gutter + 12) continue;
    const r = Math.min(gap * 0.36, 22);
    const y = (base - n.string * gap);
    plate(g, c, washX, x, y, r, r);
    g.strokeStyle = c.ink2;
    g.lineWidth = 2;
    const k = r * 0.42;
    g.beginPath();
    g.arc(x, y, r - 1, 0, TAU);
    g.moveTo(x - k, y - k);
    g.lineTo(x + k, y + k);
    g.moveTo(x + k, y - k);
    g.lineTo(x - k, y + k);
    g.stroke();
  }

  // 彈中：判定線上那幾根弦爆開一圈；減少動態效果時是一圈不動的
  const fx = s.fx;
  if (fx && fx.kind !== 'missed' && fx.kind !== 'wrong' && steps) {
    const age = now - fx.at;
    const bp = burstProgress(age);
    if (s.still ? age < 900 && fx.kind === 'hit' : bp !== null) {
      const grow = s.still ? 0.15 : (bp ?? 0) * 0.7;
      g.globalAlpha = s.still ? 1 : 1 - (bp ?? 0);
      g.strokeStyle = c.inst;
      g.lineWidth = s.still ? 3 : 5 * (1 - (bp ?? 0)) + 1;
      for (let i = first; i < notes.length && notes[i].start <= tRight; i++) {
        if (steps[i] !== fx.index) continue;
        g.beginPath();
        g.arc(hitX, (base - notes[i].string * gap), Math.min(gap * 0.5, digit * 0.56) * (1 + grow), 0, TAU);
        g.stroke();
      }
      g.globalAlpha = 1;
      if (!s.still) moving = true;
    }
  }

  // 和弦名稱：弦的上面
  if (s.chords.length) {
    g.font = CHORD_FONT;
    g.fillStyle = c.ink;
    for (let i = 0; i < s.chords.length; i++) {
      const m = s.chords[i];
      if (m.time > tRight + 1) break;
      const x = (hitX + (m.time - pos) * pps);
      if (x < gutter + 14) continue;
      g.globalAlpha = x < hitX - 12 ? 0.4 : 1;
      g.fillText(m.name, x, LANE_PAD_TOP - 10);
    }
    g.globalAlpha = 1;
  }

  // 弦號欄：第幾弦、空弦音。蓋在走過頭的音上面
  g.fillStyle = c.paper;
  g.fillRect(0, 0, gutter, H);
  g.textAlign = 'left';
  const small = gutter < 50;
  for (let i = 0; i < strings; i++) {
    // 弦擠在一起（手機橫放又打開指板）：只標頭尾兩條，字才不會疊在一起
    if (gap < 12 && i > 0 && i < strings - 1) continue;
    const y = top + i * gap;
    const label = s.labels[i];
    const stacked = small && label[1].length > 1;
    g.fillStyle = c.ink;
    g.font = small ? NO_FONT_SMALL : NO_FONT;
    g.fillText(label[0], 6, y + (stacked ? -1 : 5.5));
    g.fillStyle = c.ink2;
    g.font = small ? NAME_FONT_SMALL : NAME_FONT;
    if (stacked) g.fillText(label[1], 6, y + 13);
    else g.fillText(label[1], small ? 17 : 19, y + 5);
  }
  return moving;
}

/**
 * 點在跑道的 (x, y) 上是哪個音：先找那根弦附近（至少 44 px 見方）最近的一個。
 * 回傳 song.notes 的索引；按不下去的音（✕）是 -2 - loose 的索引；沒點到是 -1
 */
export function laneHit(s: LaneScene, x: number, y: number): number {
  const { top, gap } = s.rows;
  const base = top + (s.strings - 1) * gap;
  const reachY = Math.max(22, gap / 2);
  let best = -1;
  let near = Infinity;
  const consider = (i: number, nx: number, string: number, half: number) => {
    const dx = Math.abs(x - nx);
    const dy = Math.abs(y - (base - string * gap));
    if (!(dx <= Math.max(22, half)) || dy > reachY || nx < s.gutter) return;
    const d = dx + dy * 2;
    if (d < near) {
      near = d;
      best = i;
    }
  };
  s.song.notes.forEach((n, i) => consider(i, s.drawn[i], n.string, s.fit.size[i] * 0.6));
  s.song.loose.forEach((n, i) => consider(-2 - i, s.hitX + (n.start - s.position) * s.pxPerSec, n.string, 22));
  return best;
}
