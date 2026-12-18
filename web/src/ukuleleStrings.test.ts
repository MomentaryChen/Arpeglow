import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { TUNING_KEY, currentUkuleleStrings, readStoredTuning, resetUkuleleStringsMemory, saveTuningId, setUkuleleStrings } from './ukuleleStrings.ts';

function memoryStorage(init: Record<string, string> = {}) {
  const data = new Map(Object.entries(init));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const brokenStorage = {
  getItem: () => {
    throw new Error('denied');
  },
  setItem: () => {
    throw new Error('denied');
  },
};

beforeEach(() => resetUkuleleStringsMemory());

describe('ukulele strings follow the tuner choice (yt2midi.tuning)', () => {
  test('uses the same key as the tuner', () => {
    assert.equal(TUNING_KEY, 'yt2midi.tuning');
  });

  test('low G only when the tuner choice is ukulele-low-g', () => {
    assert.equal(currentUkuleleStrings(memoryStorage({ [TUNING_KEY]: 'ukulele-low-g' })), 'low-g');
    assert.equal(currentUkuleleStrings(memoryStorage({ [TUNING_KEY]: 'ukulele-standard' })), 'high-g');
    assert.equal(currentUkuleleStrings(memoryStorage({ [TUNING_KEY]: 'guitar-standard' })), 'high-g');
    assert.equal(currentUkuleleStrings(memoryStorage()), 'high-g');
    assert.equal(currentUkuleleStrings(brokenStorage), 'high-g');
    assert.equal(currentUkuleleStrings(null), 'high-g');
  });

  test('the /tab toggle writes the tuner choice back', () => {
    const s = memoryStorage({ [TUNING_KEY]: 'guitar-standard' });
    setUkuleleStrings('low-g', s);
    assert.equal(s.data.get(TUNING_KEY), 'ukulele-low-g');
    assert.equal(currentUkuleleStrings(s), 'low-g');
    setUkuleleStrings('high-g', s);
    assert.equal(s.data.get(TUNING_KEY), 'ukulele-standard');
    assert.equal(currentUkuleleStrings(s), 'high-g');
  });

  test('a tuner save is read back by practice', () => {
    const s = memoryStorage();
    saveTuningId('ukulele-low-g', s);
    assert.equal(readStoredTuning(s), 'ukulele-low-g');
    assert.equal(currentUkuleleStrings(s), 'low-g');
  });

  test('storage that refuses writes still switches for this visit', () => {
    setUkuleleStrings('low-g', brokenStorage);
    assert.equal(currentUkuleleStrings(brokenStorage), 'low-g');
  });
});
