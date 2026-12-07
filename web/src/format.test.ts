import assert from 'node:assert/strict';
import { afterEach, describe, mock, test } from 'node:test';
import { formatCount, formatDate, formatDateTime, formatRelative } from './format.ts';

// decodeHtml 需要 DOM（document），不在 Node 測試範圍內

describe('formatCount', () => {
  test('null 顯示空字串', () => assert.equal(formatCount(null), ''));
  test('一萬以上以「萬」為單位，小數一位', () => {
    assert.equal(formatCount(10_000), '1.0 萬');
    assert.equal(formatCount(123_456), '12.3 萬');
    assert.equal(formatCount(99_999_999), '10000.0 萬');
  });
  test('一億以上以「億」為單位', () => {
    assert.equal(formatCount(100_000_000), '1.0 億');
    assert.equal(formatCount(1_234_000_000), '12.3 億');
  });
  test('一萬以下照原數字（依瀏覽器語系加千分位）', () => {
    for (const n of [0, 7, 9_999]) assert.equal(formatCount(n), n.toLocaleString());
  });
});

describe('formatDate / formatDateTime', () => {
  // 實際輸出依執行環境的語系與時區而定，這裡只測空值
  test('空值回傳空字串', () => {
    for (const v of [null, undefined, '']) {
      assert.equal(formatDate(v), '');
      assert.equal(formatDateTime(v), '');
    }
  });
  test('有值時回傳非空字串', () => {
    assert.ok(formatDate('2026-12-07T00:00:00Z').length > 0);
    assert.ok(formatDateTime('2026-12-07T00:00:00Z').length > 0);
  });
});

describe('formatRelative', () => {
  afterEach(() => mock.timers.reset());
  const NOW = Date.parse('2026-12-07T12:00:00Z');
  const rtf = new Intl.RelativeTimeFormat('zh-TW', { numeric: 'auto' });
  const ago = (sec: number) => new Date(NOW - sec * 1000).toISOString();

  test('空值回傳空字串', () => {
    assert.equal(formatRelative(null), '');
    assert.equal(formatRelative(undefined), '');
  });

  test('一分鐘內顯示「剛剛」（過去或未來）', () => {
    mock.timers.enable({ apis: ['Date'], now: NOW });
    assert.equal(formatRelative(ago(0)), '剛剛');
    assert.equal(formatRelative(ago(59)), '剛剛');
    assert.equal(formatRelative(ago(-30)), '剛剛');
  });

  test('分鐘 / 小時 / 天', () => {
    mock.timers.enable({ apis: ['Date'], now: NOW });
    assert.equal(formatRelative(ago(5 * 60)), rtf.format(-5, 'minute'));
    assert.equal(formatRelative(ago(3 * 3600)), rtf.format(-3, 'hour'));
    assert.equal(formatRelative(ago(86400)), rtf.format(-1, 'day'));
    assert.equal(formatRelative(ago(10 * 86400)), rtf.format(-10, 'day'));
    assert.equal(formatRelative(ago(-2 * 3600)), rtf.format(2, 'hour'));
  });

  test('30 天以上改顯示日期', () => {
    mock.timers.enable({ apis: ['Date'], now: NOW });
    const iso = ago(40 * 86400);
    assert.equal(formatRelative(iso), formatDate(iso));
  });
});
