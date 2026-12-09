import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { loopRange, songPosition, songToCtx, transposeNotes, wallDuration, wrapLoop } from './playback.ts';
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
