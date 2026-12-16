import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { formatBytes, formatDate, noticeRefText, noticeTitle, providerName, signInLabel, signinMessage } from './messages.ts';

// 與 server/src/account/routes.ts 的 SIGNIN_ERROR_CODES 一致（web 不 import server 的程式）
const SIGNIN_ERROR_CODES = ['FLOW_EXPIRED', 'STATE_MISMATCH', 'ACCESS_DENIED', 'PROVIDER_ERROR', 'TOKEN_INVALID', 'SERVER_ERROR', 'IDENTITY_IN_USE', 'ACCOUNT_CLOSED'];
const FALLBACK = signinMessage({ ok: false, code: 'UNKNOWN' });

describe('登入提示文字', () => {
  test('成功', () => {
    assert.equal(signinMessage({ ok: true }), '已登入。');
  });
  test('每個伺服器的錯誤代碼都有自己的中文訊息', () => {
    const seen = new Set<string>();
    for (const code of SIGNIN_ERROR_CODES) {
      const m = signinMessage({ ok: false, code });
      assert.notEqual(m, FALLBACK, code);
      assert.match(m, /[一-鿿]/, code);
      seen.add(m);
    }
    assert.equal(seen.size, SIGNIN_ERROR_CODES.length);
  });
  test('不認得或沒有代碼：通用訊息', () => {
    assert.equal(signinMessage({ ok: false }), FALLBACK);
    assert.equal(signinMessage({ ok: false, code: 'WHATEVER' }), FALLBACK);
    assert.equal(FALLBACK, '登入失敗，請再試一次。');
  });
});

describe('登入方式名稱', () => {
  test('google、microsoft、stub 與不認得的', () => {
    assert.equal(signInLabel('google'), '使用 Google 登入');
    assert.equal(providerName('microsoft'), 'Microsoft');
    assert.equal(providerName('stub'), '測試帳號');
    assert.equal(providerName('github'), 'github');
  });
});

describe('格式', () => {
  test('日期', () => {
    assert.equal(formatDate('2026-12-16T08:00:00'), '2026/12/16');
    assert.equal(formatDate('nope'), '');
    assert.equal(formatDate(undefined), '');
  });
  test('大小', () => {
    assert.equal(formatBytes(0), '0 KB');
    assert.equal(formatBytes(1500), '2 KB');
    assert.equal(formatBytes(1.5 * 1024 * 1024), '1.5 MB');
    assert.equal(formatBytes(50 * 1024 * 1024), '50 MB');
  });
});

describe('站內通知文字（§10.1）', () => {
  test('種類 → 標題；不認得的給一般標題', () => {
    assert.equal(noticeTitle('takedown'), '已依權利人通知從雲端移除');
    assert.equal(noticeTitle('account_closed'), '帳號已停用');
    assert.equal(noticeTitle('takedown_lifted'), '已解除移除，可以再同步');
    assert.equal(noticeTitle('other'), '通知');
  });
  test('項目：類別 + 標題；沒有標題用 id', () => {
    assert.equal(noticeRefText({ collection: 'chordSheet', id: 's-1', title: '月亮代表我的心' }), '和弦譜「月亮代表我的心」');
    assert.equal(noticeRefText({ collection: 'song', id: 'abc', title: null }), '曲子「abc」');
    assert.equal(noticeRefText({ collection: 'tabFile', id: 'x', title: '  ' }), 'TAB 檔「x」');
  });
});
