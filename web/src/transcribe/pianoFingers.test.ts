import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadPianoFingering, savePianoFingering, stepFingers } from './pianoFingers.ts';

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
