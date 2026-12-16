-- 下架通知與停用帳號（權利人通知、重複侵權）。規格見 docs/account-sync-design.md §10.1。
--
-- 帳號只有 openid，沒有 e-mail：營運者通知使用者只能靠站內通知（account_notices）。
-- 被下架的項目記在 sync_takedowns：tombstone 400 天後會被清掉，這張表不會，
-- 所以舊裝置（沒看過那次刪除）不能在 adoption 時用 baseVersion 0 默默再傳上來。
-- 停用帳號保留 accounts 那一列與登入身分（同一個 provider + sub 才擋得住），其他資料刪除。
-- 008、009 保留給 G6、G7。
ALTER TABLE accounts ADD COLUMN closed_at timestamptz;     -- NULL = 正常；有值 = 已停用（重複侵權），不能再登入
ALTER TABLE accounts ADD COLUMN closed_reason text;        -- 管理者填寫的原因（也寫進 account_closed 通知）

CREATE TABLE account_notices (
  id          bigserial PRIMARY KEY,
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind        text NOT NULL,                 -- 'takedown' | 'takedown_lifted' | 'account_closed'; checked in code
  body        text NOT NULL,                 -- 管理者填寫的原因（≤ 1000 字）
  refs        jsonb NOT NULL DEFAULT '[]',   -- [{ collection, id, title }]：通知指的是哪幾個項目
  created_at  timestamptz NOT NULL DEFAULT now(),
  read_at     timestamptz
);
CREATE INDEX account_notices_account_idx ON account_notices (account_id, id DESC);

CREATE TABLE sync_takedowns (
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  collection  text NOT NULL,
  item_id     text NOT NULL,
  title       text,                          -- 下架時的標題或檔名（data 已清掉，留給管理介面與通知辨識）
  notice_id   bigint REFERENCES account_notices(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, collection, item_id)
);
