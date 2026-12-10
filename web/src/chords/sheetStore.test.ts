import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DB_NAME, DB_VERSION, STORE } from './sheetStore.ts';

test('資料庫結構和跟彈頁共用：名稱、版本、store 名稱', () => {
  assert.equal(DB_NAME, 'arpeglow-chord-sheets');
  assert.equal(DB_VERSION, 1);
  assert.equal(STORE, 'sheets');
});
