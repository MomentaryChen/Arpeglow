import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawPedalLane, firstPedalSpan, PEDAL_LANE_W } from './pedalLane';

const spans = [
  { from: 0, to: 1 },
  { from: 2, to: 3 },
  { from: 5, to: 9 },
];

test('firstPedalSpan：第一個還沒結束的區間', () => {
  assert.equal(firstPedalSpan(spans, -1), 0);
  assert.equal(firstPedalSpan(spans, 1), 1, '剛好結束的不算');
  assert.equal(firstPedalSpan(spans, 2.5), 1);
  assert.equal(firstPedalSpan(spans, 4), 2);
  assert.equal(firstPedalSpan(spans, 9), 3);
  assert.equal(firstPedalSpan([], 0), 0);
});

test('drawPedalLane：只畫畫面內的區間，貼在最右邊', () => {
  const rects: number[][] = [];
  const g = { globalAlpha: 1, fillStyle: '', fillRect: (...a: number[]) => rects.push(a) } as unknown as CanvasRenderingContext2D;
  // 位置 2.5 秒、每秒 100 px、高 300：畫面是 2.5–5.5 秒
  drawPedalLane(g, spans, 2.5, 100, 800, 300, '#888');
  assert.deepEqual(rects, [
    [800 - PEDAL_LANE_W - 1, 250, PEDAL_LANE_W, 50],
    [800 - PEDAL_LANE_W - 1, 0, PEDAL_LANE_W, 50],
  ]);
  assert.equal(g.globalAlpha, 1, '畫完把透明度還原');
  rects.length = 0;
  drawPedalLane(g, [], 0, 100, 800, 300, '#888');
  assert.equal(rects.length, 0);
});
