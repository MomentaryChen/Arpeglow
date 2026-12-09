import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Note } from './note.ts';
import { buildSteps, Practice } from './practice.ts';

const n = (pitch: number, start: number, duration = 0.4): Note => ({ pitch, start, duration, velocity: 0.7 });

// 右手 C–E–G 和弦（音頭差 20 ms）、左手 C3，接著右手 D、左手 G2
const song = [n(48, 0), n(60, 0), n(64, 0.01), n(67, 0.02), n(62, 1), n(43, 1.5)];

describe('buildSteps', () => {
  test('50 ms 內同時開始的音為一組，停在最後一個音頭', () => {
    const steps = buildSteps(song, 'both');
    assert.deepEqual(steps, [
      { time: 0, waitAt: 0.02, pitches: [48, 60, 64, 67] },
      { time: 1, waitAt: 1, pitches: [62] },
      { time: 1.5, waitAt: 1.5, pitches: [43] },
    ]);
  });

  test('左右手：中央 C（60）以上右手', () => {
    assert.deepEqual(
      buildSteps(song, 'right').map((s) => s.pitches),
      [[60, 64, 67], [62]],
    );
    assert.deepEqual(
      buildSteps(song, 'left').map((s) => s.pitches),
      [[48], [43]],
    );
  });

  test('同一組裡重複的音只算一次', () => {
    assert.deepEqual(buildSteps([n(60, 0), n(60, 0.01)], 'both')[0].pitches, [60]);
  });
});

describe('Practice', () => {
  test('和弦要整組彈對才前進，順序不限', () => {
    const p = new Practice(buildSteps(song, 'both'), 'both');
    assert.equal(p.press(67, 0), 'hit');
    assert.equal(p.press(48, 10), 'hit');
    assert.equal(p.press(60, 20), 'hit');
    assert.equal(p.idx, 0);
    assert.equal(p.press(64, 30), 'step');
    assert.equal(p.idx, 1);
    assert.deepEqual([...p.hit], [], '進到下一組時清空');
  });

  test('錯音標紅直到放開，計入統計但不清掉已彈對的音', () => {
    const p = new Practice(buildSteps(song, 'right'), 'right');
    p.press(60, 0);
    assert.equal(p.press(61, 100), 'wrong');
    assert.deepEqual([...p.wrong], [61]);
    assert.equal(p.release(61), true);
    assert.deepEqual([...p.wrong], []);
    p.press(64, 200);
    assert.equal(p.press(67, 300), 'step');
    assert.equal(p.press(62, 1300), 'step');
    assert.equal(p.finished, true);
    assert.deepEqual(p.stats(5000), { startStep: 0, totalSteps: 2, steps: 2, cleanSteps: 1, correct: 4, wrong: 1, accuracy: 0.8, elapsedMs: 1300, misses: [61] });
  });

  test('只練右手：按到左手音域的鍵不算錯', () => {
    const p = new Practice(buildSteps(song, 'right'), 'right');
    assert.equal(p.press(48, 0), 'ignored');
    assert.equal(p.stats(0).wrong, 0);
  });

  test('同一組重複按同一個鍵不算；同音連彈要重新按', () => {
    const p = new Practice(buildSteps([n(60, 0), n(60, 1)], 'both'), 'both');
    assert.equal(p.press(60, 0), 'step');
    assert.equal(p.idx, 1, '上一組按著的鍵不會自動算進下一組');
    assert.equal(p.press(60, 1000), 'step');
    assert.equal(p.finished, true);
    assert.equal(p.press(60, 2000), 'ignored');
  });

  test('advance：播放停在目前這一組，彈完才繼續', () => {
    const p = new Practice(buildSteps(song, 'both'), 'both');
    assert.equal(p.advance(0, 0.5), 0.02);
    assert.equal(p.advance(0.02, 0.5), 0.02);
    for (const k of [48, 60, 64, 67]) p.press(k, 0);
    assert.equal(p.advance(0.02, 0.5), 0.52);
    assert.equal(p.advance(0.9, 0.5), 1);
  });

  test('錯音記在 stats().misses，seek 會清掉', () => {
    const p = new Practice(buildSteps(song, 'right'), 'right');
    assert.equal(p.press(48, 0), 'ignored');
    assert.equal(p.press(61, 10), 'wrong');
    assert.equal(p.press(60, 20), 'hit');
    assert.equal(p.press(61, 30), 'wrong');
    assert.deepEqual(p.stats(40).misses, [61, 61]);
    for (let i = 0; i < 400; i++) assert.equal(p.press(63, 40 + i), 'wrong');
    const misses = p.stats(500).misses;
    assert.equal(misses.length, 400);
    assert.equal(misses[0], 61);
    assert.equal(misses[1], 61);
    assert.equal(misses[2], 63);
    p.seek(0);
    assert.deepEqual(p.stats(600).misses, []);
  });

  test('seek：從中間開始練，統計歸零', () => {
    const p = new Practice(buildSteps(song, 'both'), 'both');
    p.press(50, 0);
    p.seek(0.5);
    assert.equal(p.idx, 1);
    assert.deepEqual(p.stats(0), { startStep: 1, totalSteps: p.steps.length, steps: 0, cleanSteps: 0, correct: 0, wrong: 0, accuracy: null, elapsedMs: 0, misses: [] });
    p.seek(99);
    assert.equal(p.finished, true);
  });
});
