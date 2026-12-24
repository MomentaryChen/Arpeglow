import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { estimateKey } from './chordKey';
import { PROGRESSIONS } from './testing/chordProgressions';

const guess = (s: string) => estimateKey(s.split(/\s+/).filter(Boolean));

describe('estimateKey', () => {
  for (const [name, chords, key] of PROGRESSIONS) test(`${name} → ${key}`, () => assert.equal(guess(chords).key, key));
  test('太少的和弦、沒有和弦：不知道', () => {
    for (const s of ['', 'C', 'C G C G', 'xx yy']) assert.deepEqual(guess(s), { key: null, candidates: [], scale: null, majorTonic: null });
  });
  test('分不出關係大小調：兩個都說', () => {
    const g = guess('Am F C G Am F C G');
    assert.equal(g.key, null);
    assert.deepEqual(g.candidates, ['C', 'Am']);
  });
  test('和弦彼此不相干：不猜', () => assert.equal(guess('C F# Bb E Ab D').key, null));
});
