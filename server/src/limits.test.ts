import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { LimitError, QuotaGuard, RateLimiter } from './limits.js';

// 只 mock Date：RateLimiter 建構時的 setInterval(...).unref() 用真的計時器即可（已 unref，不會卡住測試程序）
const useClock = (iso: string) => mock.timers.enable({ apis: ['Date'], now: new Date(iso).getTime() });

describe('RateLimiter', () => {
  beforeEach(() => useClock('2026-12-07T00:00:00Z'));
  afterEach(() => mock.timers.reset());

  test('在上限內可以通過，超過就要等', () => {
    const rl = new RateLimiter(3, 60_000);
    for (let i = 0; i < 3; i++) {
      assert.equal(rl.check('1.2.3.4'), 0);
      rl.consume('1.2.3.4');
    }
    assert.equal(rl.check('1.2.3.4'), 60);
  });

  test('check 只檢查不計數', () => {
    const rl = new RateLimiter(1, 60_000);
    for (let i = 0; i < 5; i++) assert.equal(rl.check('ip'), 0);
    rl.consume('ip');
    assert.ok(rl.check('ip') > 0);
  });

  test('不同 key 分開計數', () => {
    const rl = new RateLimiter(1, 60_000);
    rl.consume('a');
    assert.ok(rl.check('a') > 0);
    assert.equal(rl.check('b'), 0);
  });

  test('retryAfter 以秒計並無條件進位', () => {
    const rl = new RateLimiter(1, 60_000);
    rl.consume('ip');
    mock.timers.tick(10_500);
    assert.equal(rl.check('ip'), 50); // 剩 49.5 秒 → 50
    mock.timers.tick(49_000);
    assert.equal(rl.check('ip'), 1); // 剩 0.5 秒 → 1
  });

  test('視窗結束後重新計數', () => {
    const rl = new RateLimiter(2, 60_000);
    rl.consume('ip');
    rl.consume('ip');
    assert.ok(rl.check('ip') > 0);
    mock.timers.tick(60_000);
    assert.equal(rl.check('ip'), 0);
    rl.consume('ip'); // 新視窗的第 1 次
    assert.equal(rl.check('ip'), 0);
    rl.consume('ip');
    assert.equal(rl.check('ip'), 60);
  });

  test('視窗從第一次計數開始算，不會因後續請求延長', () => {
    const rl = new RateLimiter(2, 60_000);
    rl.consume('ip');
    mock.timers.tick(30_000);
    rl.consume('ip');
    assert.equal(rl.check('ip'), 30);
  });

  test('hit：未超過時計數，超過時丟出帶 code / status / retryAfter 的 LimitError', () => {
    const rl = new RateLimiter(2, 60_000);
    rl.hit('ip', 'RATE_LIMITED', '太快了');
    rl.hit('ip', 'RATE_LIMITED', '太快了');
    mock.timers.tick(1_000);
    assert.throws(
      () => rl.hit('ip', 'RATE_LIMITED', '太快了'),
      (e: unknown) => {
        assert.ok(e instanceof LimitError);
        assert.equal(e.code, 'RATE_LIMITED');
        assert.equal(e.message, '太快了');
        assert.equal(e.status, 429);
        assert.equal(e.retryAfterSec, 59);
        return true;
      },
    );
  });

  test('被擋下的 hit 不會再計數（不延長等待時間）', () => {
    const rl = new RateLimiter(1, 60_000);
    rl.hit('ip', 'X', 'x');
    for (let i = 0; i < 3; i++) assert.throws(() => rl.hit('ip', 'X', 'x'), LimitError);
    mock.timers.tick(60_000);
    assert.doesNotThrow(() => rl.hit('ip', 'X', 'x'));
  });

  test('limit <= 0 時停用：永遠放行', () => {
    for (const limit of [0, -1]) {
      const rl = new RateLimiter(limit, 60_000);
      assert.equal(rl.enabled, false);
      for (let i = 0; i < 100; i++) rl.hit('ip', 'X', 'x');
      assert.equal(rl.check('ip'), 0);
    }
    assert.equal(new RateLimiter(1, 1000).enabled, true);
  });
});

