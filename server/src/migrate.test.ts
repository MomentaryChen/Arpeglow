import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checksumOf, loadMigrations, MigrationError, parseFileName } from './migrate.js';

function withDir(files: Record<string, string>, fn: (dir: string) => void) {
  const dir = mkdtempSync(path.join(tmpdir(), 'yt2midi-mig-'));
  try {
    for (const [name, sql] of Object.entries(files)) writeFileSync(path.join(dir, name), sql);
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('parseFileName：NNN_說明.sql', () => {
  assert.equal(parseFileName('001_baseline.sql'), 1);
  assert.equal(parseFileName('0042_add-index.SQL'), 42);
  assert.equal(parseFileName('1_too_short.sql'), null);
  assert.equal(parseFileName('001-no-underscore.sql'), null);
  assert.equal(parseFileName('001_.sql'), null);
  assert.equal(parseFileName('abc_name.sql'), null);
});

test('checksumOf：CRLF 與 LF 結果相同，內容不同結果不同', () => {
  assert.equal(checksumOf('SELECT 1;\r\nSELECT 2;\r\n'), checksumOf('SELECT 1;\nSELECT 2;\n'));
  assert.notEqual(checksumOf('SELECT 1;'), checksumOf('SELECT 2;'));
  assert.match(checksumOf(''), /^[0-9a-f]{64}$/);
});

test('loadMigrations：依數字排序，忽略非 .sql 檔', () => {
  withDir({ '010_c.sql': 'c', '002_b.sql': 'b', '001_a.sql': 'a', 'README.md': 'x' }, (dir) => {
    const list = loadMigrations(dir);
    assert.deepEqual(
      list.map((m) => [m.version, m.file]),
      [
        [1, '001_a.sql'],
        [2, '002_b.sql'],
        [10, '010_c.sql'],
      ],
    );
    assert.equal(list[0].checksum, checksumOf('a'));
  });
});

test('loadMigrations：版本重複 → MigrationError（fatal）', () => {
  withDir({ '001_a.sql': 'a', '0001_b.sql': 'b' }, (dir) => {
    assert.throws(() => loadMigrations(dir), (e) => e instanceof MigrationError && e.fatal && /重複/.test(e.message));
  });
});

test('loadMigrations：檔名不符規則 → MigrationError（不會被默默略過）', () => {
  withDir({ '001_a.sql': 'a', 'add_column.sql': 'b' }, (dir) => {
    assert.throws(() => loadMigrations(dir), (e) => e instanceof MigrationError && e.fatal && /add_column\.sql/.test(e.message));
  });
});

/**
 * 平行開發時預先保留、可能還沒有檔案的編號（docs/account-sync-design.md §4：008 給 G6、009 給 G7，「需要時才用」）。
 * 只有這些編號可以跳過；其他缺號一律當成打錯字
 */
const RESERVED_GAPS = new Set([8, 9]);

test('server/migrations 目錄本身可以正確載入，且從 001 開始連號（保留的編號可以先空著）', () => {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../migrations');
  const list = loadMigrations(dir);
  assert.ok(list.length >= 1);
  let expected = 1;
  for (const m of list) {
    while (expected < m.version && RESERVED_GAPS.has(expected)) expected++;
    assert.equal(m.version, expected, `${m.file} 應該是第 ${expected} 號`);
    expected++;
  }
});
