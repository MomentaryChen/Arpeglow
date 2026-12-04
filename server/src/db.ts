import pg from 'pg';
import type { FastifyBaseLogger } from 'fastify';

/**
 * PostgreSQL 連線與 schema
 * - 所有時間欄位都是 timestamptz，連線 session 一律設成 UTC，API 回傳 ISO 8601（...Z）
 * - 沒設定 DATABASE_URL 時停用；資料庫掛掉時 30 秒後重試，期間讀取回 null、寫入直接略過
 */

const SCHEMA = `
CREATE TABLE IF NOT EXISTS visitors (
  id             uuid PRIMARY KEY,
  first_seen_at  timestamptz NOT NULL DEFAULT now(),
  last_seen_at   timestamptz NOT NULL DEFAULT now(),
  user_agent     text
);

CREATE TABLE IF NOT EXISTS events (
  id            bigserial PRIMARY KEY,
  visitor_id    uuid REFERENCES visitors(id) ON DELETE SET NULL,
  type          text NOT NULL,          -- page_view | search | video_select | link_click
  query         text,
  page          int,
  result_count  int,
  midi_count    int,
  cached        boolean,
  error_code    text,
  duration_ms   int,
  video_id      text,
  url           text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_created_at_idx ON events (created_at);
CREATE INDEX IF NOT EXISTS events_type_created_at_idx ON events (type, created_at);
CREATE INDEX IF NOT EXISTS events_visitor_id_idx ON events (visitor_id);
CREATE INDEX IF NOT EXISTS events_video_id_idx ON events (video_id) WHERE video_id IS NOT NULL;

-- 搜尋結果出現過的影片（YouTube API 資料，依政策定期更新或刪除）
CREATE TABLE IF NOT EXISTS videos (
  id                 text PRIMARY KEY,
  title              text NOT NULL,
  channel_title      text,
  channel_id         text,
  thumbnail          text,
  published_at       timestamptz,
  duration           text,
  view_count         bigint,
  like_count         bigint,
  has_midi_link      boolean NOT NULL DEFAULT false,
  has_download_link  boolean NOT NULL DEFAULT false,
  mentions_midi      boolean NOT NULL DEFAULT false,
  links              jsonb NOT NULL DEFAULT '[]',
  first_seen_at      timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
-- 舊版資料表升級用（CREATE TABLE IF NOT EXISTS 不會補欄位）
ALTER TABLE videos ADD COLUMN IF NOT EXISTS like_count bigint;
ALTER TABLE videos ADD COLUMN IF NOT EXISTS license_hint text;
ALTER TABLE videos ADD COLUMN IF NOT EXISTS youtube_cc boolean NOT NULL DEFAULT false;
ALTER TABLE videos ADD COLUMN IF NOT EXISTS trusted_source boolean NOT NULL DEFAULT false;
ALTER TABLE videos ADD COLUMN IF NOT EXISTS made_for_kids boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS videos_updated_at_idx ON videos (updated_at);

-- 搜尋結果快取（L2）。payload 是 YouTube 回應整理後的 JSON
CREATE TABLE IF NOT EXISTS search_cache (
  cache_key    text PRIMARY KEY,          -- 正規化關鍵字 + '|' + pageToken
  query        text NOT NULL,             -- 正規化後的關鍵字（清除快取用）
  page_token   text,
  payload      jsonb NOT NULL,
  hit_count    int NOT NULL DEFAULT 0,
  last_hit_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS search_cache_expires_at_idx ON search_cache (expires_at);
CREATE INDEX IF NOT EXISTS search_cache_query_idx ON search_cache (query);

-- 使用者檢舉（版權、失效連結、不當內容…）。contact 是自願填寫的聯絡方式（個資），結案一年後清除
CREATE TABLE IF NOT EXISTS reports (
  id               bigserial PRIMARY KEY,
  visitor_id       uuid,
  video_id         text NOT NULL,
  url              text,                    -- 檢舉特定連結時才有
  reason           text NOT NULL,           -- copyright | broken | inappropriate | other
  message          text,
  contact          text,
  status           text NOT NULL DEFAULT 'open',   -- open | blocked | dismissed
  resolution_note  text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  resolved_at      timestamptz
);
CREATE INDEX IF NOT EXISTS reports_status_created_at_idx ON reports (status, created_at);

-- 封鎖清單：在回應時過濾（搜尋、快取、Dashboard、精選都適用）
CREATE TABLE IF NOT EXISTS blocklist (
  id          bigserial PRIMARY KEY,
  kind        text NOT NULL CHECK (kind IN ('video', 'channel', 'url', 'host')),
  value       text NOT NULL,
  reason      text,
  report_id   bigint REFERENCES reports(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, value)
);

-- 精選影片（由管理者透過 /api/admin/featured 維護）
CREATE TABLE IF NOT EXISTS featured_videos (
  video_id    text PRIMARY KEY REFERENCES videos(id) ON DELETE CASCADE,
  note        text,
  sort_order  int NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ===== 管理後台（docs/admin-design.md）=====
CREATE TABLE IF NOT EXISTS admin_users (
  id                   bigserial PRIMARY KEY,
  username             text NOT NULL UNIQUE,          -- 一律存小寫，3–32 字 [a-z0-9_.-]
  password_hash        text NOT NULL,                 -- scrypt$16384$8$1$<salt b64>$<hash b64>
  totp_secret          text,                          -- base32；NULL = 尚未設定
  totp_enabled         boolean NOT NULL DEFAULT false,
  totp_last_step       bigint NOT NULL DEFAULT 0,
  disabled             boolean NOT NULL DEFAULT false,
  failed_attempts      int NOT NULL DEFAULT 0,
  locked_until         timestamptz,
  password_changed_at  timestamptz NOT NULL DEFAULT now(),
  last_login_at        timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  created_by           text
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash    text PRIMARY KEY,                     -- sha256 hex
  user_id       bigint NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,                 -- 絕對過期
  ip            text,
  user_agent    text
);
CREATE INDEX IF NOT EXISTS admin_sessions_user_idx ON admin_sessions (user_id);

CREATE TABLE IF NOT EXISTS admin_trusted_devices (
  id            bigserial PRIMARY KEY,
  token_hash    text NOT NULL UNIQUE,
  user_id       bigint NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_used_at  timestamptz,
  expires_at    timestamptz NOT NULL,
  revoked_at    timestamptz,
  ip            text,
  user_agent    text
);
CREATE INDEX IF NOT EXISTS admin_trusted_devices_user_idx ON admin_trusted_devices (user_id);

-- 稽核紀錄：絕不放密碼、TOTP code、secret、token；未登入者的失敗登入不記 IP
CREATE TABLE IF NOT EXISTS admin_audit (
  id          bigserial PRIMARY KEY,
  created_at  timestamptz NOT NULL DEFAULT now(),
  actor       text NOT NULL,
  action      text NOT NULL,
  target      text,
  detail      jsonb,
  ok          boolean NOT NULL DEFAULT true,
  ip          text
);
CREATE INDEX IF NOT EXISTS admin_audit_created_at_idx ON admin_audit (created_at);
CREATE INDEX IF NOT EXISTS admin_audit_actor_idx ON admin_audit (actor, created_at);

-- 線上設定：env 是預設值，這裡的值優先
CREATE TABLE IF NOT EXISTS settings (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  text
);
`;

