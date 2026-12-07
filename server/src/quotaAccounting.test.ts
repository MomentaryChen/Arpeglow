import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Db } from './db.js';
import { countsAgainstQuota, QUOTA_COUNTED_SQL, QuotaGuard } from './limits.js';

describe('countsAgainstQuota', () => {
  test('成功或 YouTube 回了 API 錯誤：算', () => {
    for (const code of [undefined, null, '', 'QUOTA_EXCEEDED', 'API_KEY_INVALID', 'YOUTUBE_BADREQUEST', 'YOUTUBE_UNKNOWN']) {
      assert.equal(countsAgainstQuota(code), true, String(code));
    }
  });
  test('沒送到 YouTube：不算', () => {
    for (const code of [
      'YOUTUBE_UNREACHABLE',
      'YOUTUBE_API_KEY_MISSING',
      'RATE_LIMITED',
      'RATE_LIMITED_NEW_SEARCH',
      'DAILY_BUDGET_EXHAUSTED',
      'MODERATION_UNAVAILABLE',
      'INTERNAL',
    ]) {
      assert.equal(countsAgainstQuota(code), false, code);
    }
  });
});

describe('QUOTA_COUNTED_SQL', () => {
  test('只算自己打了 YouTube 的紀錄，並排除沒送達的錯誤碼', () => {
    assert.match(QUOTA_COUNTED_SQL, /type = 'search' AND cached = false/);
    assert.match(QUOTA_COUNTED_SQL, /error_code IS NULL/);
    assert.match(QUOTA_COUNTED_SQL, /'QUOTA_EXCEEDED', 'API_KEY_INVALID'/);
    assert.match(QUOTA_COUNTED_SQL, /left\(error_code, 8\) = 'YOUTUBE_'/);
    assert.match(QUOTA_COUNTED_SQL, /NOT IN \('YOUTUBE_UNREACHABLE', 'YOUTUBE_API_KEY_MISSING'\)/);
    // LIKE 'YOUTUBE_%' 的 _ 是萬用字元，不要用
    assert.doesNotMatch(QUOTA_COUNTED_SQL, /LIKE/i);
  });
});

/** 假的 Db：read() 回傳固定的 count（null = 資料庫停用 / 掛掉），並記下送出的 SQL */
function fakeDb(n: number | null) {
  const sql: string[] = [];
  const db = {
    async read<T>(fn: (pool: any) => Promise<T>): Promise<T | null> {
      if (n === null) return null;
      return fn({
        query: async (text: string) => {
          sql.push(text);
          return { rows: [{ n }] };
        },
      });
    },
  } as unknown as Db;
  return { db, sql };
}

describe('QuotaGuard.seed', () => {
  test('用與 countsAgainstQuota 相同的規則讀回今日用量', async () => {
    const q = new QuotaGuard(100);
    const { db, sql } = fakeDb(7);
    assert.equal(await q.seed(db), true);
    assert.equal(q.status().used, 7);
    assert.equal(sql.length, 1);
    assert.ok(sql[0].includes(QUOTA_COUNTED_SQL));
  });
  test('不會把記憶體裡較大的用量往下調', async () => {
    const q = new QuotaGuard(100);
    for (let i = 0; i < 5; i++) q.spend();
    await q.seed(fakeDb(3).db);
    assert.equal(q.status().used, 5);
  });
  test('資料庫停用時回 false，用量不變', async () => {
    const q = new QuotaGuard(100);
    q.spend();
    assert.equal(await q.seed(fakeDb(null).db), false);
    assert.equal(q.status().used, 1);
  });
});

describe('QuotaGuard.refund', () => {
  test('spend 後 refund 回到原本的用量', () => {
    const q = new QuotaGuard(100);
    q.spend();
    const day = q.spend();
    q.refund(day);
    assert.equal(q.status().used, 1);
  });
  test('不會低於 0', () => {
    const q = new QuotaGuard(100);
    const day = q.status().day;
    q.refund(day);
    assert.equal(q.status().used, 0);
  });
  test('已經跨日（不同天）就不退', () => {
    const q = new QuotaGuard(100);
    q.spend();
    q.refund('1999-01-01');
    assert.equal(q.status().used, 1);
  });
  test('退回後預算又可以用', () => {
    const q = new QuotaGuard(1);
    const day = q.spend();
    assert.throws(() => q.assertAvailable(), { name: 'Error' });
    q.refund(day);
    assert.doesNotThrow(() => q.assertAvailable());
  });
});
