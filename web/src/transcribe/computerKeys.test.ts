import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { basePitch, KEY_LAYOUT, labelsFor, MAX_OCTAVE, MIN_OCTAVE, pitchName, rangeText } from './computerKeys';

const BLACK = new Set([1, 3, 6, 8, 10]);

describe('電腦鍵盤對應', () => {
  test('預設八度：A = 中央 C，W = C#，K = 高八度 C，\' = F5', () => {
    const l = labelsFor(0);
    assert.equal(l.get(60), 'A');
    assert.equal(l.get(61), 'W');
    assert.equal(l.get(72), 'K');
    assert.equal(l.get(77), "'");
    assert.equal(rangeText(0), 'C4–F5');
  });

  test('中間一排都是白鍵、上一排都是黑鍵', () => {
    const homeRow = new Set(['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote']);
    for (const [code, label, off] of KEY_LAYOUT) {
      assert.equal(BLACK.has(off % 12), !homeRow.has(code), `${label} (${code})`);
    }
  });

  test('每個八度的所有音都在 88 鍵範圍內', () => {
    for (let o = MIN_OCTAVE; o <= MAX_OCTAVE; o++) {
      for (const p of labelsFor(o).keys()) assert.ok(p >= 21 && p <= 108, `octave ${o}: ${p}`);
    }
    assert.equal(basePitch(MIN_OCTAVE), 24);
  });
});

test('pitchName：ASCII 升記號（調音器、麥克風音高沿用這個寫法）', () => {
  const names = Array.from({ length: 12 }, (_, i) => pitchName(60 + i));
  assert.deepEqual(names, ['C4', 'C#4', 'D4', 'D#4', 'E4', 'F4', 'F#4', 'G4', 'G#4', 'A4', 'A#4', 'B4']);
  assert.equal(pitchName(21), 'A0');
  assert.equal(pitchName(40), 'E2');
});
