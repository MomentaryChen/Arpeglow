import type { PedalSpan } from '@arpeglow/midi-core/recording';

/** 瀑布右邊踏板條的寬度（px） */
export const PEDAL_LANE_W = 5;

/** 第一個 to > t 的區間（spans 依時間排序、不重疊） */
export function firstPedalSpan(spans: readonly PedalSpan[], t: number): number {
  let lo = 0;
  let hi = spans.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (spans[mid].to <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * 曲子的延音踏板：在瀑布最右邊畫一條細細的直條，踩著的那段跟音符一起往下落，碰到琴鍵上緣就是正在踩。
 * 每格只畫畫面內的幾段 fillRect（二分搜尋找起點），沒有漸層、沒有 sprite。
 */
export function drawPedalLane(
  g: CanvasRenderingContext2D,
  spans: readonly PedalSpan[],
  position: number,
  pxPerSec: number,
  W: number,
  H: number,
  /** 填色（CSS 顏色字串，呼叫端先組好，不每格拼字串） */
  fill: string,
) {
  if (!spans.length) return;
  const tTop = position + H / pxPerSec;
  const x = W - PEDAL_LANE_W - 1;
  g.globalAlpha = 0.7;
  g.fillStyle = fill;
  for (let i = firstPedalSpan(spans, position); i < spans.length; i++) {
    const s = spans[i];
    if (s.from > tTop) break;
    const yTop = Math.max(0, H - (s.to - position) * pxPerSec);
    const yBottom = Math.min(H, H - (s.from - position) * pxPerSec);
    if (yBottom - yTop >= 1) g.fillRect(x, yTop, PEDAL_LANE_W, yBottom - yTop);
  }
  g.globalAlpha = 1;
}
