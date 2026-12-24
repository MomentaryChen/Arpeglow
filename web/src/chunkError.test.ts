import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { claimReload, failureText, isChunkLoadError, mayHoldState, RELOAD_KEY, rethrowPageLoad, shouldAutoReload, watchPreloadErrors } from './chunkError.ts';

const CHROME = 'Failed to fetch dynamically imported module: https://x.test/assets/Intro-abc.js';

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}
const pageError = (message = CHROME) => {
  const e = new TypeError(message);
  assert.throws(() => rethrowPageLoad(e), (thrown) => thrown === e);
  return e;
};

describe('isChunkLoadError', () => {
  test('各瀏覽器動態 import 失敗的訊息', () => {
    for (const m of [
      CHROME,
      'error loading dynamically imported module: https://x.test/assets/Intro-abc.js',
      'Importing a module script failed.',
      'Unable to preload CSS for /assets/Intro-abc.css',
    ])
      assert.equal(isChunkLoadError(new TypeError(m)), true, m);
  });
  test('其他錯誤、不是 Error 的值：不算', () => {
    for (const e of [new TypeError('Failed to fetch'), new Error("Cannot read properties of undefined (reading 'x')"), {}, null, undefined, CHROME])
      assert.equal(isChunkLoadError(e), false, String(e));
  });
  test('vite:preloadError 通報過的錯誤不看訊息', () => {
    const target = new EventTarget();
    watchPreloadErrors(target);
    const error = new Error('別的訊息');
    assert.equal(isChunkLoadError(error), false);
    target.dispatchEvent(Object.assign(new Event('vite:preloadError'), { payload: error }));
    target.dispatchEvent(new Event('vite:preloadError')); // 沒有 payload 也不會丟錯
    assert.equal(isChunkLoadError(error), true);
  });
});

describe('claimReload', () => {
  test('一個分頁只有第一次可以', () => {
    const s = memory();
    assert.equal(claimReload(() => s), true);
    assert.equal(s.getItem(RELOAD_KEY), '1');
    assert.equal(claimReload(() => s), false);
  });
  test('sessionStorage 不能用或寫不進去：不自動重新載入', () => {
    assert.equal(claimReload(() => { throw new Error('SecurityError'); }), false);
    assert.equal(claimReload(() => ({ getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } })), false);
    assert.equal(claimReload(() => ({ getItem: () => null, setItem: () => {} })), false);
  });
});

describe('shouldAutoReload', () => {
  test('整頁的 chunk 下載失敗：自動一次，之後只顯示按鈕', () => {
    const s = memory();
    const opts = { stateAtRisk: false, online: true, storage: () => s };
    assert.equal(shouldAutoReload(pageError(), opts), true);
    assert.equal(shouldAutoReload(pageError(), opts), false);
  });
  test('有東西可能遺失、離線、頁面裡面的元件、一般錯誤：不自動，也不用掉那一次', () => {
    const s = memory();
    const ok = { stateAtRisk: false, online: true, storage: () => s };
    assert.equal(shouldAutoReload(pageError(), { ...ok, stateAtRisk: true }), false);
    assert.equal(shouldAutoReload(pageError(), { ...ok, online: false }), false);
    assert.equal(shouldAutoReload(new TypeError(CHROME), ok), false);
    assert.equal(shouldAutoReload(pageError('boom'), ok), false);
    assert.equal(s.getItem(RELOAD_KEY), null);
  });
  test('練習、轉譜、和弦譜頁與沒列到的頁面都當作可能有資料', () => {
    for (const p of ['/transcribe', '/midi', '/tab', '/chords', '/chords/play', '/chords/edit', '/account', '/new-page']) assert.equal(mayHoldState(p), true, p);
    for (const p of ['/', '/intro', '/find', '/practice']) assert.equal(mayHoldState(p), false, p);
  });
});

test('failureText：離線時不說有新版本；其他錯誤的說明與連線無關', () => {
  const chunk = new TypeError(CHROME);
  assert.match(failureText(chunk, true).title, /新版本/);
  assert.match(failureText(chunk, false).title, /離線/);
  assert.doesNotMatch(failureText(chunk, false).detail, /更新/);
  assert.deepEqual(failureText(new Error('x'), false), failureText(new Error('x'), true));
});
