import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isLoadError } from './loadError';

test('認得各瀏覽器的頁面下載失敗；程式錯誤不算', () => {
  for (const m of [
    'Failed to fetch dynamically imported module: https://x.test/assets/TunerPage-12345678.js',
    'error loading dynamically imported module: https://x.test/assets/TunerPage-12345678.js',
    'Importing a module script failed.',
    'Unable to preload CSS for /assets/TunerPage-12345678.css',
  ])
    assert.ok(isLoadError(new TypeError(m)), m);
  assert.ok(!isLoadError(new TypeError("Cannot read properties of undefined (reading 'x')")));
  assert.ok(!isLoadError('Failed to fetch dynamically imported module'));
});
