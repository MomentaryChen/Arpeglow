import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { hostname } from 'node:os';
import path from 'node:path';
import type pg from 'pg';

/**
 * 版本化 schema migration
 *
 * - 每次 schema 變更是一個檔案：server/migrations/NNN_說明.sql（NNN 至少 3 位數，依數字順序套用）
 * - 套用紀錄存在資料表 schema_migrations：版本、檔名、內容雜湊值、套用時間、花費時間、由誰套用
 * - 每個檔案在自己的 transaction 裡執行，失敗就整個檔案 ROLLBACK，不會只套一半
 * - 用 session 層級的 advisory lock，多個 instance 同時啟動也只會有一個在套用
 * - 已套用的檔案事後被修改（雜湊值不同）→ MigrationError，app 拒絕啟動
 *   要改 schema 一律新增下一個編號的檔案，不要改舊檔
 * - 雜湊值計算前把 CRLF 轉成 LF，Windows / Linux checkout 的結果相同
 * - 不支援不能在 transaction 裡執行的語法（例如 CREATE INDEX CONCURRENTLY）
 */

const FILE_RE = /^(\d{3,})_([a-z0-9][a-z0-9_-]*)\.sql$/i;
const LOCK_ID = 727001;

export interface Migration {
  version: number;
  /** 檔名，例如 001_baseline.sql */
  file: string;
  sql: string;
  checksum: string;
}

export interface AppliedMigration {
  version: number;
  name: string;
  checksum: string;
  applied_at: Date;
  execution_ms: number;
  applied_by: string | null;
}

/** fatal = true 時代表程式與資料庫不一致（檔案被改、SQL 錯誤），重試也沒用 */
export class MigrationError extends Error {
  constructor(
    message: string,
    public fatal: boolean,
  ) {
    super(message);
    this.name = 'MigrationError';
  }
}

export function checksumOf(sql: string): string {
  return createHash('sha256').update(sql.replace(/\r\n/g, '\n'), 'utf8').digest('hex');
}

export function parseFileName(file: string): number | null {
  const m = FILE_RE.exec(file);
  return m ? Number(m[1]) : null;
}

/** 讀取目錄裡所有 .sql；檔名不符規則或版本重複都直接報錯，避免打錯字的檔案被默默略過 */
export function loadMigrations(dir: string): Migration[] {
  const files = readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.sql'));
  const out: Migration[] = [];
  const seen = new Map<number, string>();
  for (const file of files) {
    const version = parseFileName(file);
    if (version === null) {
      throw new MigrationError(`migration 檔名不符規則（NNN_說明.sql）：${file}`, true);
    }
    const dup = seen.get(version);
    if (dup) throw new MigrationError(`migration 版本重複：${dup} 與 ${file}`, true);
    seen.set(version, file);
    const sql = readFileSync(path.join(dir, file), 'utf8');
    out.push({ version, file, sql, checksum: checksumOf(sql) });
  }
  return out.sort((a, b) => a.version - b.version);
}

