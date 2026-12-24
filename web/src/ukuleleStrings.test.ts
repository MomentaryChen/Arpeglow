import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import {
  TUNING_KEY,
  UKULELE_STRINGS_KEY,
  currentUkuleleStrings,
  readStoredTuning,
  resetUkuleleStringsMemory,
  saveTuningId,
  setUkuleleStrings,
  tuningIdFor,
} from './ukuleleStrings.ts';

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

describe('ukulele strings remember the last ukulele tuning chosen', () => {
  test('keys', () => {
    assert.equal(TUNING_KEY, 'yt2midi.tuning');
    assert.equal(UKULELE_STRINGS_KEY, 'yt2midi.ukuleleStrings');
  });

  test('old data: derived from the tuner choice when nothing is remembered yet', () => {
    assert.equal(currentUkuleleStrings(memoryStorage({ [TUNING_KEY]: 'ukulele-low-g' })), 'low-g');
    assert.equal(currentUkuleleStrings(memoryStorage({ [TUNING_KEY]: 'ukulele-standard' })), 'high-g');
    assert.equal(currentUkuleleStrings(memoryStorage({ [TUNING_KEY]: 'guitar-standard' })), 'high-g');
    assert.equal(currentUkuleleStrings(memoryStorage()), 'high-g');
    assert.equal(currentUkuleleStrings(brokenStorage), 'high-g');
    assert.equal(currentUkuleleStrings(null), 'high-g');
  });

  test('the remembered value wins over the tuner choice', () => {
    assert.equal(currentUkuleleStrings(memoryStorage({ [TUNING_KEY]: 'guitar-standard', [UKULELE_STRINGS_KEY]: 'low-g' })), 'low-g');
    assert.equal(currentUkuleleStrings(memoryStorage({ [TUNING_KEY]: 'ukulele-low-g', [UKULELE_STRINGS_KEY]: 'high-g' })), 'high-g');
    // 壞掉的值當作沒有
    assert.equal(currentUkuleleStrings(memoryStorage({ [TUNING_KEY]: 'ukulele-low-g', [UKULELE_STRINGS_KEY]: 'x' })), 'low-g');
  });

  test('reading does not write', () => {
    const s = memoryStorage({ [TUNING_KEY]: 'ukulele-low-g' });
    currentUkuleleStrings(s);
    assert.equal(s.data.has(UKULELE_STRINGS_KEY), false);
  });

  test('choosing a ukulele tuning in the tuner is remembered', () => {
    const s = memoryStorage();
    saveTuningId('ukulele-low-g', s);
    assert.equal(readStoredTuning(s), 'ukulele-low-g');
    assert.equal(s.data.get(UKULELE_STRINGS_KEY), 'low-g');
    assert.equal(currentUkuleleStrings(s), 'low-g');
    saveTuningId('ukulele-standard', s);
    assert.equal(s.data.get(UKULELE_STRINGS_KEY), 'high-g');
    assert.equal(currentUkuleleStrings(s), 'high-g');
  });

  test('choosing guitar or chromatic in the tuner leaves the ukulele unchanged', () => {
    const s = memoryStorage();
    saveTuningId('ukulele-low-g', s);
    saveTuningId('guitar-standard', s);
    assert.equal(readStoredTuning(s), 'guitar-standard');
    assert.equal(currentUkuleleStrings(s), 'low-g');
    saveTuningId('chromatic', s);
    assert.equal(currentUkuleleStrings(s), 'low-g');
  });

  test('migration: old low-G tuner value survives switching the tuner to guitar', () => {
    const s = memoryStorage({ [TUNING_KEY]: 'ukulele-low-g' });
    saveTuningId('guitar-standard', s);
    assert.equal(s.data.get(UKULELE_STRINGS_KEY), 'low-g');
    assert.equal(readStoredTuning(s), 'guitar-standard');
    assert.equal(currentUkuleleStrings(s), 'low-g');
  });

  test('migration: old guitar tuner value keeps high G', () => {
    const s = memoryStorage({ [TUNING_KEY]: 'guitar-standard' });
    saveTuningId('chromatic', s);
    assert.equal(currentUkuleleStrings(s), 'high-g');
  });

  test('the /tab toggle keeps a ukulele tuner in sync', () => {
    const s = memoryStorage({ [TUNING_KEY]: 'ukulele-low-g' });
    setUkuleleStrings('high-g', s);
    assert.equal(s.data.get(TUNING_KEY), 'ukulele-standard');
    assert.equal(s.data.get(UKULELE_STRINGS_KEY), 'high-g');
    setUkuleleStrings('low-g', s);
    assert.equal(s.data.get(TUNING_KEY), 'ukulele-low-g');
    assert.equal(currentUkuleleStrings(s), 'low-g');
  });

  test('the /tab toggle never overwrites a guitar, chromatic or unset tuner', () => {
    for (const init of [{ [TUNING_KEY]: 'guitar-standard' }, { [TUNING_KEY]: 'chromatic' }, {}]) {
      const s = memoryStorage(init);
      setUkuleleStrings('low-g', s);
      assert.equal(s.data.get(TUNING_KEY), init[TUNING_KEY as keyof typeof init]);
      assert.equal(currentUkuleleStrings(s), 'low-g');
      setUkuleleStrings('high-g', s);
      assert.equal(s.data.get(TUNING_KEY), init[TUNING_KEY as keyof typeof init]);
      assert.equal(currentUkuleleStrings(s), 'high-g');
    }
  });

  test('storage that refuses writes still switches for this visit', () => {
    setUkuleleStrings('low-g', brokenStorage);
    assert.equal(currentUkuleleStrings(brokenStorage), 'low-g');
    saveTuningId('guitar-standard', brokenStorage);
    assert.equal(currentUkuleleStrings(brokenStorage), 'low-g');
    saveTuningId('ukulele-standard', brokenStorage);
    assert.equal(currentUkuleleStrings(brokenStorage), 'high-g');
  });
});

