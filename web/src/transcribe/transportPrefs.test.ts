import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clampStageZoom, loadFallEffects, saveFallEffects, loadListenHand, loadRate, loadStageZoom, loadTranspose, loadVolume, saveListenHand, loadNoteNames, saveNoteNames, loadPracticeView, savePracticeView } from './transportPrefs.ts';

test('沒記過速度、音量、移調時用原速、原音量、原調', () => {
  assert.equal(loadRate(), 1);
  assert.equal(loadVolume(), 1);
  assert.equal(loadTranspose(), 0);
  assert.equal(loadStageZoom(), 1);
});

test('縮放只落在 1、1.25、1.5、2', () => {
  assert.equal(clampStageZoom(1.3), 1.25);
  assert.equal(clampStageZoom(9), 2);
  assert.equal(clampStageZoom(Number.NaN), 1);
});

test('沒記過試聽的手就是雙手', () => {
  assert.equal(loadListenHand(), 'both');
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
    saveListenHand('left');
    assert.equal(loadListenHand(), 'left');
    saveListenHand('right');
    assert.equal(loadListenHand(), 'right');
    saveListenHand('both');
    assert.equal(loadListenHand(), 'both');
    store.set('yt2midi.listenHand', 'nope');
    assert.equal(loadListenHand(), 'both');
    store.delete('yt2midi.listenHand');
    assert.equal(loadListenHand(), 'both');
  } finally {
    if (prev === undefined) {
      Reflect.deleteProperty(globalThis, 'localStorage');
    } else {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prev });
    }
  }
});

test('瀑布特效：沒記過是 auto，只認 full / simple', () => {
  assert.equal(loadFallEffects(), 'auto');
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
    saveFallEffects('simple');
    assert.equal(store.get('yt2midi.fallEffects'), 'simple');
    assert.equal(loadFallEffects(), 'simple');
    saveFallEffects('full');
    assert.equal(loadFallEffects(), 'full');
    store.set('yt2midi.fallEffects', 'fancy');
    assert.equal(loadFallEffects(), 'auto');
  } finally {
    if (prev === undefined) {
      Reflect.deleteProperty(globalThis, 'localStorage');
    } else {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prev });
    }
  }
});

test('音名：沒記過是 off，只認 letter / solfege', () => {
  assert.equal(loadNoteNames(), 'off');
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
    saveNoteNames('letter');
    assert.equal(store.get('yt2midi.noteNames'), 'letter');
    assert.equal(loadNoteNames(), 'letter');
    saveNoteNames('solfege');
    assert.equal(loadNoteNames(), 'solfege');
    saveNoteNames('off');
    assert.equal(loadNoteNames(), 'off');
    store.set('yt2midi.noteNames', 'roman');
    assert.equal(loadNoteNames(), 'off');
  } finally {
    if (prev === undefined) {
      Reflect.deleteProperty(globalThis, 'localStorage');
    } else {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prev });
    }
  }
});

test('練習畫面看什麼：沒記過是五線譜，記住上次的選擇，存不了也不會出錯', () => {
  assert.equal(loadPracticeView(), 'staff');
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
    assert.equal(loadPracticeView(), 'staff');
    savePracticeView('both');
    assert.equal(store.get('yt2midi.focusWaterfall'), '1');
    assert.equal(loadPracticeView(), 'both');
    savePracticeView('fall');
    assert.equal(loadPracticeView(), 'fall');
    savePracticeView('staff');
    assert.equal(loadPracticeView(), 'staff');
    // 一般畫面的檢視開關不受影響
    assert.equal(store.has('yt2midi.previewViews'), false);
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        },
      },
    });
    savePracticeView('both');
    assert.equal(loadPracticeView(), 'staff');
  } finally {
    if (prev === undefined) {
      Reflect.deleteProperty(globalThis, 'localStorage');
    } else {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prev });
    }
  }
});
