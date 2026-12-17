import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assumedTiming } from '@arpeglow/midi-core/timing'; // pragma: allowlist secret
import { buildScore } from '@arpeglow/midi-core/score'; // pragma: allowlist secret
import { loadPianoFingering, savePianoFingering, staffFingerKey, staffFingerMap, stepFingers } from './pianoFingers.ts';

test('指法開關：沒記過是關，存了 on 才開', () => {
  assert.equal(loadPianoFingering(), false);
  const store = new Map<string, string>();
  const prev = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => void store.set(k, v),
    },
  });
  try {
    savePianoFingering(true);
    assert.equal(store.get('yt2midi.pianoFingering'), 'on');
    assert.equal(loadPianoFingering(), true);
    savePianoFingering(false);
    assert.equal(loadPianoFingering(), false);
    store.set('yt2midi.pianoFingering', 'yes');
    assert.equal(loadPianoFingering(), false);
  } finally {
    if (prev === undefined) {
      Reflect.deleteProperty(globalThis, 'localStorage');
    } else {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prev });
    }
  }
});

test('stepFingers：只取這一組（time 到 waitAt）裡要彈的音', () => {
  const n = (pitch: number, start: number) => ({ pitch, start, duration: 0.4, velocity: 0.8 });
  const notes = [n(48, 0), n(60, 0), n(62, 0.5), n(43, 1), n(64, 1.02), n(67, 1.5)];
  const fingers = Uint8Array.from([5, 1, 2, 1, 3, 5]);
  assert.deepEqual([...stepFingers(notes, fingers, { time: 1, waitAt: 1.02, pitches: [43, 64] })], [
    [43, 1],
    [64, 3],
  ]);
  // 只練右手：這一組只有 64
  assert.deepEqual([...stepFingers(notes, fingers, { time: 1.02, waitAt: 1.02, pitches: [64] })], [[64, 3]]);
  // 不是同一份音符（長度對不上）就不標
  assert.equal(stepFingers(notes, new Uint8Array(2), { time: 0, waitAt: 0, pitches: [60] }).size, 0);
});

test('五線譜的指法查表：用樂譜量化後的格子和音高對到手指，0 不標，重複取第一個', () => {
  const timing = assumedTiming(120); // 一拍 0.5 秒，一個十六分音符格 0.125 秒
  const mk = (pitch: number, start: number, duration = 0.5) => ({ pitch, start, duration, velocity: 0.8 });
  // C4 稍微早一點開始也量化到第 0 格；E4 在第 4 格；G4 沒有手指；第二個 C4 和第一個同一格
  const notes = [mk(60, 0.01), mk(64, 0.5), mk(67, 1), mk(60, 0.02)];
  const map = staffFingerMap(notes, Uint8Array.from([1, 3, 0, 2]), timing);
  assert.equal(map.get(staffFingerKey(0, 60)), 1);
  assert.equal(map.get(staffFingerKey(4, 64)), 3);
  assert.equal(map.has(staffFingerKey(8, 67)), false);
  // 和樂譜事件的開始格一致
  const evs = buildScore(notes, timing).flatMap((m) => m.treble).filter((e) => e.pitches.length);
  assert.deepEqual(evs.map((e) => e.pitches.map((p) => map.get(staffFingerKey(e.start, p)) ?? 0)), [[1], [3], [0]]);
  // 長度對不上（還沒重算）就不標
  assert.equal(staffFingerMap(notes, new Uint8Array(2), timing).size, 0);
});
