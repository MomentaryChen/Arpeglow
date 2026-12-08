import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activePitches, clampRange, fitRange, FULL_RANGE, highPitch, inRange, keyRect, lowPitch, maxWhiteKeys, pitchAt, rangeWhiteCount, shiftRange, whiteIndex, WHITE_KEYS } from './layout';

test('88 keys have 52 white keys; white indices', () => {
  assert.equal(WHITE_KEYS, 52);
  assert.equal(whiteIndex(21), 0); // A0
  assert.equal(whiteIndex(23), 1); // B0
  assert.equal(whiteIndex(24), 2); // C1
  assert.equal(whiteIndex(60), 23); // C4
  assert.equal(whiteIndex(108), 51); // C8
  assert.equal(whiteIndex(61), 23); // C#4 → white key to its left
});

test('keyRect on the full range matches the web keyboard (52 equal white keys)', () => {
  const W = 520;
  assert.deepEqual(keyRect(21, FULL_RANGE, W), { x: 0, w: 10, black: false });
  assert.deepEqual(keyRect(60, FULL_RANGE, W), { x: 230, w: 10, black: false });
  const cs = keyRect(61, FULL_RANGE, W);
  assert.equal(cs.black, true);
  assert.ok(Math.abs(cs.x - (240 - 3)) < 1e-9);
  assert.ok(Math.abs(cs.w - 6) < 1e-9);
});

test('keyRect in a partial range starts at the first visible white key', () => {
  const r = { first: whiteIndex(60), last: whiteIndex(60) + 13 }; // C4..B5, 14 white keys
  assert.equal(rangeWhiteCount(r), 14);
  assert.equal(lowPitch(r), 60);
  assert.equal(highPitch(r), 83);
  assert.deepEqual(keyRect(60, r, 700), { x: 0, w: 50, black: false });
  assert.deepEqual(keyRect(62, r, 700), { x: 50, w: 50, black: false });
  assert.ok(keyRect(59, r, 700).x < 0); // B3 is off screen
  assert.equal(inRange(59, r), false);
  assert.equal(inRange(60, r), true);
  assert.equal(inRange(83, r), true);
  assert.equal(inRange(82, r), true); // B♭5 between A5 and B5
  assert.equal(inRange(84, r), false);
});

test('pitchAt: black keys win in their upper part, white keys below', () => {
  const r = { first: whiteIndex(60), last: whiteIndex(60) + 6 }; // C4..B4, 7 keys of 100 px
  const W = 700;
  const H = 200;
  assert.equal(pitchAt(10, 190, r, W, H), 60); // C4, low part
  assert.equal(pitchAt(10, 10, r, W, H), 60); // C4 top-left, no black key there
  assert.equal(pitchAt(99, 10, r, W, H), 61); // C#4 straddles C|D boundary at x=100
  assert.equal(pitchAt(101, 10, r, W, H), 61);
  assert.equal(pitchAt(101, 190, r, W, H), 62); // D4 below the black key
  assert.equal(pitchAt(300, 10, r, W, H), 65); // E|F has no black key: F4
  assert.equal(pitchAt(699, 10, r, W, H), 71); // B4: the black key to its right (C5) is out of range
  assert.equal(pitchAt(-1, 10, r, W, H), null);
  assert.equal(pitchAt(10, 200, r, W, H), null);
});

test('fitRange shows the whole song when it fits, centred', () => {
  const notes = [{ pitch: 60 }, { pitch: 67 }, { pitch: 72 }];
  const r = fitRange(notes, 21);
  assert.equal(rangeWhiteCount(r), 21);
  assert.ok(r.first <= whiteIndex(60) - 1);
  assert.ok(r.last >= whiteIndex(72) + 1);
  // spare keys split on both sides
  const left = whiteIndex(60) - r.first;
  const right = r.last - whiteIndex(72);
  assert.ok(Math.abs(left - right) <= 2, `${left} vs ${right}`);
});

test('fitRange centres on the median when the song is too wide; clamps at the ends', () => {
  const notes = [21, 60, 60, 62, 64, 65, 67, 108].map((pitch) => ({ pitch }));
  const r = fitRange(notes, 15);
  assert.equal(rangeWhiteCount(r), 15);
  assert.ok(inRange(62, r) && inRange(64, r));
  const low = fitRange([{ pitch: 21 }, { pitch: 22 }], 15);
  assert.equal(low.first, 0);
  const empty = fitRange([], 14);
  assert.ok(inRange(60, empty));
});

test('maxWhiteKeys, shiftRange and clampRange', () => {
  assert.equal(maxWhiteKeys(1024, 28), 36);
  assert.equal(maxWhiteKeys(4000, 28), 52);
  assert.equal(maxWhiteKeys(100, 28), 7);
  assert.deepEqual(shiftRange({ first: 10, last: 24 }, 7), { first: 17, last: 31 });
  assert.deepEqual(shiftRange({ first: 40, last: 50 }, 7), { first: 41, last: 51 });
  assert.deepEqual(shiftRange({ first: 3, last: 9 }, -7), { first: 0, last: 6 });
  assert.deepEqual(clampRange({ first: -5 }, 80), { first: 0, last: 51 });
});

test('activePitches is the same rule as the web keyboard', () => {
  const notes = [
    { pitch: 60, start: 0, duration: 1, velocity: 1 },
    { pitch: 64, start: 0.5, duration: 1, velocity: 1 },
    { pitch: 67, start: 2, duration: 1, velocity: 1 },
  ];
  assert.deepEqual([...activePitches(notes, 0.75)], [60, 64]);
  assert.deepEqual([...activePitches(notes, 1)], [64]); // end is exclusive
  assert.deepEqual([...activePitches(notes, 2.5)], [67]);
});
