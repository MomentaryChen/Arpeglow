# Optional sign-in and cloud sync: design

Status: **in progress**. Wave 0 (G0: schema, sessions, stub provider, shared types, web seam) is implemented; the rest is not (2026-12-16).

This document is the shared contract for every group that builds this feature. Groups work in
parallel against it. **API shapes, table names, cookie attributes, env variables and migration
numbers are fixed here.** If a group needs to change one, it changes this document first, in its
own PR, and says so in the commit message. The pattern follows `docs/admin-design.md`.

## 1. Goals and non-goals

### Goals

- The site stays fully usable **without signing in**. Nothing that works today starts asking for an
  account.
- Signing in is optional. It is offered as a way to **sync between devices** and to **keep data when
  the browser is cleared**.
- Sign-in is through **OAuth / OpenID Connect only**: Google first, Microsoft later. There are no
  passwords, no sign-up form and no e-mail sending.
- After sign-in, these are synced:
  - piano practice records (already on the server, keyed by the anonymous visitor ID)
  - 「我的和弦譜」 (my chord sheets)
  - chord practice records
  - rhythm-mode scores, guitar and ukulele wait-mode scores, and section mastery (added after launch)
  - 「我的曲子」 (my songs: MIDI files and own recordings)
  - recently opened TAB files
  - a new **personal history** (recently opened videos, sheets and songs)

### Non-goals (v1)