const RETRY_MS = 30_000;

export class Db {
  private pool: pg.Pool | null;
  private ready = false;
  private lastAttempt = 0;
  private initializing: Promise<boolean> | null = null;

  constructor(private log: FastifyBaseLogger, databaseUrl?: string) {
    this.pool = databaseUrl
      ? new pg.Pool({
          connectionString: databaseUrl,
          max: 5,
          connectionTimeoutMillis: 3000, // 資料庫卡住時不要讓 API 跟著卡住
          query_timeout: 10_000,
        })
      : null;
    if (this.pool) {
      this.pool.on('connect', (client) => {
        client.query(`SET TIME ZONE 'UTC'`).catch(() => {});
      });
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
      const client = await this.pool!.connect();
      try {
        await client.query('BEGIN');
        try {
          // 多個 instance 同時啟動時，用 transaction 層級的 advisory lock 避免同時建表
          await client.query('SELECT pg_advisory_xact_lock(727001)');
          await client.query(SCHEMA);
          await client.query('COMMIT');
        } catch (err) {
          await client.query('ROLLBACK').catch(() => {});
          throw err;
        }
        this.ready = true;
        this.log.info('[db] 資料庫已就緒');
        return true;
      } finally {
        client.release();
      }
    })()
      .catch((err) => {
        this.ready = false;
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
