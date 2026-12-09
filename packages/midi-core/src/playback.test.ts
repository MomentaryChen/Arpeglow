import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { loopAroundMiss, loopRange, MIN_LOOP_SEC, songPosition, songToCtx, stepNoteEnd, transposeNotes, wallDuration, wrapLoop } from './playback.ts';
import type { Note } from './note.ts';

const n = (pitch: number): Note => ({ pitch, start: 0, duration: 1, velocity: 0.8 });

describe('播放速度', () => {
  test('半速時，音訊時鐘走 2 秒，歌曲只走 1 秒', () => {
    assert.equal(songPosition(10, 2, 0.5, 30), 11);
  });

  test('歌曲時間換回音訊時鐘：半速的下一秒在 2 秒之後', () => {
    assert.equal(songToCtx(5, 11, 10, 0.5), 7);
  });

  test('音要響的牆鐘時間跟速度成反比', () => {
    assert.equal(wallDuration(1, 0.5), 2);
    assert.equal(wallDuration(1, 1), 1);
  });

  test('不會播超過曲子長度', () => {
    assert.equal(songPosition(0, 100, 1.25, 8), 8);
  });
});

describe('循環', () => {
  test('A、B 對調後仍是由早到晚', () => {
    assert.deepEqual(loopRange(8, 4), { a: 4, b: 8 });
  });

  test('太短或少一邊就不循環', () => {
    assert.equal(loopRange(1, 1.1), null);
    assert.equal(loopRange(1, null), null);
  });

  test('播到 B 回到 A', () => {
    assert.equal(wrapLoop(8, { a: 4, b: 8 }), 4);
    assert.equal(wrapLoop(5, { a: 4, b: 8 }), 5);
    assert.equal(wrapLoop(9, null), 9);
  });
});

describe('彈錯的那一拍', () => {
  test('從 waitAt 往前一點，結束在下一組和音結束比較早的那個', () => {
    assert.deepEqual(loopAroundMiss(2, 3, 2.4, 10), { a: 1.5, b: 2.4 });
    assert.deepEqual(loopAroundMiss(2, 2.3, 6, 10), { a: 1.5, b: 2.3 });
    assert.deepEqual(loopAroundMiss(2, null, 2.8, 10), { a: 1.5, b: 2.8 });
  });

  test('最短 MIN_LOOP_SEC，而且不超出曲子', () => {
    const early = loopAroundMiss(0.05, 0.1, 0.08, 10);
    assert.deepEqual(early, { a: 0, b: MIN_LOOP_SEC });
    const end = loopAroundMiss(9.9, null, 9.95, 10);
    assert.ok(end.b <= 10);
    assert.ok(end.b - end.a >= MIN_LOOP_SEC - 1e-9);
    assert.ok(loopRange(end.a, end.b));
    // 曲子在這一拍之前就結束：整段拉回曲子裡，長度仍夠
    const clipped = loopAroundMiss(5, 5.1, 5.05, 4.6);
    assert.equal(clipped.b, 4.6);
    assert.ok(Math.abs(clipped.a - (4.6 - MIN_LOOP_SEC)) < 1e-9);
    assert.ok(loopRange(clipped.a, clipped.b));
  });

  test('這一組的音最晚結束的時間', () => {
    const notes = [
      { pitch: 60, start: 0, duration: 0.4, velocity: 1 },
      { pitch: 64, start: 0.02, duration: 1.5, velocity: 1 },
      { pitch: 67, start: 1, duration: 0.3, velocity: 1 },
    ];
    assert.equal(stepNoteEnd(notes, { time: 0, waitAt: 0.02, pitches: [60, 64] }), 1.52);
    assert.equal(stepNoteEnd(notes, { time: 1, waitAt: 1, pitches: [67] }), 1.3);
  });
});

describe('移調', () => {
  test('升兩個半音，0 個半音沿用原陣列', () => {
    const notes = [n(60)];
    assert.equal(transposeNotes(notes, 0), notes);
    assert.equal(transposeNotes(notes, 2)[0].pitch, 62);
  });

  test('停在音域兩端，半音數限制在 ±12', () => {
    assert.equal(transposeNotes([n(126)], 5)[0].pitch, 127);
    assert.equal(transposeNotes([n(2)], -5)[0].pitch, 0);
    assert.equal(transposeNotes([n(60)], 40)[0].pitch, 72);
  });
});
