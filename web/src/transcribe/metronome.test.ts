import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alignedFirstBeat, beatsInRange } from './metronome.ts';

test('節拍落在歌曲時間上，第一拍是重音', () => {
  const beats = beatsInRange(0, 2, 120, 4, 0);
  assert.deepEqual(
    beats.map((b) => b.songT),
    [0, 0.5, 1, 1.5],
  );
  assert.deepEqual(
    beats.map((b) => b.accent),
    [true, false, false, false],
  );
});

test('從兩拍中間開始，下一拍才響', () => {
  const beats = beatsInRange(0.2, 1.2, 60, 4, 0);
  assert.deepEqual(
    beats.map((b) => b.songT),
    [1],
  );
});

test('節奏模式的嘀嗒對齊樂譜的拍子：從練習時鐘的對照算出下一拍的 ctx 時間與重音', () => {
  // ctx 10 秒是歌曲 0 秒，120 BPM、4/4、第一拍在 0 秒，原速：ctx 10.6 之後的第一拍是歌曲 1 秒（第 3 拍）
  assert.deepEqual(alignedFirstBeat(10.6, 120, 4, 1, { ctxAt: 10, songAt: 0, origin: 0 }), { at: 11, index: 2 });
  // 放慢到 ×0.5：歌曲 1 秒在 ctx 12 秒
  assert.deepEqual(alignedFirstBeat(10.6, 120, 4, 0.5, { ctxAt: 10, songAt: 0, origin: 0 }), { at: 11, index: 1 });
  // 剛好在拍上就是這一拍（小節第一拍重音）；時鐘還沒開始走（開頭的等待）時往回數，當預備拍
  assert.deepEqual(alignedFirstBeat(12, 120, 4, 1, { ctxAt: 10, songAt: 0, origin: 0 }), { at: 12, index: 0 });
  const lead = alignedFirstBeat(9, 120, 4, 1, { ctxAt: 10, songAt: 0, origin: 0 });
  assert.deepEqual(lead, { at: 9, index: 2 });
});
