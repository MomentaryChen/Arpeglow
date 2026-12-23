/**
 * 在譜上拖一段就循環那幾小節：把時間貼齊到整數小節的純計算（staffLoop.test.ts 直接測）。
 * 小節的時間一律用 sections.ts 的 barStarts，和練習頁標題的「第 n 小節」是同一套；最後一小節到曲子結尾。
 */
import { barStarts } from '@arpeglow/midi-core/sections';
import type { Timing } from '@arpeglow/midi-core/timing';

export interface LoopRange {
  a: number;
  b: number;
}
/** 第幾小節到第幾小節（從 0 開始，含頭尾） */
export interface BarSpan {
  first: number;
  last: number;
}
/** 拖的是循環的哪一頭 */
export type LoopEdge = 'a' | 'b';

/** 浮點誤差（秒） */
const EPS = 1e-3;

/**
 * 每一條小節線的時間：第 i 小節是 [bounds[i], bounds[i + 1])，最後一個是曲子結尾。沒有小節就回空的。
 * scoreEnd：譜畫到哪（最後一小節的結尾）。檔案的長度常比最後一個音多一點，會多算出一個譜上沒有、也沒有音的小節，不讓人選到；
 * 這時最後一條線就是那個小節的開頭。
 */
export function barBounds(timing: Timing, duration: number, scoreEnd = Infinity): number[] {
  if (!(duration > 0)) return [];
  const all = [...barStarts(timing, duration), duration];
  if (all.length < 2) return [];
  const extra = all.findIndex((t, i) => i > 0 && t >= scoreEnd - EPS);
  // 猜出來的第一小節可能從負的時間開始（弱起）：歌曲從 0 開始
  return (extra > 0 ? all.slice(0, extra + 1) : all).map((t) => Math.max(0, t));
}

/** 這個時間在第幾小節（從 0 開始）。歌曲外面算最近的那一小節 */
export function barIndexAt(bounds: readonly number[], sec: number): number {
  let i = 0;
  while (i + 2 < bounds.length && bounds[i + 1] <= sec + EPS) i++;
  return i;
}

/** 從一小節拖到另一小節（往左、往右都可以） */
export const spanBetween = (from: number, to: number): BarSpan => ({ first: Math.min(from, to), last: Math.max(from, to) });

export const spanToRange = (bounds: readonly number[], s: BarSpan): LoopRange => ({ a: bounds[s.first], b: bounds[s.last + 1] });

/** 循環碰到哪幾小節。循環不一定貼齊小節（從成績的錯音設的只有一兩拍） */
export function rangeToSpan(bounds: readonly number[], r: LoopRange): BarSpan {
  const first = barIndexAt(bounds, r.a);
  return { first, last: Math.max(first, barIndexAt(bounds, r.b - 2 * EPS)) };
}

/** 把一頭移到第 bar 小節，另一頭不動；至少留一小節 */
export function moveEdge(bounds: readonly number[], s: BarSpan, edge: LoopEdge, bar: number): BarSpan {
  return edge === 'a' ? { first: Math.max(0, Math.min(s.last, bar)), last: s.last } : { first: s.first, last: Math.max(s.first, Math.min(bounds.length - 2, bar)) };
}

/** 把一頭拖到 sec：貼到最近的小節線 */
export function dragEdge(bounds: readonly number[], s: BarSpan, edge: LoopEdge, sec: number): BarSpan {
  let line = 0;
  for (let i = 1; i < bounds.length; i++) if (Math.abs(bounds[i] - sec) < Math.abs(bounds[line] - sec)) line = i;
  return moveEdge(bounds, s, edge, edge === 'a' ? line : line - 1);
}

/** 靠近邊緣多近開始捲（畫面上的 px）；捲多快（每秒幾個畫面寬） */
export const EDGE_ZONE = 56;
const EDGE_MIN = 0.2;
const EDGE_MAX = 1.1;

/**
 * 拖到左右邊緣時的捲動速度（每秒幾個畫面寬，負的往左）。x、startX、left、right 都是畫面上的 px。
 * 要往那一邊拖過才捲：從邊緣附近開始拖的時候不會馬上跑掉。
 */
export function edgeScrollSpeed(x: number, startX: number, left: number, right: number): number {
  const speed = (depth: number) => EDGE_MIN + (EDGE_MAX - EDGE_MIN) * Math.min(1, depth / EDGE_ZONE);
  if (x > right - EDGE_ZONE && x > startX) return speed(x - (right - EDGE_ZONE));
  if (x < left + EDGE_ZONE && x < startX) return -speed(left + EDGE_ZONE - x);
  return 0;
}

export const spanText = (s: BarSpan) => (s.first === s.last ? `第 ${s.first + 1} 小節` : `第 ${s.first + 1}–${s.last + 1} 小節`);
