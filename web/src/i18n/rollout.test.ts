import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LOCALE_DETECT, LOCALE_ROLLOUT, startLocale } from './rollout.ts';

test('現在的設定：語言選單開放，但第一次來不照瀏覽器的語言', () => {
  assert.deepEqual([LOCALE_ROLLOUT, LOCALE_DETECT], [true, false]);
  for (const languages of [['en-US', 'en'], ['ja'], ['zh-TW'], []]) assert.equal(startLocale(null, languages), 'zh-TW');
  assert.equal(startLocale('en', ['zh-TW']), 'en');
  assert.equal(startLocale('zh-TW', ['en-US']), 'zh-TW');
});

test('不照瀏覽器的語言：都是中文，只有明確選的才換', () => {
  for (const languages of [['en-US', 'en'], ['ja'], ['zh-TW'], []]) assert.equal(startLocale(null, languages, false), 'zh-TW');
  assert.equal(startLocale('en', ['zh-TW'], false), 'en');
});

test('照瀏覽器的語言（LOCALE_DETECT），都不支援用英文；選過的優先', () => {
  assert.equal(startLocale(null, ['zh-HK', 'en'], true), 'zh-TW');
  assert.equal(startLocale(null, ['en-GB', 'zh-TW'], true), 'en');
  assert.equal(startLocale(null, ['ja', 'zh-TW'], true), 'zh-TW');
  assert.equal(startLocale(null, ['ja'], true), 'en');
  assert.equal(startLocale('zh-TW', ['en'], true), 'zh-TW');
});
