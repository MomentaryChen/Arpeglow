import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dismissMoved, movedInstrument, OLD_PRACTICE_INSTRUMENT_KEY } from './practiceMove';

function memoryStorage(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    removeItem: (k: string) => void m.delete(k),
    has: (k: string) => m.has(k),
  };
}

test('only an old guitar or ukulele choice shows the moved notice', () => {
  assert.equal(movedInstrument(memoryStorage({ [OLD_PRACTICE_INSTRUMENT_KEY]: 'guitar' })), 'guitar');
  assert.equal(movedInstrument(memoryStorage({ [OLD_PRACTICE_INSTRUMENT_KEY]: 'ukulele' })), 'ukulele');
  assert.equal(movedInstrument(memoryStorage({ [OLD_PRACTICE_INSTRUMENT_KEY]: 'piano' })), null);
  assert.equal(movedInstrument(memoryStorage({ [OLD_PRACTICE_INSTRUMENT_KEY]: 'banjo' })), null);
  assert.equal(movedInstrument(memoryStorage()), null);
  assert.equal(movedInstrument(null), null);
});

test('dismissing removes the old key so the notice never comes back', () => {
  const s = memoryStorage({ [OLD_PRACTICE_INSTRUMENT_KEY]: 'ukulele', other: 'x' });
  dismissMoved(s);
  assert.equal(s.has(OLD_PRACTICE_INSTRUMENT_KEY), false);
  assert.equal(s.has('other'), true);
  assert.equal(movedInstrument(s), null);
  // 讀不到 localStorage 也不出錯
  dismissMoved(null);
  const broken = { getItem: () => { throw new Error('denied'); }, removeItem: () => { throw new Error('denied'); } };
  assert.equal(movedInstrument(broken), null);
  dismissMoved(broken);
});