const isBudgetError = (expectedRetry?: number) => (e: unknown) => {
  assert.ok(e instanceof LimitError);
  assert.equal(e.code, 'DAILY_BUDGET_EXHAUSTED');
  assert.equal(e.status, 503);
  assert.ok(e.message.length > 0);
  if (expectedRetry !== undefined) assert.equal(e.retryAfterSec, expectedRetry);
  return true;
};

describe('QuotaGuard', () => {
  afterEach(() => mock.timers.reset());

  test('markExhausted 後擋下，錯誤碼 DAILY_BUDGET_EXHAUSTED、HTTP 503、retryAfter = 距太平洋午夜秒數', () => {
    // 2026-12-07 20:00 UTC = 太平洋標準時間 12:00，距午夜 12 小時
    useClock('2026-12-07T20:00:00Z');
    const q = new QuotaGuard(0);
    assert.doesNotThrow(() => q.assertAvailable());
    q.markExhausted();
    assert.throws(() => q.assertAvailable(), isBudgetError(12 * 3600));
    const s = q.status();
    assert.equal(s.exhausted, true);
    assert.equal(s.day, '2026-12-07');
    assert.equal(s.resetsInSec, 12 * 3600);
  });

  test('太平洋午夜（PST, UTC-8）換日後解除 markExhausted', () => {
    useClock('2026-12-07T07:59:59Z'); // PST 2026-12-06 23:59:59
    const q = new QuotaGuard(0);
    q.markExhausted();
    assert.equal(q.status().day, '2026-12-06');
    assert.throws(() => q.assertAvailable(), isBudgetError(1));
    mock.timers.tick(1_000); // PST 2026-12-07 00:00:00
    assert.doesNotThrow(() => q.assertAvailable());
    const s = q.status();
    assert.equal(s.day, '2026-12-07');
    assert.equal(s.exhausted, false);
    assert.equal(s.resetsInSec, 86400);
  });

  test('夏令時間（PDT, UTC-7）同樣在太平洋午夜換日，而不是 UTC 午夜', () => {
    useClock('2026-07-01T06:59:59Z'); // PDT 2026-06-30 23:59:59
    const q = new QuotaGuard(0);
    q.markExhausted();
    assert.equal(q.status().day, '2026-06-30');
    assert.throws(() => q.assertAvailable(), isBudgetError(1));
    mock.timers.tick(1_000);
    assert.doesNotThrow(() => q.assertAvailable());
    assert.equal(q.status().day, '2026-07-01');
  });

  test('UTC 午夜不會換日', () => {
    useClock('2026-12-07T23:59:59Z'); // PST 15:59:59
    const q = new QuotaGuard(0);
    q.markExhausted();
    mock.timers.tick(1_000); // UTC 換日，PST 仍是 12/07
    assert.throws(() => q.assertAvailable(), isBudgetError(8 * 3600));
  });

  test('budget 0 = 不限制', () => {
    useClock('2026-12-07T20:00:00Z');
    const q = new QuotaGuard(0);
    for (let i = 0; i < 1000; i++) q.spend();
    assert.doesNotThrow(() => q.assertAvailable());
    assert.equal(q.status().budget, 0);
  });

  test('用完預算就擋下，換日後恢復', () => {
    useClock('2026-12-07T07:59:00Z');
    const q = new QuotaGuard(2);
    q.spend();
    q.spend();
    assert.throws(() => q.assertAvailable(), isBudgetError(60));
    mock.timers.tick(60_000);
    assert.doesNotThrow(() => q.assertAvailable());
  });

  test('setBudget 即時生效，忽略負數與非整數', () => {
    useClock('2026-12-07T20:00:00Z');
    const q = new QuotaGuard(1);
    q.spend();
    assert.throws(() => q.assertAvailable(), isBudgetError());
    q.setBudget(0); // 改成不限制
    assert.doesNotThrow(() => q.assertAvailable());
    assert.equal(q.status().budget, 0);
    for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      q.setBudget(bad);
      assert.equal(q.status().budget, 0, String(bad));
    }
    q.setBudget(1);
    assert.equal(q.status().budget, 1);
    assert.throws(() => q.assertAvailable(), isBudgetError());
  });

  test('預算不限制時 markExhausted 仍然擋下', () => {
    useClock('2026-12-07T20:00:00Z');
    const q = new QuotaGuard(0);
    q.markExhausted();
    q.setBudget(1000);
    assert.throws(() => q.assertAvailable(), isBudgetError());
  });
});
