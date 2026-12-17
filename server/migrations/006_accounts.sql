-- 選用登入（OAuth / OpenID Connect）的帳號、身分、session 與登入流程。規格見 docs/account-sync-design.md §4.1。
--
-- 身分只用 ID token 的 (provider, sub)，不存 e-mail、名字；帳號與 session 都不存 IP 或 User-Agent。
-- session token 只存 SHA-256；登入流程一次性，用完或 10 分鐘後刪除（account/store.ts 的 cleanup）。
-- 已套用的 001–005 不再修改。
CREATE TABLE accounts (
  id            uuid PRIMARY KEY,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE account_identities (
  account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  provider      text NOT NULL,          -- 'google' | 'microsoft' | 'stub'; checked in code, no CHECK
  subject       text NOT NULL,          -- ID token `sub`
  tenant        text,                   -- Microsoft `tid` (informational); NULL otherwise
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_used_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, subject)
);
CREATE INDEX account_identities_account_idx ON account_identities (account_id);

CREATE TABLE account_sessions (
  token_hash    bytea PRIMARY KEY,      -- SHA-256 of the 32-byte random token
  account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  client        text NOT NULL,          -- 'web' (other clients may come later)
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL    -- absolute expiry
);
CREATE INDEX account_sessions_account_idx ON account_sessions (account_id);

-- One row per sign-in attempt, deleted on use or after 10 minutes
CREATE TABLE account_login_flows (
  id               uuid PRIMARY KEY,    -- value of the arpeglow_login cookie
  provider         text NOT NULL,
  state            text NOT NULL,
  nonce            text NOT NULL,
  pkce_verifier    text NOT NULL,
  return_to        text,                -- same-origin path only
  link_account_id  uuid REFERENCES accounts(id) ON DELETE CASCADE, -- set when linking a 2nd provider
  created_at       timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE practice_players ADD COLUMN account_id uuid REFERENCES accounts(id) ON DELETE CASCADE;
CREATE INDEX practice_players_account_idx ON practice_players (account_id) WHERE account_id IS NOT NULL;
