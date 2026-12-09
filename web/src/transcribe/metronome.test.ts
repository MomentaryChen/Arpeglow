import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beatsInRange } from './metronome.ts';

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