- Sharing anything with other users, public profiles, or links to synced content. This is out of
  scope **on purpose**: see [Copyright](#10-privacy-and-copyright). A future sharing feature needs its
  own design and review.
- Merging two existing accounts.
- Real-time sync (websockets). Sync runs on events and on a timer.
- Syncing device-specific settings: latency calibration, MIDI device choice, theme, monitor toggles.
- Storing audio. Only MIDI bytes, note data and text are stored.

## 2. Decisions at a glance

| Topic | Decision |
|---|---|
| Identity | `(provider, sub)` from the ID token. **Never** e-mail. Scope is `openid` only, so no e-mail or name is received |
| Token checks | Code flow with PKCE and a confidential client. The ID token comes straight from the token endpoint over TLS, so claims are checked but there is no JWKS signature check (OIDC Core 3.1.3.7 (6)). No new backend packages |
| Web session | `arpeglow_session` cookie, server-side `account_sessions` table storing only the SHA-256 of the token |
| Android | **Out of scope for v1** (decided 2026-12-16). The design leaves room for it: see §5.3 |
| Sync model | Per-account monotonic version counter, items with tombstones, pull by cursor, push one item per request |
| Conflicts | Optimistic concurrency (`baseVersion`). Only chord sheets can really conflict; they resolve into a copy |
| Content model | Private locker: only the owner can read an item, and content is never deduplicated across accounts |
| Feature flag | Off unless `PUBLIC_ORIGIN` and at least one provider are configured. `/api/config` tells the UI which providers are on |
| Backups | Daily `pg_dump` off the VM, with a restore drill, **before** the feature is switched on in production |

## 3. Prerequisites and open questions

These need the owner's decision or manual console work. Development can go ahead without them by
using the stub provider ([§5.8](#58-provider-interface-and-the-stub-provider)).

| # | Question | Proposal | Blocks |
|---|---|---|---|
| Q1 | **Public hostname.** | **Decided 2026-12-16:** stay on the demo host `free-vm.tail0aa9e3.ts.net` (Tailscale Funnel). No domain move, so local data stays where it is. G5 confirms in the Google console that this host is accepted for the redirect URI and the consent screen; if Google refuses it, sign-in stays off and we come back to this question | Google production setup |
| Q2 | Android app in v1? | **Decided 2026-12-16: no.** Web only. See §5.3 for how it can be added later | – |
| Q3 | Retention of inactive accounts. With `openid` only there is no e-mail, so users cannot be warned before deletion | No automatic deletion in v1. State this in the privacy policy, and offer account deletion and export | Legal text (G4) |
| Q4 | Sync TAB files? They may be purchased Guitar Pro files | Yes, private only, counted against the quota | G3 |
| Q5 | Personal history default | On, stored locally; synced only when signed in; one-click clear and an off switch | G6 |

Manual setup the owner does (checklists written by G5: [oauth-setup.md](oauth-setup.md) for the
provider consoles, [runbooks/backup.md](runbooks/backup.md) for the bucket). Whether Google accepts
the `ts.net` host is an **open check** recorded in oauth-setup.md:

- **Google Cloud Console:** OAuth consent screen (brand 「Arpeglow」, privacy-policy URL, authorized
  domain), a "Web application" client, and redirect URI `{PUBLIC_ORIGIN}/api/auth/google/callback`.
  With only the `openid` scope, no sensitive-scope verification is needed.
- **Microsoft Entra** (wave 2): an app registration with "accounts in any organizational directory
  and personal Microsoft accounts", a web redirect URI `{PUBLIC_ORIGIN}/api/auth/microsoft/callback`,
  and a client secret (note its expiry date).
- **GCS bucket** for backups ([§11](#11-backups)).

## 4. Data model

Migrations follow `server/src/migrate.ts`: one new file per change, and applied files are never
edited. **Numbers are pre-assigned so parallel groups do not collide:**

| File | Owner group | Content |
|---|---|---|
| `006_accounts.sql` | G0 | accounts, identities, sessions, login flows, `practice_players.account_id` |
| `007_sync.sql` | G2 | `accounts.sync_seq`, `sync_items` |
| `008_*` | reserved for G6 (not needed: unused) | |
| `009_*` | reserved for G7 (only if needed) | |
| `010_takedown_notices.sql` | G9 | `accounts.closed_at`, `closed_reason`, `account_notices`, `sync_takedowns` ([§10.1](#101-takedown-notices-and-closing-accounts-g9)) |

`server/src/migrate.test.ts` allows only the reserved numbers 008 and 009 to be missing; any other
gap fails the test.

### 4.1 `006_accounts.sql` (G0)

```sql
CREATE TABLE accounts (
  id            uuid PRIMARY KEY,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE account_identities (
  account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  provider      text NOT NULL,          -- 'google' | 'microsoft' | 'stub' | 'stub2'; checked in code, no CHECK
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
```

Following the existing privacy rule (visitor IPs only live in memory), **no IP address or user
agent is stored** for accounts or sessions.

### 4.2 `007_sync.sql` (G2)

```sql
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
```

- Items are always scoped by `account_id`. **The same content hash in two accounts is two rows.**
  Nothing is ever served across accounts.
- Tombstones (`deleted = true`) keep `collection`, `item_id` and `version` only. They are kept for
  400 days and then removed by a daily job. A device whose cursor is older than the oldest removed
  tombstone does a full resync ([§7.3](#73-pull)).

## 5. Authentication

### 5.1 Endpoints

All responses are JSON unless stated otherwise. Errors use the existing `AppError` shape
`{ error: "<CODE>", message?: "…" }` (the code is a string at the top level, as in every other
route; `server/src/errors.ts`).

| Method and path | Auth | Purpose |
|---|---|---|
| `GET /api/auth/:provider/start?returnTo=/path` | none | Starts the web sign-in and redirects (302) to the provider |
| `GET /api/auth/:provider/start?link=1&returnTo=…` | session | Links another provider to the current account (G7, §5.5). Without a valid session it does not start a flow: it redirects (302) to `{returnTo}#signin=error&code=SESSION_EXPIRED&link=<provider>`, because this is a top-level browser navigation. `link` other than `1` gives 400 `INVALID_REQUEST` |
| `GET /api/auth/:provider/callback?code&state` | login-flow cookie or `state` | Finishes sign-in (see §5.2 and §5.3) |
| `GET /api/account/me` | session | `{ account: { id, createdAt, identities: [{ provider, createdAt }] }, usage: { bytes, quota }, notices: { unread } }`, or 401 `UNAUTHORIZED` (`notices` added by G9) |
| `POST /api/account/logout` | session cookie (optional) | Deletes this session and clears the cookie. 204, also when already signed out |
| `POST /api/account/claim` with header `X-Visitor-Id` | session | Attaches this visitor's anonymous piano practice players to the account ([§6](#6-claiming-anonymous-data)). `{ practicePlayers: n }` |
| `DELETE /api/account/identities/:provider` | session | Unlinks a provider (G7). 204. 409 `LAST_IDENTITY` if it is the only one; 404 `NOT_FOUND` if the account has no identity of that provider. Sessions are kept. A provider that is no longer enabled can still be unlinked. No body; CSRF is the `Origin` check (§5.6) |
| `POST /api/account/delete` `{ confirm: "DELETE" }` | session | Deletes the account and everything owned by it, and clears the session cookie. 204. A missing or different `confirm` gives 400 `CONFIRM_REQUIRED` (G4; `server/src/account/delete.ts`) |
| `GET /api/account/notices` | session | In-app notices, newest first (at most 100): `{ items: [{ id, kind, body, refs: [{ collection, id, title }], createdAt, readAt }], unread }` ([§10.1](#101-takedown-notices-and-closing-accounts-g9)) |
| `POST /api/account/notices/:id/read` | session | Marks one of the account's own notices read. 204; 404 `NOT_FOUND` for another account's notice or an unknown id |
| `GET /api/account/export` | session | Streams all synced items **and the account's piano practice players and sessions** as NDJSON (`Content-Disposition: attachment`). Blobs are base64. It must stream row by row (see the memory limit in §7.6). Line types, in order: one `{"type":"account",…}`, then `syncItem` (live items only, `"blob": "<base64>"` or `null`), `practicePlayer`, `practiceSession` (columns in camelCase). Limited by `syncRead` |

`:provider` is one of the enabled providers. Unknown or disabled providers get 404.

### 5.2 Web flow

1. `start` checks that `returnTo` is a same-origin path (it starts with `/` and not `//`); anything
   else becomes `/`. It creates an `account_login_flows` row with random `state`, `nonce` and PKCE
   verifier, sets the `arpeglow_login` cookie to the flow id, and redirects to the provider with
   `response_type=code`, `scope=openid`, `code_challenge_method=S256` and
   `redirect_uri={PUBLIC_ORIGIN}/api/auth/{provider}/callback`.
2. `callback` loads the flow by the cookie and checks that `state` matches. It deletes the flow row
   (single use, and rejects rows older than 10 minutes) and exchanges the code (§5.4). Then:
   - It finds the identity `(provider, sub)`. If none exists, it creates an account and the identity
     in one transaction.
   - It creates a session, sets `arpeglow_session`, clears `arpeglow_login`, and redirects to
     `{PUBLIC_ORIGIN}{returnTo}` with `#signin=ok`. On any failure it redirects to `returnTo` (or
     `/` when there is no usable flow) with `#signin=error&code=<CODE>` and gives no detail about
     the provider's error. The codes are `FLOW_EXPIRED` (no flow cookie, unknown, used or older
     than 10 minutes), `STATE_MISMATCH`, `ACCESS_DENIED` (the user cancelled at the provider),
     `PROVIDER_ERROR`, `TOKEN_INVALID` (any §5.4 check failed; the exact check is only logged),
     `SERVER_ERROR`, `ACCOUNT_CLOSED` (the identity belongs to a closed account, §10.1; no session is
     created), and for linking (G7, §5.5) `IDENTITY_IN_USE`, `ALREADY_LINKED` and
     `SESSION_EXPIRED`. The list is `SIGNIN_ERROR_CODES` in `server/src/account/routes.ts`.
   - For a link flow the fragment also carries `&link=<provider>` (`#signin=ok&link=microsoft`,
     `#signin=error&code=IDENTITY_IN_USE&link=microsoft`), so the web app shows a link message
     instead of a sign-in message (`SigninResult.link` in `web/src/account/session.ts`).
   - `returnTo` is also rejected (becomes `/`) when it contains a backslash or a control
     character, and any `#…` in it is dropped.
3. After returning, the web app calls `POST /api/account/claim` and then starts the first sync
   ([§7.5](#75-client-engine-midi-core)).

### 5.3 Android (not in v1)

Android is out of scope for v1. If it is added later, the intended shape is a brokered flow:
- the app opens the system browser on the same `start` endpoint, with its own PKCE challenge;
- `callback` redirects to an app deep link with a one-time code;
- the app exchanges the code plus its verifier for a bearer token.

This needs a new table (one-time codes), a bearer path in `optionalAccount`, and `expo-web-browser`
and `expo-secure-store`. None of it is built in v1, but nothing in v1 should rule it out. In
particular, the sync engine stays in `midi-core` with injected adapters.

### 5.4 Code exchange and ID token checks

The server posts to the provider's token endpoint with `client_id`, `client_secret`, `code`,
`code_verifier` and `redirect_uri`. From the `id_token` in the response it decodes the payload (no
signature check, see §2) and rejects it unless every check passes:

| Claim | Google | Microsoft |
|---|---|---|
| `iss` | `https://accounts.google.com` or `accounts.google.com` | `https://login.microsoftonline.com/{tid}/v2.0`, with `{tid}` equal to the token's `tid` claim (endpoint `common`) |
| `aud` | equals our client id (a string, or an array containing it) | same |
| `exp` | later than now − 60 s | same |
| `iat` | earlier than now + 60 s | same |
| `nonce` | equals the flow's nonce | same |
| `sub` | non-empty, at most 255 characters | same; store `tid` in `tenant` |

The access token is discarded, and no provider API is called.

### 5.5 Account and identity rules

- An identity always belongs to exactly one account. A first sign-in creates the account.
- Accounts are **never** linked or merged by e-mail; there is no e-mail.
- Linking (G7): `start?link=1` while signed in stores `link_account_id` on the flow. The callback
  then:
  - requires that the browser's **current** session still resolves to `link_account_id`, checked
    before the code exchange. No session (signed out or expired mid-flow) → `SESSION_EXPIRED`;
    a session of a different account → `STATE_MISMATCH`. A replayed or expired flow is
    `FLOW_EXPIRED` as for sign-in (flows are single use; deleting the account deletes its flows);
  - locks the account row (`SELECT … FOR UPDATE`) and attaches the identity in one transaction;
  - if the identity already belongs to another account, fails with `IDENTITY_IN_USE`. There is no
    merge in v1;
  - if the identity is already on this account, succeeds without changing anything;
  - if the account already has a **different** identity of the same provider, fails with
    `ALREADY_LINKED`. An account has at most one identity per provider, because unlinking and the
    account page work per provider;
  - never creates or changes a session and sets no session cookie. It redirects to
    `{returnTo}#signin=ok&link=<provider>`.
- Unlinking (G7): `DELETE /api/account/identities/:provider` takes the same row lock, so two
  concurrent unlinks cannot both pass the "not the last one" check. The last identity cannot be
  removed (409 `LAST_IDENTITY`); an account always keeps a way to sign in. An unlinked identity is
  free again: signing in with it later creates a new, empty account.
- Microsoft (G7): `server/src/account/providers/microsoft.ts`, authority
  `https://login.microsoftonline.com/common`, endpoints `/oauth2/v2.0/authorize` and
  `/oauth2/v2.0/token` (from the `common/v2.0` discovery document, checked 2026-12-16),
  `response_mode=query`, `scope=openid`. `tid` (lowercase) is stored in `tenant`; identity is still
  only `(provider, sub)`. Microsoft's `sub` is pairwise per application, so it changes if the app
  registration is replaced.
- No migration was needed for G7 (`009` stays unused).

### 5.6 Sessions and cookies

| Cookie | Path | Attributes | Max-Age |
|---|---|---|---|
| `arpeglow_session` | `/api` | HttpOnly; Secure; SameSite=Lax | 1 year (the server enforces expiry) |
| `arpeglow_login` | `/api/auth` | HttpOnly; Secure; SameSite=Lax | 600 s |

- `SameSite=Lax` is required for `arpeglow_login`: the callback is a cross-site top-level GET coming
  back from the provider, and a Strict cookie would not be sent. (The admin cookies stay Strict.)
- Sessions expire after **90 days idle** or **1 year absolute**. `last_seen_at` is written at most
  once per hour.
- `COOKIE_SECURE` and the cookie parsing helpers are shared with the admin code. No `@fastify/cookie`.
- CSRF on POST, PUT, PATCH and DELETE under `/api/account` and `/api/sync`
  follows the admin rule: every such request (with or without a cookie) must have an `Origin`
  equal to `PUBLIC_ORIGIN` (dev: `ACCOUNT_ALLOWED_ORIGINS`), and a body request must have
  `Content-Type: application/json` (or `application/octet-stream` for `/api/sync/blobs/*`).
  Unlike the admin check, there is no fallback to the `Host` header. G0 registers this as a
  global `onRequest` hook (`accountCsrfHook` in `server/src/account/http.ts`), so G2's sync routes
  get it without doing anything.
- Deleting the account deletes all of its sessions. Unlinking a provider keeps sessions.

### 5.7 Middleware

G0 provides, in `server/src/account/`:

```ts
/** Resolves the session from the cookie; null when absent or expired. Never throws for "no session". */
optionalAccount(req): Promise<{ accountId: string } | null>;
/** Same, but throws AppError(401, 'UNAUTHORIZED'). */
requireAccount(req): Promise<{ accountId: string }>;
```

Other groups use only these two functions. They do not read cookies or tokens themselves.
They reach them through `RouteDeps.account` (`AccountService` in `server/src/account/service.ts`).
`optionalAccount` does not touch the database when there is no session cookie, and caches its
result per request. A database failure is still an error (503), not "signed out".

### 5.7.1 Web seam (G0)

G0 also ships `web/src/account/session.ts`. It is the only place where the web app learns about
sign-in state, so G1, G3, G4 and G6 can be built in parallel without importing each other:

```ts
getAccount(): AccountState;                       // { status: 'off' | 'signedOut' | 'signedIn', accountId?, providers, signin? }
useAccount(): AccountState;                       // React hook over the same state
onAccountChange(fn: (next: AccountState, prev: AccountState) => void): () => void;
/** Called by the sign-out dialog when the user picks "clear this device". Each store registers its own cleaner. */
registerDeviceCleaner(name: string, fn: () => Promise<void>): void;
clearDevice(): Promise<void>;
signIn(provider: string): void;                   // navigates to /api/auth/:provider/start?returnTo=<current path>
signOut(opts: { clearDevice: boolean }): Promise<void>;
```

- On load (`initAccount()`, called once from `main.tsx`) it reads `/api/config`, and only when
  `providers` is non-empty `/api/account/me`. It handles the `#signin=` fragment: it removes the
  fragment from the URL and exposes the result as `state.signin = { ok, code? }` for G1 to show.
  `refreshAccount()` re-reads the state; another tab signing in or out triggers it.
- Status is `'off'` until loaded. A network error or 5xx from `/me` gives `'signedOut'` without
  forgetting the last account (so practice data is not reset by a hiccup).
- On every account change (sign-in, sign-out, a different account) it removes
  `PRACTICE_PLAYER_KEY` from localStorage. The last account id is kept in localStorage
  (`arpeglow.accountId`), so a change is also seen across the sign-in redirect and session expiry. The practice UI then picks again from the list it is
  allowed to see. As today, a player that is not visible gets 404, and the client also drops the
  key on 404.
- G4 subscribes to call `POST /api/account/claim` after sign-in. G3 subscribes to start sync. G1
  builds the UI on top of it.

### 5.8 Provider interface and the stub provider

```ts
interface OidcProvider {
  id: 'google' | 'microsoft' | 'stub' | 'stub2';
  authorizeUrl(p: { state: string; nonce: string; codeChallenge: string; redirectUri: string }): string;
  /** Exchanges the code and validates claims (§5.4). Throws AuthError on any failure. */
  exchange(p: { code: string; verifier: string; redirectUri: string; nonce: string }): Promise<{ subject: string; tenant?: string }>;
}
```

- `google` (G1) and `microsoft` (G7) call the real endpoints, with `fetch` injectable for tests.
- `stub` (G0) is enabled only when `AUTH_STUB=1` **and** `NODE_ENV !== 'production'`. The server
  refuses to start if `AUTH_STUB=1` is set in production. Its `authorizeUrl` points at
  `/api/auth/stub/authorize?state=…&subject=<name>`, which redirects straight back to the callback
  with `code=stub:<subject>`. Route tests and the headless Playwright e2e tests use it.
- The subject is chosen with `GET /api/auth/stub/start?subject=<name>` (`[A-Za-z0-9_.-]{1,64}`,
  default `dev`). `start` passes it as `authorizeUrl({ …, stubSubject })`; real providers ignore it.
- `stub2` (G7) is a second, identical stub provider (`/api/auth/stub2/authorize`), enabled together
  with `stub` under the same rule (`AUTH_STUB=1`, not production), so linking can be tested end to
  end. With `AUTH_STUB=1`, `/api/config` lists `["stub", "stub2"]` after any real providers, and the
  web labels it 「另一個測試帳號」 (another test account), not an extension of 「測試帳號」 (test account), so e2e button names do not
  match each other. Cleanup queries in tests should cover `provider IN ('stub', 'stub2')`.
- The claim checks of §5.4 are a pure function, `verifyIdToken(idToken, { issuer: 'google' |
  'microsoft', clientId, nonce, now })` in `server/src/account/idToken.ts`, so G1 and G7 only add
  the token-endpoint request. New providers are registered in `buildProviders()` in
  `server/src/account/providers/index.ts`.

### 5.9 Rate limits

These use the existing in-memory `RateLimiter`:

| Limiter | Limit |
|---|---|
| `authStart` (per IP) | 20 / 15 min (`RATE_LIMIT_AUTH_PER_15MIN`) |
| `authCallback` (per IP) | 20 / 15 min (`RATE_LIMIT_AUTH_PER_15MIN`) |
| `syncWrite` (per account) | 1,200 / 10 min |
| `syncBlob` (per account, uploads and downloads) | 300 / 10 min |
| `syncRead` (per account) | 600 / 10 min |

- The global per-IP `/api` limiter (`RATE_LIMIT_API_PER_MIN`, default 120 per minute in `index.ts`)
  **skips `/api/sync/*` for requests that carry a valid session**. Those requests are limited per
  account instead (`apiRateLimitHook` in `server/src/sync/index.ts`).
- `syncWrite` covers item PUT and DELETE, `syncBlob` covers blob PUT and GET, `syncRead` covers
  `GET /api/sync/changes` and `GET /api/account/export`.
- Every 429 carries `Retry-After`.

## 6. Claiming anonymous data

- Piano practice records are already on the server under `practice_players.visitor_id`.
- `POST /api/account/claim` runs
  `UPDATE practice_players SET account_id = $acc WHERE visitor_id = $visitor AND account_id IS NULL`.
  It is **idempotent** and safe to call on every sign-in.
- A player already owned by **another** account is left alone. If a second person signs in on the
  same browser, only players created while nobody was signed in are claimed.
- The route is registered with the practice routes (`server/src/routes/practice.ts`, G4). Claiming
  does not check `MAX_PLAYERS`: nothing is lost, and an account over the cap only stops creating new
  players until some are deleted.
- Web (G4, `web/src/practiceClaim.ts`): subscribed before `initAccount()`, it calls claim when the
  state becomes signed in with a new account id, and only when a visitor id already exists (none
  before consent). Practice API calls first wait for `initAccount()` and then for an in-flight
  claim, so on the sign-in return the player list never shows up empty and makes the UI create a
  duplicate player.
- Ownership in the practice routes:
  - **Signed in:** a player is visible when `account_id = $acc`. New players get `account_id`
    directly. The player cap (`MAX_PLAYERS = 20`) counts per account.
  - **Signed out:** a player is visible when `visitor_id = $visitor AND account_id IS NULL`, exactly
    as today. After signing out, account-owned players are **not** visible on that browser, which is
    what a shared computer needs.
- Retention: the 365-day purge in `practice.ts` `startRetention` applies only to
  `account_id IS NULL`. Account-owned players live until the account is deleted (Q3).
- `POST /api/privacy/delete` (「刪除我的使用紀錄」, delete my usage data) deletes events and
  **anonymous** players for the visitor, as today. It does not touch account data; account data is
  removed with account deletion. The UI text must say so.
- Content stored in the browser (sheets, songs, TAB files, chord practice, history) is claimed by
  the first sync ([§7.5](#75-client-engine-midi-core)), not by this endpoint.

## 7. Sync protocol

### 7.1 Collections

| `collection` | `item_id` | `data` (JSON) | `blob` | Mutability | Item limits |
|---|---|---|---|---|---|
| `chordSheet` | sheet `id` (≤ 64 chars) | `ChordSheetRecord` minus `id` | – | mutable | `data` ≤ 128 KB; 1,000 items |
| `chordPractice` | session `id` | `PracticeSession` minus `id` | – | create or delete only | `data` ≤ 4 KB; newest 5,000 kept |
| `song` | `songKey` | `SongMeta` minus `key`, `size` and per-open fields; plus `recording` if present | MIDI bytes | blob immutable; meta last-writer-wins | `data` ≤ 512 KB; blob ≤ 2 MB; 200 items (`MAX_SONGS`) |
| `tabFile` | file `id` (content hash) | `{ name, kind, track, addedAt }` | file bytes | blob immutable; meta last-writer-wins | `data` ≤ 4 KB; blob ≤ 10 MB; 200 items |
| `history` | uuid | `{ kind, ref, title, openedAt }` | – | create or delete only | `data` ≤ 2 KB; newest 500 kept |
| `rhythmScore` (added) | run uuid | `RhythmScore` minus `id` (piano, guitar, ukulele) | – | create or delete only | `data` ≤ 4 KB; newest 5,000 kept by `at` |
| `waitScore` (added) | run uuid | `WaitScore` minus `id` (guitar, ukulele) | – | create or delete only | `data` ≤ 4 KB; newest 5,000 kept by `at` |
| `sectionMastery` (added) | `hashBytes(key)` | `{ key, sig, at, s }`, `key` = `songKey\|hand\|mode` | – | merge ([§7.4](#74-conflicts-deletes-and-local-eviction)) | `data` ≤ 4 KB; newest 1,000 kept by `at` |

- Piano **wait-mode** scores are not a collection: they stay in `/api/practice` ([§6](#6-claiming-anonymous-data)),
  whose fields (accuracy, clean steps) do not fit rhythm runs (on time, early, late, missed).
- **Added collections.** The first five are frozen as the first release; everything else in
  `COLLECTIONS` is an "added" collection (`isAddedCollection`), which the engine introduces to
  devices that already sync as described in [§7.5](#75-client-engine-midi-core). Adding one needs no
  migration: `sync_items.collection` is checked in code.

- **Fields that change on every open (`openedAt` on songs and TAB files) stay local** and are not
  synced, or every open would cost a write and a version bump.
- For `song` and `tabFile`, the server recomputes the content hash and rejects a blob whose hash
  does not match `item_id` (400 `HASH_MISMATCH`). It uses the same functions the web app uses:
  `songKey()` from `@arpeglow/midi-core/songLibrary` for songs, and `hashBytes()` from
  `@arpeglow/midi-core/songKey` for TAB files.
- Collections are a closed list in `packages/midi-core/src/sync/types.ts` (G0). The server rejects
  unknown collections with 404. The limits above are `COLLECTION_RULES` in the same file; the
  server and the client both use it. Item ids are at most 64 URL-safe characters
  (`isValidItemId`).

### 7.2 Write

| Method and path | Body | Result |
|---|---|---|
| `PUT /api/sync/items/:collection/:id` | `{ baseVersion: number, data: object }` (JSON) | 200 `{ version }` / 409 `{ error: 'CONFLICT', current: Item }` |
| `PUT /api/sync/blobs/:collection/:id` | raw bytes (`application/octet-stream`) | 200 `{ version }`. Idempotent: an existing identical blob is a no-op |
| `DELETE /api/sync/items/:collection/:id?baseVersion=n` | – | 200 `{ version }` (tombstone) / 409 as above |

- `baseVersion` is the version the client last saw, or `0` for "I think it does not exist".
- A write is accepted when any of these holds:
  - the stored version equals `baseVersion`;
  - the item does not exist and `baseVersion = 0`;
  - the stored item is a **tombstone** and `baseVersion = 0`. This brings it back, for example when
    a song deleted earlier is imported again (same content hash).

  Otherwise the result is 409 with the current item. **Exception (G9):** an item the operator took
  down ([§10.1](#101-takedown-notices-and-closing-accounts-g9)) is refused with 451 `TAKEN_DOWN`
  whatever `baseVersion` is, before any of these rules; blob uploads for it get the same answer. When the server has no row at all (never
  created, or its tombstone was already purged) and `baseVersion > 0`, `current` is a synthetic
  tombstone with `version: 0`, so the client can re-create it with `baseVersion = 0`. For blob-carrying
  collections the meta item is written first and the blob after it. Pull reports `hasBlob`, so
  other devices know when the blob has arrived.
- **Create/delete collections** (`chordPractice`, `history`, `rhythmScore`, `waitScore`): a `baseVersion = 0` PUT on an item that
  is already live returns 200 with its current version and changes nothing, so a retried create
  never conflicts.
- **Blob upload rules** (`PUT /api/sync/blobs/…`, `song` and `tabFile` only; other collections 404):
  - no meta item, or the item is a tombstone: 404 `NOT_FOUND` (write the meta first);
  - the hash of the bytes does not equal the id: 400 `HASH_MISMATCH` (checked before anything else
    in the database);
  - the item already has a blob: 200 with the item's current version, nothing changes;
  - otherwise the blob is stored and the item gets a **new version**, so `hasBlob` reaches other
    devices through pull. There is no `baseVersion` on blob uploads.
  - A meta update keeps the stored blob. An item brought back from a tombstone has no blob; upload it
    again.
- **Delete rules:** the item is already a tombstone: 200 with the tombstone's version, whatever
  `baseVersion` is (so a retried DELETE succeeds). No row at all: 404 `NOT_FOUND`. A live item with
  another version: 409 as above.
- Each accepted write runs in one transaction:
  `UPDATE accounts SET sync_seq = sync_seq + 1, sync_bytes = sync_bytes + $delta RETURNING sync_seq`,
  then the item gets that number as its `version`.
- **One item per request.** Each route sets its own `bodyLimit` from the table in §7.1. Because one
  route serves several collections, the route limit is the largest rule (items: 2 × 512 KB + 4 KB of
  JSON; blobs: 10 MB) and the per-collection limit is checked again in the handler: `data` is
  measured as the server's own `JSON.stringify(data)` in UTF-8 bytes, a blob by its length (and by
  `Content-Length` before the body is read). Over the limit: 413 `PAYLOAD_TOO_LARGE`.

### 7.3 Pull

`GET /api/sync/changes?since=<cursor>&limit=200` returns:

```json
{
  "items": [
    { "collection": "chordSheet", "id": "…", "version": 42, "deleted": false,
      "updatedAt": "2026-12-16T08:00:00Z", "data": { … }, "hasBlob": false, "blobSize": 0 }
  ],
  "cursor": 42,
  "more": false,
  "resync": false
}
```

- Items come in `version` order, and `cursor` is the highest version returned (or `since` when the
  page is empty). Every write gets its own version, so a cursor never splits a version.
- `limit` defaults to 200 and is capped at 500. A page also stops after about 4 MB of `data` (always
  at least one item), because song data can be 512 KB each; `more: true` then asks for the next page.
- Blobs are fetched separately: `GET /api/sync/blobs/:collection/:id` (only when the user opens the
  item or the device has room, see §7.4).
- An accepted blob upload bumps the item's `version` like any other write, so the item shows up in
  `changes` again with `hasBlob: true`. That is how other devices learn that the blob has arrived.
- `resync: true` when `0 < since < accounts.sync_purged_seq`, which means tombstones the device has not
  seen were already removed, **or** when `since > accounts.sync_seq` (the cursor is newer than the
  server, for example after a database restore). A pull from `since=0` already gets everything, so it
  never needs `resync`. A resync answer is always
  `{ items: [], cursor: 0, more: false, resync: true }`. The client then drops its
  cursor and pulls everything from 0, comparing against local data instead of applying deletes.
  `since = 0` never answers `resync`, so this cannot loop.

### 7.4 Conflicts, deletes and local eviction

- **`chordSheet` conflict:** if `title`, `text` and `instrument` are equal, the conflict is resolved.
  Otherwise the server copy keeps the original id, and the local copy is saved under a new id with
  「（衝突副本）」 (conflict copy) appended to the title, then pushed. Nothing is lost.
- **Meta conflicts** (`song`, `tabFile`): last writer wins. The client re-reads, re-applies its
  change and retries once.
- **Create/delete collections** (`chordPractice`, `history`, `rhythmScore`, `waitScore`) never conflict.
- **`sectionMastery` conflict:** the two entries are merged (`mergeMastery`), and no conflict copy is
  made. Per section, the entry with the later `at` wins; a section it has never practised is filled
  from the other. If the sections were cut differently (`sig`), the later entry wins whole. The merge
  is commutative and idempotent, so devices converge. A pull always merges with what the device has
  now, and pushes the result back when it holds more than the server's copy. Saving locally sets `at`
  above the entry it read, so a device with a slow clock does not lose to its own starting point.
  Limit: when both devices practise the **same** section offline, only the later device's recent
  scores for that section are kept.
- **Score caps.** A device keeps the newest 100 scores per instrument and 60 mastery entries; the
  account keeps more. Dropping an old one locally never sends a DELETE. A pulled item over the local
  cap is not stored but its version is recorded, so it is not pulled again. Pulling only makes room by
  dropping items the account already has (`SyncEngine.syncedIds`), so a local score that is still
  waiting to upload, or for the user's answer, is not pushed out by newer ones from another device.
- **Deletes come only from the user's own action.** Local eviction (`MAX_TAB_FILES = 20` in
  `tabFiles.ts`, or a full device) **never** sends a DELETE. An evicted item keeps its meta locally,
  marked 「雲端」 (in the cloud), and its blob is downloaded again when opened.
- A pulled tombstone deletes the local copy.

### 7.5 Client engine (`midi-core`)

G0 defines the types, and G3 implements `packages/midi-core/src/sync/engine.ts`. It is pure logic
with injected adapters, so another client (such as Android, later) can reuse it:

```ts
interface SyncApi {            // HTTP, injected: web uses fetch with the session cookie
  changes(since: number): Promise<ChangesPage>;
  put(c: Collection, id: string, baseVersion: number, data: unknown): Promise<PutResult>;
  putBlob(c: Collection, id: string, bytes: Uint8Array): Promise<PutResult>;
  getBlob(c: Collection, id: string): Promise<Uint8Array>;
  remove(c: Collection, id: string, baseVersion: number): Promise<PutResult>;
}
interface LocalCollection {    // one adapter per collection per platform
  list(): Promise<LocalItem[]>;          // id, data, hasBlob, knownVersion
  apply(item: RemoteItem, blob?: Uint8Array): Promise<void>;
  removeLocal(id: string): Promise<void>;
  get?(id: string): Promise<LocalItem | undefined>;
  readBlob?(id: string): Promise<Uint8Array | undefined>;   // for uploads
  putLocal?(id: string, data: unknown): Promise<void>;      // conflict copies (mutable collections)
  readonly eagerBlob?: boolean;          // true: download the blob while pulling (songs); false: on open (TAB files)
}
interface SyncState {          // per device: cursor, accountId, pending-op queue, known versions
  load(): Promise<StateSnapshot>; save(s: StateSnapshot): Promise<void>;
}
```

- The engine is `SyncEngine` in `sync/engine.ts`. API errors are `SyncHttpError(status, code,
  retryAfterMs)`; a network failure is status 0. Adapters write the stores directly, so changes the
  engine applies are not queued again. Local writes reach the engine through `web/src/sync/hooks.ts`,
  which does nothing while signed out.
- **Queue and errors.** Pending ops are coalesced per item (`remove` replaces `put`/`putBlob`, `put`
  replaces `remove`). 429 `RATE_LIMITED` and 503 `SERVER_BUSY` wait for `Retry-After` (or 30 s) and
  retry the same request. A network error, any other 5xx, or 401 stops the run and keeps the queue.
  A DELETE that gets 404 counts as done. Any other 4xx, 507, or an item over its §7.1 limit is **parked**
  (`StateSnapshot.parked`): it does not block the queue and is retried on the next page load. A blob
  upload waits for its meta write and is parked with it.
- **Blob presence.** `StateSnapshot.blobs` records items whose blob is confirmed on the server (a
  successful upload, or a pulled `hasBlob: true`). Only those count as "in the cloud" for TAB eviction.
  The full sync on page load re-queues uploads for known items that have local bytes but no confirmed
  blob.
- **Conflict details** beyond §7.4. A `put` that meets a tombstone it did not see is sent again with
  `baseVersion 0` (local wins, as in adoption). A `remove` of a chord sheet that was edited elsewhere
  keeps the other device's edit and restores it locally. For other collections the delete is retried
  once at the current version.
- **Web state** goes in a new IndexedDB database, `arpeglow-sync`. It never touches the existing
  store schemas (`arpeglow-chord-sheets`, `yt2midi`, `arpeglow-tab-files`, `arpeglow-chord-practice`):
  their versions stay at 1.
- **Triggers:** sign-in, page load, `visibilitychange` to visible, 2 s after a local write
  (debounced), and every 5 minutes while visible. Only one sync runs at a time, and the pending
  queue survives reloads.
- **First sync on a device (adoption): pull first, then push.**
  1. Pull everything from 0.
  2. Push the local items with no known version, with `baseVersion = 0`:
     - The server has a live item with the same id: the conflict rules apply.
     - The server has a tombstone: the local copy wins and is brought back (§7.2). A device that
       never synced did not see that delete, so keeping the data is the safer choice.
  3. After adoption, a pulled tombstone deletes the local copy as usual.
- **Adoption dialog (G6).** Before the first sync of an account (`!adopted`, or another account's
  state), if the device has local items that are neither known nor local-only, the web client asks
  (`setAdoptionGate`; the default dialog is `web/src/account/adoptionPrompt.tsx`, loaded only when
  needed). It lists the counts per kind (和弦譜 / 和弦練習紀錄 / 我的曲子 / TAB 檔 / 瀏覽紀錄) and
  offers three answers. **Nothing is pushed before an answer.** Nothing is shown when there is
  nothing local.
  - 「併進這個帳號」 (`merge`): adoption as above.
  - 「只留在這台裝置」 (`localOnly`): `SyncEngine.keepLocalOnly()` records every local item that has
    no known version in `StateSnapshot.localOnly`, then sync runs. A local-only item is never queued
    or pushed (later edits of it stay local too), and a pulled item with the same id never
    overwrites or deletes it. This holds across reloads and `resync`. Everything else syncs as usual:
    the account's data comes down to this device, and items created after the choice go up.
    Deleting a local-only item locally only removes the mark. Re-opening a local-only history entry
    replaces it with a new id (`SyncEngine.replace`); the new entry inherits the mark when every entry
    it replaces is local-only, so re-opening it stays on this device, as later edits do. The marks belong to the sync state, so
    they go when the user signs out or another account signs in. To merge them later, sign out with
    「保留」 and sign in again: the dialog asks again. Items created while the dialog is open count
    as existing ones.
  - 「稍後再說」 (`later`, also Esc, or the account signs out while the dialog is open): no sync
    this time. The dialog asks again on the next page load.
- **Collections added after launch.** Until then the site told users that this data stays in the
  browser, so a device that already answered the adoption question must not upload it silently.
  - *Asking.* Before local writes are connected, `SyncEngine.introduce()` marks every item the device
    already has in a new collection as local-only and records the collection as `ask` in
    `StateSnapshot.introduced`. The marks are the ones above, so nothing is pushed or overwritten,
    whatever the user answered before. Sync then starts normally, and the same dialog opens with only
    the new kinds (`AdoptionGate` gets `added = true`). `merge` removes the marks and pushes;
    `localOnly` keeps them; `later` asks again on the next page load. Items created after the marks
    sync at once. A score saved while the page is still loading, before the marks, counts as existing.
    A first sync covers all collections with its own dialog, so it does not ask twice.
  - *Items an older client skipped.* An older web client ignores collections it does not know but
    still moves `cursor` past them. Each added collection therefore has its own position in
    `StateSnapshot.cursors`. A pull starts from the oldest position and handles only the collections
    that have not seen an item yet. The first pull of a collection follows the adoption rules.
    Older clients keep both fields when they save the state.
  - *Version skew.* A new client on an older server gets 404 for the new collections; the item is
    parked and retried on the next page load. An older tab that finds a queued op for a collection it
    does not know drops the op. The next full sync in a new client pushes a new score again; for
    section mastery already in the cloud, the change goes up with the next practice of that song.
- **Pacing.** Adoption can mean hundreds of requests, for example 200 songs and their blobs. The
  engine sends one request at a time. On 429 it waits for `Retry-After` (or 30 s) and continues. The
  progress (「同步中 37 / 412」, syncing 37 of 412) is exposed for the UI.
- **Signing out** asks the user to choose:
  - 「登出，保留這台裝置上的資料」 (sign out, keep data on this device). The local data becomes
    anonymous again, and the next sign-in of any account adopts it, after a dialog showing the
    counts.
  - 「登出並清除這台裝置上的資料」 (sign out and clear this device), for shared computers. It
    clears the stores listed above, `arpeglow-sync` and the practice player key.

### 7.6 Quotas and server limits

- Per account: `SYNC_ACCOUNT_QUOTA_MB` (default 50) across `data` and `blob`. Over quota, the
  server returns 413 `QUOTA_EXCEEDED`. The item limits in §7.1 apply too: creating an item past the
  limit of `chordSheet`, `song` or `tabFile` returns 413 `TOO_MANY_ITEMS` (updates of existing items
  still work). For create/delete collections and `sectionMastery` the oldest items are pruned instead of refused: they
  become **tombstones with new versions**, so other devices delete them too. "Oldest" is by
  `data.startedAt` (`chordPractice`), `data.openedAt` (`history`) or `data.at` (`rhythmScore`,
  `waitScore`, `sectionMastery`). The new item is compared as
  well; if it is itself the oldest it becomes a tombstone right away.
- Whole server: when the total of `sync_bytes` would pass `SYNC_TOTAL_QUOTA_MB` (default 500), new
  blob uploads get 507 `STORAGE_FULL`. Metadata writes still work.
- The container has 256 MB with a 128 MB heap:
  - At most **2 blob uploads or downloads run at once** across the server (a semaphore). A slot is
    taken before the body is read, after the session and rate-limit checks. Other requests wait in a
    queue (at most 16, up to 10 s); after that they get 503 `SERVER_BUSY` with `Retry-After: 5`. The
    export takes a slot for each blob chunk it reads.
  - Export streams one row at a time.
  - No endpoint loads more than one blob into memory. Blob downloads and the export read blobs from
    the database in chunks.
- Tombstones older than 400 days are removed by a daily job (first run 1 minute after start), which
  also raises `accounts.sync_purged_seq` to the highest removed version in the same statement.

### 7.7 Error codes

Every error is `{ error: "<CODE>", message?: "…" }` (409 also carries `current`). The type is
`SyncErrorCode` in `packages/midi-core/src/sync/types.ts`.

| Status | Code | Meaning | Retry? |
|---|---|---|---|
| 400 | `INVALID_ITEM_ID` | id fails `isValidItemId` | no |
| 400 | `INVALID_REQUEST` | bad body (`baseVersion` not a non-negative integer, `data` not an object, `\u0000` in data, empty blob) or bad query (`since`, `limit`, `baseVersion`) | no |
| 400 | `HASH_MISMATCH` | blob bytes do not hash to the id | no |
| 401 | `UNAUTHORIZED` | no valid session | after sign-in |
| 403 | `BAD_ORIGIN` / 415 `UNSUPPORTED_MEDIA_TYPE` | CSRF checks (§5.6) | no |
| 404 | `NOT_FOUND` | unknown collection, blob route on a collection without blobs, blob upload without a live meta item, DELETE of a row that does not exist, missing blob | no |
| 409 | `CONFLICT` | `baseVersion` does not match; `current` is the server item | after merging |
| 413 | `PAYLOAD_TOO_LARGE` | `data` or blob over its §7.1 limit | no |
| 413 | `TOO_MANY_ITEMS` | collection is at its item limit | no |
| 413 | `QUOTA_EXCEEDED` | account quota | no |
| 451 | `TAKEN_DOWN` | the item was taken down after a rights holder's notice (§10.1); the engine parks it | no (retried once per page load, so a lifted takedown re-uploads) |
| 429 | `RATE_LIMITED` | per-account limiter (§5.9); `Retry-After` | yes, after `Retry-After` |
| 503 | `SERVER_BUSY` | blob semaphore queue full or wait too long; `Retry-After` | yes, after `Retry-After` |
| 507 | `STORAGE_FULL` | whole-server cap, blob uploads only | later |

## 8. Personal history (G6)

- This is a new local store, independent of the `events` table. The analytics events keep their
  current anonymous purpose and retention, so the privacy policy can describe the two separately.
- Entry: `{ id, kind: 'video' | 'chordSheet' | 'demo' | 'song' | 'tab', ref, title, openedAt }`.
  Entries are deduplicated by `kind + ref`, keeping the newest. The cap is 500, the same locally and
  on the server. The pure rules are in `packages/midi-core/src/history.ts`.
- Web: IndexedDB `arpeglow-history` (version 1, store `entries`, keyPath `id`). It is on by default,
  with 「清除瀏覽紀錄」 (clear history) and an off switch (`localStorage` `yt2midi.history = 'off'`,
  per device, not synced). Turning it off clears it.
- What is recorded, and where it links back to:

  | `kind` | Recorded when | `ref` | Link |
  |---|---|---|---|
  | `video` | a YouTube result is opened (piano search/dashboard, chord 「找譜」); never for 「為兒童打造」 videos | video id | search for the title again (no video-by-id page) |
  | `demo` | `/chords/play?demo=` opens | demo id | `/chords/play?demo=` |
  | `chordSheet` | `/chords/play?id=` opens one of 「我的和弦譜」 | sheet id | `/chords/play?id=` |
  | `song` | a song is opened from 「我的曲子」, a MIDI file is opened, or a recording is saved (not the automatic open on page load) | `songKey` | `/midi?song=` |
  | `tab` | a TAB or MIDI file is opened on `/tab` | file id (content hash) | `/tab?file=` |

- `video` entries are deleted after 30 days, because YouTube API data (id and title) may be kept at
  most 30 days (privacy policy §6). The deletion is synced.
- 「最近看過」 is shown on 找曲子 (`/find`) for piano (videos and songs) and on the home page for guitar
  and ukulele (sheets, demos, TAB files, songs and videos), lazy-loaded and hidden when empty. Settings (switch and clear) are in the
  privacy policy, `/privacy#history`, so they are reachable without signing in.
- When signed in it syncs as the `history` collection:
  - Re-opening something deletes the old entry and creates a new one (a create/delete collection
    cannot be updated). Clearing, removing one entry, turning history off and the 30-day video expiry
    delete on the server too. Going over the local cap only drops the oldest entries locally; the
    server prunes its own (§7.6), and pulled tombstones delete local entries.
  - Two devices can hold different ids for the same `kind + ref`. When a pulled entry meets a local
    one with the same key, the newer wins (`openedAt`, then `id`), and the loser is deleted locally
    and on the server. Every device reaches the same result, so duplicates do not eat the cap.
  - On a device where history is off, the adapter lists nothing and ignores pulled entries. Turning
    it back on starts empty there; entries skipped while it was off do not come back.
- No server change was needed: migration `008` stays unused.

## 9. Feature flag and configuration

`/api/config` gains:

```json
{ "account": { "providers": ["google"] } }
```

`providers` is empty when the feature is off: `PUBLIC_ORIGIN` unset, no provider configured, or
no `DATABASE_URL` (sign-in needs the database). The UI shows nothing account-related when it is
empty. This lets every group merge into `develop` without anything going live.

| Env | Default | Meaning |
|---|---|---|
| `PUBLIC_ORIGIN` | – | For example `https://free-vm.tail0aa9e3.ts.net`. Redirect URIs and the CSRF Origin check use it. **Never derived from `Host`.** Unset means the feature is off |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | – | Enable the `google` provider |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` | – | Enable the `microsoft` provider |
| `AUTH_STUB` | `0` | `1` enables the stub provider. Refused when `NODE_ENV=production` |
| `ACCOUNT_ALLOWED_ORIGINS` | – | Extra allowed Origins for development (`http://localhost:5173`) |
| `SYNC_ACCOUNT_QUOTA_MB` | `50` | Per-account quota |
| `SYNC_TOTAL_QUOTA_MB` | `500` | Whole-server cap on synced bytes (sized for the free backup tier, see §11) |

New variables are added to `infra/.env.example` and the README (G5 owns the docs; each group adds
its own variables to the example file).

## 10. Privacy and copyright

### Principles (binding for all groups)

1. **Private locker.** Synced content is readable only by its owner's sessions. The one exception is
   the takedown tool (§10.1): an admin can see the **metadata** (title or file name, size, dates) of one
   account's chord sheets, songs and TAB files, by exact account id, never their content. There are no share
   links, no public URLs, no search indexing, and no cross-account deduplication.
2. **No audio.** Only MIDI bytes, note data (`recording`) and text are stored.
3. **Minimal identity.** Only `openid`: no e-mail, name or picture. No IP or user agent on accounts
   or sessions.
4. **Notice and takedown.** The terms say:
   - the user confirms they may keep the content they sync;
   - the operator removes content on a valid notice from a rights holder and tells the user;
   - repeat infringers' accounts are closed.

   The existing report and takedown contact (`CONTACT_EMAIL`, the 「檢舉」 (report) dialog) is the
   channel. These are the conditions for the hosting-provider safe harbour in Taiwan's Copyright Act,
   Chapter VI-1. A US DMCA agent registration is optional, if US users matter. **Have the final terms
   reviewed by someone who knows Taiwanese copyright law before launch.**
   The terms (G4) promise that the user is told. There is no e-mail, so the user is told in the app
   ([§10.1](#101-takedown-notices-and-closing-accounts-g9), G9).
5. **User control.** Users can export, delete their account, and clear their history.

### 10.1 Takedown notices and closing accounts (G9)

Accounts have no e-mail (§2), so the operator reaches a user only through **in-app notices**. The
admin tool acts on one account at a time and sees metadata, never content.

**How the admin finds the account.** Only by its exact id (UUID). There is deliberately **no search**
across accounts by title, content or hash: synced content is a private locker, and a search would let
an admin browse it. The `/account` page shows the user their 「帳號代號」 (account id) with a copy
button, and the user gives it when contacting support (for example to dispute a removal). A rights
holder normally cannot see private content; when a notice still identifies an account (the user
shared the id, or a court order names it), the id comes with the notice. A notice that does not
identify an account cannot be acted on, and the admin answers the rights holder that way. This is the
least invasive option: the admin never sees which accounts hold a given work.

**Data (`010_takedown_notices.sql`).**

```sql
ALTER TABLE accounts ADD COLUMN closed_at timestamptz;
ALTER TABLE accounts ADD COLUMN closed_reason text;

CREATE TABLE account_notices (
  id          bigserial PRIMARY KEY,
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind        text NOT NULL,                 -- 'takedown' | 'takedown_lifted' | 'account_closed'
  body        text NOT NULL,                 -- the admin's reason, at most 1,000 characters
  refs        jsonb NOT NULL DEFAULT '[]',   -- [{ collection, id, title }]
  created_at  timestamptz NOT NULL DEFAULT now(),
  read_at     timestamptz
);

CREATE TABLE sync_takedowns (                -- outlives the 400-day tombstone purge
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  collection  text NOT NULL,
  item_id     text NOT NULL,
  title       text,                          -- snapshot; the tombstone has no data
  notice_id   bigint REFERENCES account_notices(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, collection, item_id)
);
```

**Admin API** (session + CSRF per `docs/admin-design.md`; registered after `registerAdmin`, so the
check uses the matched route). Every call, including the lookup, writes one `admin_audit` row with
target `account:<id>`.

| Method and path | Body | Result | Audit action |
|---|---|---|---|
| `GET /api/admin/accounts/:id` | – | `{ account: { id, createdAt, lastSeenAt, closedAt, closedReason, identities, usageBytes }, items: [{ collection, id, title, size, updatedAt }], takedowns: [{ collection, id, title, createdAt, noticeId }], notices: Notice[] }`. 400 `INVALID_ACCOUNT_ID`, 404 `ACCOUNT_NOT_FOUND` | `account.lookup` |
| `POST /api/admin/accounts/:id/takedown` | `{ items: [{ collection, id }], reason }` (1–100 items) | `{ noticeId, removed, items: refs }`. 400 `REASON_REQUIRED` / `INVALID_ITEMS`, 404 `ITEM_NOT_FOUND` (the whole batch is refused), 409 `ACCOUNT_CLOSED` | `account.takedown` |
| `POST /api/admin/accounts/:id/lift` | `{ collection, id, reason }` | 204; 404 when the item is not taken down | `account.takedown_lift` |
| `POST /api/admin/accounts/:id/close` | `{ reason, confirm: "CLOSE" }` | `{ closedAt, removedItems }`. 400 `CONFIRM_REQUIRED` / `REASON_REQUIRED`, 409 `ACCOUNT_CLOSED` | `account.close` |

- **Only hosted content is listed or removable:** `chordSheet`, `song` and `tabFile`. `history`
  (browsing history) and `chordPractice` are not works and are never shown to the admin.
- The list is selected with `data->>'title'` / `data->>'name'` (truncated to 200 characters), `size`
  and `updated_at`. `data` and `blob` are never read by these endpoints.

**Takedown** runs in one transaction: lock the account row, snapshot each item's title, turn it into
a tombstone with a **new version** (whatever its `baseVersion`; `sync_bytes` drops by its size), insert
a `sync_takedowns` row, write one `takedown` notice whose `body` is the admin's reason and whose
`refs` name the items, and write the audit row. Devices that already synced the item pull the
tombstone and delete their copy (§7.4). An item that is already a tombstone (the user deleted it) is
still recorded, so it cannot come back.

**Re-upload after takedown.** A device that never saw the delete (adoption on an old device, §7.5)
would normally bring the item back with `baseVersion = 0`. For a taken-down item the server answers
451 `TAKEN_DOWN` to item PUTs and blob PUTs, whatever the `baseVersion`. The engine treats it like
any other 4xx: the op is **parked**, the local copy stays on the device (it is the user's own
device) and the rest of the queue continues. The user learns about it from the takedown notice;
`syncStatusText` also has a 「已依權利人通知從雲端移除」 (removed after a rights holder's notice) text
for when the last error was `TAKEN_DOWN`, but no UI shows the sync status text yet. The parked op is retried once per page load, which is what lets a
**lifted** takedown (for example after a counter-notice that the rights holder did not follow up)
re-upload without user action. The block is keyed by `(account, collection, item id)`: songs and TAB
files are content hashes, so the same file is blocked; a chord sheet copied into a new sheet gets a
new id and is not blocked automatically (repeat infringement is handled by closing the account).

**Closing an account (repeat infringer).** We close instead of deleting, because deleting the row
would also delete the identity and the same `(provider, sub)` could sign up again. Closing:

- keeps the `accounts` row (with `closed_at`, `closed_reason`), its `account_identities`, its notices
  and its `sync_takedowns` rows;
- deletes its sessions, pending link flows, **all** `sync_items` rows (tombstones included), and its
  practice players (and their sessions), and sets `sync_bytes = 0` (the global cap sums it);
- writes an `account_closed` notice as the record of what the user was told.

`resolveSession` ignores sessions of closed accounts, and the sign-in callback refuses a closed
account's identity with `#signin=error&code=ACCOUNT_CLOSED` without creating a session; the web app
shows 「這個帳號因多次侵權已被停用…」 (this account was closed for repeated infringement). That
message is how a closed user is told, because they can no longer reach `/account`. G7's linking finds
the identity on the closed account and fails with `IDENTITY_IN_USE`. Reopening is a manual database
change; there is no endpoint for it.

**User side.** `/api/account/me` returns `notices.unread`. The account button shows a red dot and the
menu shows 「有 n 則未讀通知」 (n unread notices) linking to `/account`, which lists notices (kind,
items, reason, date, a 「我知道了」 (got it) button that marks one read) and the account id. The list
and the id live in `web/src/account/Notices.tsx`, inside the lazily loaded account page; the badge
count is a separate store (`web/src/account/noticeBadge.ts`) so it does not count as an account
change for sync.

**Retention.** Notices and takedown records live as long as the account. User account deletion
removes them with everything else. **Known gap:** deleting the account and signing in again with
the same identity creates a fresh account without the takedown markers, so an old device's adoption
can re-upload a removed item and the repeat-infringer history starts over. Closing that needs a table
that survives account deletion (a later migration). Admin audit rows follow `AUDIT_RETENTION_DAYS`.

### Wording checklist (owner: G4 unless noted)

Every place that promises 「不會上傳」 (never uploaded) or that nothing is stored must be
reworded to "only on this device unless you sign in and turn on sync; then kept privately for you":

| Location | Kind |
|---|---|
| `web/src/App.tsx` (about text: 「本站不儲存任何音樂檔案…」) | UI text |
| `web/src/components/Legal.tsx`: privacy policy (localStorage list, account data, OAuth, history, retention, export, deletion) and terms (user content, takedown, repeat infringers) | UI text |
| `web/src/chords/ChordHubPage.tsx` (private-mode warning) | UI text, check only |
| `web/src/chords/sheetStore.ts`, `web/src/chords/practiceRecords.ts`, `web/src/tab/tabFiles.ts`, `web/src/transcribe/songStore.ts` | code comments (G3) |
| `packages/midi-core/src/chordSheetStore.ts`, `packages/midi-core/src/songBackup.ts`, `packages/midi-core/src/songLibrary.ts` | code comments (G3) |
| `ChordEditorPage.tsx`, `FindSheetsPage.tsx` (save note), `PracticeHistory.tsx`, `MySongs.tsx`, `MidiPreviewPage.tsx`, `TabPracticePage.tsx`, `Intro.tsx` (privacy, chord-sheet FAQ) | UI text (G3): switches on `useCloudSynced()` (signed in); the signed-out wording is unchanged |
| `README.md` and `README.zh-TW.md` (TAB section, privacy section, env table) | docs |
| `CONSENT_VERSION` | bump it when the new policy ships, so users re-consent. It is the `consentVersion` live setting (default `1`); G4 does not change the default, the owner raises it at launch |
| Per-page notes that say 「不會上傳」 (not uploaded): `ChordEditorPage.tsx`, `FindSheetsPage.tsx` (save note), `PracticeHistory.tsx`, `MySongs.tsx`, `MidiPreviewPage.tsx`, `TabPracticePage.tsx`, `Intro.tsx` (privacy and chord-sheet FAQ items) | UI text. Still true while signed out, so G4 left them. G3 makes them account-aware (for example with `useAccount()`) when sync ships. Audio, microphone and MIDI-input notes stay as they are |

## 11. Backups (G5; required before launch)

Once synced data lives on the server, losing the VM loses users' data. Before `PUBLIC_ORIGIN` is set
in production:

- `infra/backup/pg-backup.sh`: `pg_dump -Fc` from the database container, then upload to a GCS
  bucket in an Always Free region (`us-west1`). It runs daily from a systemd timer
  (`infra/backup/*.service`, `*.timer`).
- **Size it to stay at $0.** The free tier is about 5 GB-months of storage. The dump is roughly the
  synced bytes (MIDI and TAB files barely compress) plus a small rest of the database. With
  `SYNC_TOTAL_QUOTA_MB = 500`, keeping **7 daily dumps** (lifecycle: delete after 7 days) is at most
  about 7 × 0.6 GB ≈ 4.2 GB. If usage grows, raise the cap and either keep fewer dumps or accept a
  few cents a month. G5 checks the current free-tier numbers when writing the runbook.
  - Checked 2026-12-16 ([runbooks/backup.md](runbooks/backup.md)): 5 GB-months of Standard storage,
    summed over `us-west1`, `us-central1` and `us-east1`. The bucket **must have soft delete off**
    (default is 7 days, and soft-deleted objects are billed, which would double the 4.2 GB). Uploads
    from the VM to a bucket in the same region are not charged.
  - The VM writes with a dedicated service account that has only `roles/storage.objectCreator` on
    the bucket: it cannot read, overwrite or delete dumps. Restores download with the owner's account.
- Check that the IPv6-only VM can reach `storage.googleapis.com`. If not, note the workaround.
  Google's docs say a VM with an external IPv6 address reaches Google APIs without special DNS;
  the runbook has an on-VM check and an untested fallback.
- `docs/runbooks/restore.md`: how to restore into a fresh database. **Do the drill once** and record
  the date.
- G5 writes the scripts and docs only. Installing them on `free-vm` is done by the owner, or on the
  owner's explicit request.

## 12. Testing

- Server: `node --test` route tests in the `routes-inject` style, using the stub provider and the
  local dev Postgres. They need `TEST_DATABASE_URL` (or `DATABASE_URL`) and are skipped without
  it, because CI has no database. The database may be shared, so tests use random subjects and
  delete only their own rows. They cover:
  - every ID-token check in §5.4 (one test per rejected claim);
  - CSRF, cookie attributes, and session idle/absolute expiry;
  - claim idempotency and the second-account case;
  - sync versions, 409 paths, tombstones and resync;
  - quotas, `HASH_MISMATCH`, and the blob semaphore.
- `midi-core`: engine tests against an in-memory fake `SyncApi`. They cover adoption, conflict copy,
  eviction-is-not-delete, retry after a failed request, and two devices interleaving.
- Web e2e (Playwright, **headless**): two browser contexts signed in as the same stub subject. A sheet
  created in one appears in the other; deleting it propagates; sign-out with clear empties the
  device.
- The sign-in e2e tests need a real server and database, so they have their own config,
  `web/playwright.account.config.ts` (tests in `web/e2e-account/`, run with
  `pnpm --filter ./web test:e2e:account` and `TEST_DATABASE_URL`). It starts the API server with
  `AUTH_STUB=1` and `PUBLIC_ORIGIN` set to its own Vite origin, on ports apart from the normal e2e
  run. The default `pnpm --filter ./web test:e2e` keeps mocking `/api` and needs no database (CI). Tests pick a
  random stub subject by rewriting `GET /api/auth/stub/start` with `page.route`, and delete their
  own accounts afterwards. G3 and G8 add their sync tests there. G7's `link.spec.ts` covers link
  success, `IDENTITY_IN_USE`, unlink and `LAST_IDENTITY` with `stub` and `stub2`. When several
  worktrees run it at once, give each its own `E2E_ACCOUNT_PORT` and `E2E_ACCOUNT_API_PORT`.
- G8's sync suite is `web/e2e-account/sync.spec.ts` (helpers in `syncHelpers.ts`). Two browser
  contexts sign in as one random stub subject and run as one serial group. They cover:
  - chord sheet create, edit and delete in both directions, and a forced concurrent edit that leaves
    exactly one 「（衝突副本）」;
  - a song with its MIDI bytes, and a TAB file whose blob is only downloaded when it is opened;
  - a chord practice record, and an anonymous piano player claimed at sign-in and visible on the
    other device;
  - a failed `/api/sync/*` whose queue survives a reload and then drains;
  - the export NDJSON, including decoded blobs;
  - sign-out with "keep" and then sign-in again (no duplicates, no rewrites);
  - sign-out with "clear" and then sign-in again (everything is pulled back);
  - account deletion, checked with SQL;
  - feature off: `/api/config` is rewritten to have no providers, and no `/api/sync` or
    `/api/account` request is made.
- `web/e2e-account/scores.spec.ts` covers the added collections: guitar and piano rhythm scores made on
  one device appear on the other's open `/practice`; section mastery merges; a device upgraded from
  the older state uploads nothing old before the answer (both answers); sign-out with keep and clear.
- The account e2e server runs with `RATE_LIMIT_API_PER_MIN=100000` and
  `RATE_LIMIT_AUTH_PER_15MIN=1000`. All test traffic comes from 127.0.0.1: the default `/api` limit
  of 120 per minute blocked `/api/config` partway through the run, and the suite signs in about 20
  times, so one CI retry used to push later tests over the 20-per-15-minutes sign-in limit.
- CI runs the database tests and the account e2e in a separate `account` job with a PostgreSQL
  service (`.github/workflows/ci.yml`). The other jobs still have no database.

### Load check (2026-12-16, G8)

Script: `server/scripts/sync-load.ts` (`fetch` and `pg` only, no new packages). Run it with
`pnpm exec tsx server/scripts/sync-load.ts`; the header lists the environment variables. Point it only at
a throwaway database.

**Setup**
- Production image (`infra/Dockerfile`, built from `develop`) run with `--memory=256m
  --memory-swap=256m` and `NODE_OPTIONS=--max-old-space-size=128`, against its own
  `postgres:17-alpine` container. Both were removed afterwards. Docker ran in WSL2 on a 12-core
  machine.
- `NODE_ENV=production`. The feature was turned on with `PUBLIC_ORIGIN` and dummy Google
  credentials. Accounts and sessions were seeded straight into `accounts` and `account_sessions`
  with SQL, because the stub provider is refused in production.
- Memory was read from the container's cgroup: `memory.peak`, `memory.events`, and
  `memory.current` sampled about every 0.5 s. `/proc/1/status` was read as well, and `docker
  inspect` for `OOMKilled`.

**What one run does** (6 accounts):
1. Upload 60 blobs (274 MB) through 24 concurrent connections, retrying 503 after `Retry-After`
   like the client does. Four accounts get 5 TAB files of 9.8 MB each (49 MB, near the 50 MB
   quota); two accounts get 20 songs of 1.95 MB each.
2. Send three blobs that should be refused: a 10 MB + 1 TAB file, a 2 MB + 1 song, and one more
   TAB file on a full account.
3. Download all 60 blobs (24 concurrent) and compare their bytes.
4. Export one 49 MB account (65 MB of NDJSON). Then export three accounts at once while 20
   downloads run.
5. Send 40 simultaneous downloads with no retry.

| Run | Results | cgroup `memory.peak` | OOM |
|---|---|---|---|
| 1 run (6 accounts) | 120/120 uploads stored (6 × 503 retried); 413 `PAYLOAD_TOO_LARGE` ×2; 413 `QUOTA_EXCEEDED`; 60/60 downloads byte-identical; export 1.2 s alone, about 5.4 s with three in parallel; burst: 18 × 200 + 22 × 503 `SERVER_BUSY` (exactly 2 active + 16 queued) | **127 MiB** (node `VmHWM` 164 MiB, of which about 63 MiB is shared file pages) | no (`oom_kill 0`) |
| 2 runs in parallel (12 accounts, 48 connections) | Same, plus 507 `STORAGE_FULL` ×5 once the server total passed 500 MB (default `SYNC_TOTAL_QUOTA_MB`). No transport errors, no 5xx other than 503/507, no error logs | **175 MiB** (sampled `memory.current` max 164 MiB) | no |
| `SYNC_TOTAL_QUOTA_MB=1` | meta PUT 200, blob PUT 507 `STORAGE_FULL` | – | – |

- The idle container uses about 30 MiB. The peak is driven by the two blob slots: one 10 MB upload
  exists several times in memory at once (the request chunks, the concatenated body, and the pg
  bind message). More concurrency only lengthens the queue, so the peak does not grow with load.
- The headroom is about 80 MiB under 256 MiB. Raising `BLOB_CONCURRENCY` above 2, or the TAB blob
  limit above 10 MB, needs a new check.
- 413 for an oversized blob comes from the `Content-Length` check, before the body is read. The
  client saw a clean 413 and no connection reset.
- The repository's `infra/docker-compose.yml` sets **no** memory limit and no `NODE_OPTIONS`. The
  256 MB / 128 MB figures come from the VM compose, which is not in git. To keep the limits
  documented, add `mem_limit: 256m` and `NODE_OPTIONS` to the repository compose.

## 13. Work groups

Each group is one agent in its own git worktree, with one PR into `develop`. File ownership below
avoids most conflicts. Shared registration files (`server/src/index.ts`, `server/src/routes/deps.ts`,
`web/src/api.ts`) only get small additions, and the later PR rebases.

### Wave 0: foundation (serial, must merge first)

**G0: contract, schema, sessions and the stub provider**
- This document.
- `006_accounts.sql`.
- `server/src/account/`: sessions, cookies, `optionalAccount` and `requireAccount`, the provider
  interface, the `stub` provider, `start`, `callback`, `me` and `logout` routes, and the
  `/api/config` flag.
- `packages/midi-core/src/sync/types.ts`: collections, item shapes, API request and response types.
- `web/src/account/session.ts`: the web seam (§5.7.1).
- Tests for all of the above.

### Wave 1: parallel, after G0 merges

| Group | Scope | Owns | Migration |
|---|---|---|---|
| **G1** Google + web account UI | `google` provider. Web: sign-in button, account menu, `#signin=` handling, sign-out dialog (keep or clear), account page (identities, export, delete account) | `server/src/account/providers/google.ts`, `web/src/account/**` except `session.ts` | – |
| **G2** Server sync API | `/api/sync/*`, versions, tombstones and their cleanup job, quotas, global cap, hash check, blob semaphore, export endpoint | `server/src/sync/**`, `server/src/routes/sync.ts` | `007` |
| **G3** Sync engine + web adapters | `midi-core` engine; web adapters for `chordSheet`, `chordPractice`, `song`, `tabFile`; `arpeglow-sync` state; adoption; eviction marking 「雲端」; code-comment wording | `packages/midi-core/src/sync/engine.ts`, `web/src/sync/**`, small hooks in the four stores | – |
| **G4** Practice claim, account deletion, legal text | `/api/account/claim`, practice-route ownership, retention change, `/api/privacy/delete` semantics, `/api/account/delete`, `Legal.tsx`, `App.tsx`, README and README.zh-TW, `CONSENT_VERSION` note | `server/src/practice.ts`, `server/src/routes/practice.ts`, `server/src/account/delete.ts`, `web/src/components/Legal.tsx` | – |
| **G5** Ops (no deployment) | Backup scripts and systemd units, restore runbook, OAuth console setup checklist, `.env.example` | `infra/backup/**`, `docs/runbooks/**`, `docs/oauth-setup.md` | – |

G3 builds against a fake `SyncApi` until G2 merges, then runs the e2e test against the real server
in a follow-up commit on its own branch.

### Wave 2: after wave 1 merges

| Group | Scope | Migration |
|---|---|---|
| **G6** Personal history | Local store, `history` collection adapter, 「最近看過」 UI, settings switch, privacy text paragraph | `008` if needed |
| **G7** Microsoft + linking | `microsoft` provider (issuer per `tid`), `link=1`, unlink, `IDENTITY_IN_USE`, `LAST_IDENTITY` | `009` if needed |
| **G8** End-to-end hardening | Full Playwright suite (headless) across sign-in, sync, sign-out, deletion; load check of blob limits on the 256 MB container | – |
| **G9** Takedown notices | In-app notices, admin takedown / lift / close account, `TAKEN_DOWN` re-upload block, account id on `/account` (§10.1) | `010` |

### Launch checklist

1. Waves 0–2 merged; e2e green.
2. Google consent screen in production for `free-vm.tail0aa9e3.ts.net` (Q1).
3. Backups installed and one restore drill done.
4. Legal text reviewed; `CONSENT_VERSION` bumped.
5. Set `PUBLIC_ORIGIN` and `GOOGLE_*` in production; release as a minor version (3.8.0).
