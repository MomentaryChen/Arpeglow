-- 001 baseline：在導入版本化 migration 之前，app 每次啟動都執行的完整 schema。
-- 全部是 IF NOT EXISTS，所以既有的資料庫套用這個檔案不會有任何改變，只會被記錄成「已套用」。
-- 已經套用過的 migration 檔案不可再修改（app 會比對雜湊值並拒絕啟動），要改 schema 請新增下一個編號的檔案。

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
