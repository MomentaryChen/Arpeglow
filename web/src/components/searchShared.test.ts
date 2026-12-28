import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '../api';
import { searchErrorText } from './searchShared.messages';

test('搜尋失敗的說明：伺服器給的等待時間寫成秒、分鐘、小時', () => {
  const text = (sec?: number) => searchErrorText(new ApiError('RATE_LIMITED', '太快了', sec));
  assert.equal(text(), '太快了');
  assert.equal(text(30), '太快了（約 30 秒後）');
  assert.equal(text(600), '太快了（約 10 分鐘後）');
  assert.equal(text(7200), '太快了（約 2 小時後）');
  assert.equal(searchErrorText(new TypeError('Failed to fetch')), '無法連線到伺服器，請稍後再試');
});