describe('the tuning the tuner opens with', () => {
  const low = { [UKULELE_STRINGS_KEY]: 'low-g' };

  test('first visit: the strings of the current instrument', () => {
    assert.equal(tuningIdFor('piano', memoryStorage()), 'guitar-standard');
    assert.equal(tuningIdFor('guitar', memoryStorage()), 'guitar-standard');
    assert.equal(tuningIdFor('ukulele', memoryStorage()), 'ukulele-standard');
    assert.equal(tuningIdFor('ukulele', memoryStorage(low)), 'ukulele-low-g');
    assert.equal(tuningIdFor('ukulele', brokenStorage), 'ukulele-standard');
  });

  test('a stored tuning of the other instrument is not used, and not overwritten', () => {
    const guitar = memoryStorage({ [TUNING_KEY]: 'guitar-standard', ...low });
    assert.equal(tuningIdFor('ukulele', guitar), 'ukulele-low-g');
    assert.equal(guitar.data.get(TUNING_KEY), 'guitar-standard');
    const uke = memoryStorage({ [TUNING_KEY]: 'ukulele-low-g' });
    assert.equal(tuningIdFor('guitar', uke), 'guitar-standard');
    assert.equal(uke.data.get(TUNING_KEY), 'ukulele-low-g');
    assert.equal(tuningIdFor('ukulele', uke), 'ukulele-low-g');
  });

  test('chromatic belongs to no instrument; piano keeps any stored tuning', () => {
    for (const i of ['piano', 'guitar', 'ukulele']) assert.equal(tuningIdFor(i, memoryStorage({ [TUNING_KEY]: 'chromatic' })), 'chromatic');
    assert.equal(tuningIdFor('piano', memoryStorage({ [TUNING_KEY]: 'ukulele-low-g' })), 'ukulele-low-g');
    assert.equal(tuningIdFor('piano', memoryStorage({ [TUNING_KEY]: 'x' })), 'guitar-standard');
  });

  test('storage that refuses writes: the choice of this visit is used', () => {
    saveTuningId('ukulele-low-g', brokenStorage);
    assert.equal(tuningIdFor('piano', brokenStorage), 'ukulele-low-g');
    assert.equal(tuningIdFor('ukulele', brokenStorage), 'ukulele-low-g');
  });
});
