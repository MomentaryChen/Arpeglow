import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import {
  INSTRUMENT_KEY,
  currentInstrument,
  readStoredInstrument,
  resetInstrumentMemory,
  setInstrument,
  subscribeInstrument,
} from './instrumentMode.ts';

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

beforeEach(() => resetInstrumentMemory());

describe('目前的樂器', () => {
  test('用新的 key，不沿用 MIDI 練習頁的 practiceInstrument', () => {
    assert.equal(INSTRUMENT_KEY, 'yt2midi.instrument');
    const s = memoryStorage({ 'yt2midi.practiceInstrument': 'guitar' });
    assert.equal(currentInstrument(s).profile.id, 'piano');
  });

  test('沒選過：鋼琴、chosen 為 false，而且讀取時不寫入', () => {
    const s = memoryStorage();
    const st = currentInstrument(s);
    assert.equal(st.profile.id, 'piano');
    assert.equal(st.profile.mode, 'notes');
    assert.equal(st.chosen, false);
    assert.equal(s.data.size, 0);
  });

  test('不認得的值當作沒選過', () => {
    const s = memoryStorage({ [INSTRUMENT_KEY]: 'theremin' });
    assert.equal(readStoredInstrument(s), null);
    assert.equal(currentInstrument(s).chosen, false);
  });

  test('選吉他：存起來、切到和弦模式，並通知訂閱者', () => {
    const s = memoryStorage();
    let calls = 0;
    const off = subscribeInstrument(() => calls++);
    setInstrument('guitar', s);
    off();
    assert.equal(s.data.get(INSTRUMENT_KEY), 'guitar');
    const st = currentInstrument(s);
    assert.equal(st.profile.id, 'guitar');
    assert.equal(st.profile.mode, 'chords');
    assert.equal(st.chosen, true);
    assert.equal(calls, 1);
  });

  test('選回鋼琴也算選過（首頁不再問）', () => {
    const s = memoryStorage({ [INSTRUMENT_KEY]: 'ukulele' });
    setInstrument('piano', s);
    const st = currentInstrument(s);
    assert.equal(st.profile.id, 'piano');
    assert.equal(st.chosen, true);
  });

  test('值沒變時回傳同一個物件（useSyncExternalStore 需要）', () => {
    const s = memoryStorage({ [INSTRUMENT_KEY]: 'guitar' });
    assert.equal(currentInstrument(s), currentInstrument(s));
  });

  test('localStorage 不能用時，這次瀏覽仍然切換', () => {
    assert.equal(currentInstrument(brokenStorage).profile.id, 'piano');
    setInstrument('ukulele', brokenStorage);
    assert.equal(currentInstrument(brokenStorage).profile.id, 'ukulele');
  });
});
