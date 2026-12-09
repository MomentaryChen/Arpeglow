import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { practiceNoteName, topMissedNotes } from './PracticeScores.tsx';

describe('practiceNoteName', () => {
  test('跟練習列相同：中央 C 是 C4，升記號與降記號用 ♯ ♭', () => {
    assert.equal(practiceNoteName(60), 'C4');
    assert.equal(practiceNoteName(61), 'C♯4');
    assert.equal(practiceNoteName(63), 'E♭4');
    assert.equal(practiceNoteName(59), 'B3');
    assert.equal(practiceNoteName(48), 'C3');
  });
});

describe('topMissedNotes', () => {
  test('把已載入的各次練習加總，取前 5；沒有錯音就是空的', () => {
    const top = topMissedNotes([
      { misses: [60, 64, 60] },
      { misses: [64, 67, 62] },
      { misses: [60, 65, 66, 69] },
      { misses: undefined },
    ]);
    assert.deepEqual(
      top.map((m) => [m.name, m.count]),
      [
        ['C4', 3],
        ['E4', 2],
        ['D4', 1],
        ['F4', 1],
        ['F♯4', 1],
      ],
    );
    assert.equal(top.some((m) => m.name === 'G4'), false);
    assert.deepEqual(topMissedNotes([{ misses: [] }, { misses: null }]), []);
  });
});
