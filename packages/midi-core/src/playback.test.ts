import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { activeLoop, clampPlaybackRate, LOOP_MIN_GAP_SEC, PLAYBACK_RATES, scaleDt, songToWall } from './playback.ts';

describe('clampPlaybackRate', () => {
  test('四個檔位原樣通過', () => {
    for (const r of PLAYBACK_RATES) assert.equal(clampPlaybackRate(r), r);
  });

  test('其他值回到 1', () => {
    for (const r of [0, 0.25, 0.6, 1.5, 2, -1, NaN, Infinity, -Infinity]) assert.equal(clampPlaybackRate(r), 1);
  });
});

describe('scaleDt / songToWall', () => {
  test('牆鐘時間乘上速度才是歌曲時間', () => {
    assert.equal(scaleDt(1, 0.5), 0.5);
    assert.equal(scaleDt(2, 0.75), 1.5);
    assert.equal(scaleDt(1, 1), 1);
    assert.equal(scaleDt(0.8, 1.25), 1);
  });

  test('歌曲時間除以速度才是牆鐘（排程）', () => {
    assert.equal(songToWall(1, 0.5), 2);
    assert.equal(songToWall(1.25, 1.25), 1);
    assert.equal(songToWall(0, 0.75), 0);
  });

  test('兩個方向互為反運算', () => {
    for (const r of PLAYBACK_RATES) {
      assert.ok(Math.abs(scaleDt(songToWall(1.2, r), r) - 1.2) < 1e-12);
      assert.ok(Math.abs(songToWall(scaleDt(0.4, r), r) - 0.4) < 1e-12);
    }
  });

  test('不合法的速度當 1；不是有限數的時間差當 0', () => {
    assert.equal(scaleDt(1.5, 99), 1.5);
    assert.equal(songToWall(1.5, 0), 1.5);
    assert.equal(scaleDt(NaN, 0.5), 0);
    assert.equal(scaleDt(Infinity, 1), 0);
    assert.equal(songToWall(NaN, 1.25), 0);
  });
});

describe('activeLoop', () => {
  test('兩邊都有，而且 B 比 A 晚超過 0.2 秒，才循環', () => {
    assert.deepEqual(activeLoop(1, 2), { a: 1, b: 2 });
    assert.deepEqual(activeLoop(0, LOOP_MIN_GAP_SEC + 0.01), { a: 0, b: LOOP_MIN_GAP_SEC + 0.01 });
  });

  test('只設一邊、顛倒、剛好 0.2 秒、或不是有限數，都不循環', () => {
    assert.equal(activeLoop(1, null), null);
    assert.equal(activeLoop(null, 2), null);
    assert.equal(activeLoop(null, null), null);
    assert.equal(activeLoop(5, 3), null);
    assert.equal(activeLoop(1, 1 + LOOP_MIN_GAP_SEC), null);
    assert.equal(activeLoop(1, 1), null);
    assert.equal(activeLoop(Number.NaN, 2), null);
    assert.equal(activeLoop(0, Number.POSITIVE_INFINITY), null);
  });
});