const CREATE_TABLE = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version       int PRIMARY KEY,
  name          text NOT NULL,
  checksum      text NOT NULL,          -- sha256（CRLF 轉 LF 後）
  applied_at    timestamptz NOT NULL DEFAULT now(),
  execution_ms  int NOT NULL,
  applied_by    text                    -- app@<hostname> 或 cli@<hostname>
)`;

/** 連線層級的錯誤（資料庫重啟、連不上）可以重試；其他 SQL 錯誤重試也一樣會失敗 */
function isConnectionError(err: unknown): boolean {
  const code = (err as { code?: string }).code;
  return !code || /^(08|57P)/.test(code);
}

export interface MigrateLogger {
  info(obj: object, msg: string): void;
  warn(obj: object, msg: string): void;
}

export interface MigrateResult {
  applied: string[];
  /** 資料庫裡有、但程式裡沒有的版本（通常是部署了較舊的程式） */
  unknown: number[];
}

/** 驗證已套用的 migration 沒被改過，再依序套用尚未套用的檔案 */
export async function migrate(
  client: pg.ClientBase,
  migrations: Migration[],
  log: MigrateLogger,
  appliedBy = `app@${hostname()}`,
): Promise<MigrateResult> {
  await client.query('SELECT pg_advisory_lock($1)', [LOCK_ID]);
  try {
    await client.query(CREATE_TABLE);
    const { rows } = await client.query<AppliedMigration>('SELECT * FROM schema_migrations ORDER BY version');
    const byVersion = new Map(migrations.map((m) => [m.version, m]));
    const applied = new Set<number>();
    const unknown: number[] = [];

    for (const row of rows) {
      applied.add(row.version);
      const m = byVersion.get(row.version);
      if (!m) {
        unknown.push(row.version);
        continue;
      }
      if (m.checksum !== row.checksum) {
        throw new MigrationError(
          `migration ${m.file} 在套用後被修改過（資料庫記錄的雜湊值 ${row.checksum.slice(0, 12)}…，` +
            `目前檔案 ${m.checksum.slice(0, 12)}…）。已套用的檔案不可修改，請改回原內容並新增下一個編號的 migration。`,
          true,
        );
      }
    }
    if (unknown.length) {
      log.warn({ versions: unknown }, '[db] 資料庫有程式不認得的 migration 版本（可能部署了較舊的程式）');
    }

    const maxApplied = rows.length ? Math.max(...rows.map((r) => r.version)) : 0;
    const done: string[] = [];
    for (const m of migrations) {
      if (applied.has(m.version)) continue;
      if (m.version < maxApplied) {
        log.warn({ file: m.file, maxApplied }, '[db] migration 版本小於已套用的最大版本（分支合併造成），仍會套用');
      }
      const started = Date.now();
      await client.query('BEGIN');
      try {
        await client.query(m.sql);
        await client.query(
          'INSERT INTO schema_migrations (version, name, checksum, execution_ms, applied_by) VALUES ($1, $2, $3, $4, $5)',
          [m.version, m.file, m.checksum, Date.now() - started, appliedBy],
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw new MigrationError(`migration ${m.file} 執行失敗：${(err as Error).message}`, !isConnectionError(err));
      }
      log.info({ file: m.file, ms: Date.now() - started }, '[db] 已套用 migration');
      done.push(m.file);
    }
    return { applied: done, unknown };
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]).catch(() => {});
  }
}

export type MigrationStatus =
  | { version: number; file: string; state: 'applied'; appliedAt: Date; executionMs: number; appliedBy: string | null }
  | { version: number; file: string; state: 'pending' }
  | { version: number; file: string; state: 'modified'; appliedAt: Date }
  | { version: number; file: string; state: 'unknown'; appliedAt: Date };

/** CLI 用：列出每個 migration 的狀態（不修改任何東西） */
export async function migrationStatus(client: pg.ClientBase, migrations: Migration[]): Promise<MigrationStatus[]> {
  const exists = await client.query(`SELECT to_regclass('schema_migrations') IS NOT NULL AS ok`);
  const rows: AppliedMigration[] = exists.rows[0].ok
    ? (await client.query<AppliedMigration>('SELECT * FROM schema_migrations ORDER BY version')).rows
    : [];
  const byVersion = new Map(rows.map((r) => [r.version, r]));
  const out: MigrationStatus[] = migrations.map((m) => {
    const r = byVersion.get(m.version);
    if (!r) return { version: m.version, file: m.file, state: 'pending' };
    if (r.checksum !== m.checksum) return { version: m.version, file: m.file, state: 'modified', appliedAt: r.applied_at };
    return {
      version: m.version,
      file: m.file,
      state: 'applied',
      appliedAt: r.applied_at,
      executionMs: r.execution_ms,
      appliedBy: r.applied_by,
    };
  });
  for (const r of rows) {
    if (!migrations.some((m) => m.version === r.version)) {
      out.push({ version: r.version, file: r.name, state: 'unknown', appliedAt: r.applied_at });
    }
  }
  return out.sort((a, b) => a.version - b.version);
}
