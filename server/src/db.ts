import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import type { FastifyBaseLogger } from 'fastify';
import { loadMigrations, migrate, MigrationError, type Migration } from './migrate.js';

/**
 * PostgreSQL 連線與 schema
 * - 所有時間欄位都是 timestamptz，連線 session 一律設成 UTC，API 回傳 ISO 8601（...Z）
 * - 沒設定 DATABASE_URL 時停用；資料庫掛掉時 30 秒後重試，期間讀取回 null、寫入直接略過
 * - schema 由 server/migrations/*.sql 管理（見 migrate.ts），套用紀錄在 schema_migrations 表
 */

/** migration 檔案目錄：build 後是 server/dist/../migrations；可用 MIGRATIONS_DIR 覆寫 */
export const MIGRATIONS_DIR =
  process.env.MIGRATIONS_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../migrations');

const RETRY_MS = 30_000;

export class Db {
  private pool: pg.Pool | null;
  private ready = false;
  private lastAttempt = 0;
  private initializing: Promise<boolean> | null = null;

  private migrations: Migration[] | null = null;

  constructor(
    private log: FastifyBaseLogger,
    databaseUrl?: string,
    /** 套用 migration 時記錄在 schema_migrations.applied_by 的來源 */
    private appliedBy?: string,
  ) {
    this.pool = databaseUrl
      ? new pg.Pool({
          connectionString: databaseUrl,
          // 出現在 Postgres 日誌的 app= 欄位，用來分辨是 app、CLI 還是有人直接用 psql
          application_name: appliedBy?.startsWith('cli@') ? 'yt2-midi-cli' : 'yt2-midi-app',
          max: 5,
          connectionTimeoutMillis: 3000, // 資料庫卡住時不要讓 API 跟著卡住
          query_timeout: 10_000,
          // 連線時就用 UTC（startup 參數）：以前在 connect 事件裡另外送 SET TIME ZONE 但沒等它，
          // 第一個查詢會跟它重疊（pg 的 "client.query() when the client is already executing" 警告，pg@9 會變成錯誤）
          options: '-c TimeZone=UTC',
        })
      : null;
    if (this.pool) {
      this.pool.on('error', (err) => this.log.warn({ err: err.message }, '[db] pool error'));
    } else {
      this.log.warn('[db] 未設定 DATABASE_URL，使用紀錄與 Dashboard 停用');
    }
  }

  get enabled() {
    return this.pool !== null;
  }

  async init(): Promise<boolean> {
    if (!this.pool) return false;
    if (this.ready) return true;
    if (this.initializing) return this.initializing;
    if (Date.now() - this.lastAttempt < RETRY_MS) return false;
    this.lastAttempt = Date.now();

    this.initializing = (async () => {
      this.migrations ??= loadMigrations(MIGRATIONS_DIR);
      const client = await this.pool!.connect();
      try {
        const r = await migrate(client, this.migrations, this.log, this.appliedBy);
        this.ready = true;
        this.log.info({ applied: r.applied.length ? r.applied : undefined }, '[db] 資料庫已就緒');
        return true;
      } finally {
        client.release();
      }
    })()
      .catch((err) => {
        this.ready = false;
        if (err instanceof MigrationError && err.fatal) {
          // 程式與資料庫的 schema 不一致：繼續跑只會寫壞資料，直接停止（container 會重啟並一直顯示這個錯誤）
          this.log.fatal({ err: err.message }, '[db] migration 失敗，程式停止');
          process.exit(1);
        }
        this.log.warn({ err: err.message }, '[db] 資料庫連線失敗，30 秒後重試');
        return false;
      })
      .finally(() => {
        this.initializing = null;
      });
    return this.initializing;
  }

  /** 讀取：資料庫不可用時回 null */
  async read<T>(fn: (pool: pg.Pool) => Promise<T>): Promise<T | null> {
    if (!this.pool || !(await this.init())) return null;
    try {
      return await fn(this.pool);
    } catch (err) {
      this.onError(err);
      return null;
    }
  }

  /** 寫入：fire-and-forget，絕不拖慢或弄壞 API */
  write(fn: (pool: pg.Pool) => Promise<unknown>): void {
    if (!this.pool) return;
    void (async () => {
      if (!(await this.init())) return;
      try {
        await fn(this.pool!);
      } catch (err) {
        this.onError(err);
      }
    })();
  }

  /** 需要知道結果的寫入（管理 API 用） */
  async exec<T>(fn: (pool: pg.Pool) => Promise<T>): Promise<T> {
    if (!this.pool) throw new Error('DATABASE_DISABLED');
    if (!(await this.init())) throw new Error('DATABASE_UNAVAILABLE');
    return fn(this.pool);
  }

  /** 在同一個 transaction 裡執行（修改資料 + 稽核紀錄）；任何錯誤都會 ROLLBACK 並往外丟 */
  async tx<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    return this.exec(async (pool) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(client);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    });
  }

  private onError(err: unknown) {
    const e = err as { message?: string; code?: string };
    this.log.warn({ err: e.message }, '[db] 查詢失敗');
    // 連線層級的錯誤（資料庫重啟等）→ 下次重新檢查 schema
    if (!e.code || /^(08|57P)/.test(e.code)) this.ready = false;
  }

  async close() {
    await this.pool?.end();
  }
}
