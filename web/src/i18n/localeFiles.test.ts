import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickLocaleFile } from './localeFiles.tsx';

test('pickLocaleFile：用那個語言的檔案；還沒翻譯的用預設語言', () => {
  const files = { './legal/Terms.zh-TW.tsx': 1, './legal/Terms.en.tsx': 2 };
  assert.equal(pickLocaleFile(files, 'en'), 2);
  assert.equal(pickLocaleFile(files, 'zh-TW'), 1);
  assert.equal(pickLocaleFile(files, 'ja'), 1);
});
