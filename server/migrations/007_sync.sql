-- 雲端同步（登入後才有）：每個帳號一個遞增的版本計數器，項目帶 tombstone。規格見 docs/account-sync-design.md §4.2、§7。
--
-- 項目一律以 account_id 區分：同一個內容雜湊在兩個帳號就是兩列，絕不跨帳號提供或去重。
-- tombstone（deleted = true）只留 collection、item_id、version；保留 400 天後由每日工作刪除，
-- 並把刪掉的最大 version 記在 accounts.sync_purged_seq（cursor 比它舊的裝置要整個重拉）。
-- 已套用的 001–006 不再修改。
ALTER TABLE accounts ADD COLUMN sync_seq bigint NOT NULL DEFAULT 0;
ALTER TABLE accounts ADD COLUMN sync_bytes bigint NOT NULL DEFAULT 0;   -- data + blob bytes in use
ALTER TABLE accounts ADD COLUMN sync_purged_seq bigint NOT NULL DEFAULT 0; -- highest version of a removed tombstone (resync watermark)

CREATE TABLE sync_items (
  account_id   uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  collection   text NOT NULL,          -- see §7.1; checked in code
  item_id      text NOT NULL,          -- text, not uuid: sheet ids can be 's-…', song ids are content hashes
  version      bigint NOT NULL,        -- value of accounts.sync_seq at the last write
  deleted      boolean NOT NULL DEFAULT false,
  data         jsonb,                  -- NULL when deleted
  blob         bytea,                  -- songs and TAB files only; NULL otherwise or when deleted
  size         integer NOT NULL DEFAULT 0, -- bytes of data + blob, for the quota
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, collection, item_id)
);
CREATE INDEX sync_items_changes_idx ON sync_items (account_id, version);
