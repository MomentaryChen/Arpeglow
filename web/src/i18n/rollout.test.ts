import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startLocale } from './rollout.ts';

test('還沒開放：不管瀏覽器是什麼語言都是中文，只有明確選的才換', () => {
  for (const languages of [['en-US', 'en'], ['ja'], ['zh-TW'], []]) assert.equal(startLocale(null, languages, false), 'zh-TW');
  assert.equal(startLocale('en', ['zh-TW'], false), 'en');
});

test('開放之後：照瀏覽器的語言，都不支援用英文；選過的優先', () => {
  assert.equal(startLocale(null, ['zh-HK', 'en'], true), 'zh-TW');
  assert.equal(startLocale(null, ['en-GB', 'zh-TW'], true), 'en');
  assert.equal(startLocale(null, ['ja', 'zh-TW'], true), 'zh-TW');
  assert.equal(startLocale(null, ['ja'], true), 'en');
  assert.equal(startLocale('zh-TW', ['en'], true), 'zh-TW');
});
