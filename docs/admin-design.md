# Admin 後台設計：登入（帳密 + TOTP + 信任裝置 90 天）、稽核紀錄、線上設定

這份文件是後端（`feat/admin-api`）和前端（`feat/admin-ui`）共用的規格。兩邊平行開發，**API 形狀以這裡為準**；
任何一邊需要改規格，先改這份文件並在 commit message 說明。

## 部署環境（實作時要記得）

- 網站公開在 Tailscale Funnel：`https://free-vm.tail0aa9e3.ts.net`，Funnel 轉到 VM 上的 `127.0.0.1:8787`。
- Funnel 會**覆寫** `X-Forwarded-For` 成訪客真實 IP（已實測：客戶端自帶的值會被丟掉），並帶 `X-Forwarded-Proto: https`、
  `X-Forwarded-Host`。app 只綁 127.0.0.1，所以正式環境設 `TRUST_PROXY=1` 是安全的，`req.ip` 就是真實 IP。
- VM 是 e2-micro（1 GB RAM），app container 上限 256 MB、`--max-old-space-size=128`。
  - 密碼雜湊用 **非同步** `crypto.scrypt`（N=16384, r=8, p=1，約 16 MB），不要用 `scryptSync`、不要加大 N。
- **不新增後端套件**：scrypt、TOTP（RFC 6238 HMAC-SHA1）、隨機 token、SHA-256 都用 `node:crypto`。
- 前端可以新增 `qrcode`（在瀏覽器本機產生 QR code）。**TOTP secret 絕對不能送到任何外部 QR 服務。**
- image 在本機 build，VM 上只 `docker load`。VM 用的 compose 是 `infra/docker-compose.vm.yml`（不在 git 裡，由整合者維護），
  新增的 env 變數請列在 `infra/.env.example` 與 README。

## 隱私原則（沿用現有程式）

- 現有程式的原則：**訪客 IP 只存在記憶體，不寫進資料庫或日誌**。
- 例外：**已登入的管理者**的操作與 session 可以記錄 IP（營運者自己的稽核需求）。
- **未登入者的失敗登入**：稽核紀錄只記「嘗試的帳號名稱（截斷 64 字）」與結果，**不記 IP**。IP 只用在記憶體裡的限流。
- 隱私權政策頁面（`web/src/components/Legal.tsx`）與 README 要補一句：管理後台會記錄管理者的操作與 IP。

## 驗證方式

| 方式 | 用途 | 權限 |
|---|---|---|
| **Session cookie**（帳密 + TOTP 登入；信任裝置可免 TOTP） | 管理介面與所有管理 API | 全部 `/api/admin/*`（讀取與修改） |

- **`ADMIN_TOKEN` 只用來初始化第一位管理者**（見「網頁初始化」）。它**不能**當作 API 的 Bearer token 使用，
  `Authorization` header 一律忽略。所有 `/api/admin/*`（setup 與 auth 的登入端點除外）沒有有效 session 就回 401 `UNAUTHORIZED`。
- 原本「沒設定 ADMIN_TOKEN 時整個 admin API 回 404」的行為移除。

### 修改類請求（POST / PUT / PATCH / DELETE）的 CSRF 防護

1. 必須是 session 驗證。
2. `Origin` header 必須存在，且 host 等於請求的 host（考慮 `X-Forwarded-Host`，TRUST_PROXY 時）。開發時 Vite proxy 會改 Host，
   所以另外允許 env `ADMIN_ALLOWED_ORIGINS`（逗號分隔，例如 `http://localhost:5173`）。
3. 有 body 的請求 `Content-Type` 必須是 `application/json`。
4. cookie 本身 `SameSite=Strict`。

## 登入流程

```
POST /api/admin/auth/login {username, password}
  ├─ 帳密錯 / 帳號停用 / 鎖定中 → 401 {error:'INVALID_CREDENTIALS'}（同一個訊息，不透露是哪個錯）
  ├─ 帳密對，且帶著此帳號有效的「信任裝置」cookie → 建立 session → 200 {step:'done', user}
  ├─ 帳密對，帳號還沒設定 TOTP → 200 {step:'totp_setup', challengeId, secret, otpauthUri}
  └─ 帳密對，已設定 TOTP → 200 {step:'totp', challengeId}

POST /api/admin/auth/totp {challengeId, code, rememberDevice}
  ├─ code 錯 / challenge 過期 → 401 {error:'INVALID_CODE'}
  └─ 正確 → 建立 session（＋ rememberDevice 時發信任裝置 cookie）→ 200 {step:'done', user}
     totp_setup 的 challenge 用同一支 API：驗證成功才把 TOTP 標記為啟用
```

- **challenge**：存在記憶體（Map），5 分鐘過期，最多嘗試 5 次，用完即刪。綁定 user id 與是否為 setup。重啟後失效，重新登入即可。
- **TOTP**：RFC 6238，SHA1、30 秒、6 位數，允許前後各 1 個時間窗（±30 秒）。
  **同一個時間窗的 code 不能重複使用**：成功後把 step 寫進 `admin_users.totp_last_step`，之後只接受更大的 step。
- **otpauthUri**：`otpauth://totp/Arpeglow:<username>?secret=<BASE32>&issuer=Arpeglow&algorithm=SHA1&digits=6&period=30`
  （issuer 用 settings 的 siteName，預設 `Arpeglow`）。

### 信任裝置（3 個月內免 TOTP）

- TOTP 驗證成功時勾選「記住這台裝置 90 天」→ 發 `yt2_admin_device` cookie。
- cookie 值是 32 bytes 隨機 token（base64url）；DB 只存 SHA-256。綁定 user。
- **仍然要輸入帳號密碼**，只是省略 TOTP。
- 有效期 90 天（從發出時算，使用時不延長）。
- 以下情況全部失效：管理者在介面撤銷、該帳號改密碼、重設 TOTP、帳號停用。
- 介面「我的帳號」列出自己的信任裝置（建立時間、最後使用時間、到期時間、User-Agent 摘要、IP），可以撤銷單一或全部。

### Session

- `yt2_admin_session` cookie：32 bytes 隨機 token，DB 只存 SHA-256（重啟後 session 仍有效）。
- 閒置 2 小時過期、絕對 12 小時過期。每次請求最多每分鐘更新一次 `last_seen_at`。
- 改密碼時：撤銷該帳號其他所有 session（保留目前這個）。停用帳號：撤銷全部。

### Cookie 屬性

| cookie | Path | 屬性 | Max-Age |
|---|---|---|---|
| `yt2_admin_session` | `/api/admin` | HttpOnly; Secure; SameSite=Strict | 不設（session cookie），伺服器端控制過期 |
| `yt2_admin_device` | `/api/admin/auth` | HttpOnly; Secure; SameSite=Strict | 90 天 |

- `Secure`：env `COOKIE_SECURE` 預設 `true`。瀏覽器允許 `http://localhost` 使用 Secure cookie，開發不用關。
- 不新增 `@fastify/cookie`：自己解析 `Cookie` header、自己組 `Set-Cookie`（量很小）。

### 防暴力破解

- 每個 IP（記憶體）：登入 + TOTP 請求合計 15 分鐘 10 次，超過回 429（沿用 `RateLimiter` / `LimitError`）。
- 每個帳號：連續失敗 5 次（密碼或 TOTP 都算）→ `locked_until = now + 15 分鐘`，之後每多 5 次加倍，上限 24 小時。成功登入歸零。
  鎖定中仍回 `INVALID_CREDENTIALS`（不透露）。
- 帳號不存在時也要跑一次 scrypt（假雜湊），避免用回應時間判斷帳號是否存在。

## 第一個管理者：網頁初始化（`/admin` 上的初始化頁面）

使用者要求第一個管理者**在網頁上建立，不透過 CLI**。因為頁面在公開網址上，用兩道條件保護：

1. **只在資料庫裡沒有任何管理者時可用**。建立第一個之後，初始化 API 永久回 409 `SETUP_COMPLETED`。
2. **必須輸入初始化金鑰**：金鑰 = env `ADMIN_TOKEN`（營運者從 `.env` 取得）。沒設定 `ADMIN_TOKEN` 時初始化停用，回 403 `SETUP_DISABLED`。
   比對用 `timingSafeEqual`。錯誤回 401 `INVALID_SETUP_KEY`，並計入登入用的每 IP 限流（15 分鐘 10 次）。

| Method | Path | Body | 回應 |
|---|---|---|---|
| GET | `/api/admin/setup` | | `{needed: boolean, enabled: boolean}`。needed = 沒有任何管理者；enabled = 有設定 ADMIN_TOKEN 且資料庫可用 |
| POST | `/api/admin/setup` | `{setupKey, username, password}` | 200 `{step:'totp_setup', challengeId, secret, otpauthUri}`，接著用 `POST /api/admin/auth/totp` 完成，和一般首次設定 TOTP 相同 |

- 建立帳號要在 transaction 裡加 advisory lock，再確認 `admin_users` 是空的，避免兩個請求同時建立。
- 帳號名稱、密碼規則同一般管理者（密碼 ≥ 12 字）。
- 需要通過 Origin / JSON 檢查（同其他修改類請求），不需要 session。
- 稽核：`admin.setup`（actor = 新帳號名稱，記 IP，因為成功後他就是管理者）。失敗的初始化嘗試記 `admin.setup` ok=false、actor `?setup`，不記 IP。
- 如果帳號建好但 TOTP 還沒設定完就離開：用帳密登入會再回到 `totp_setup`，所以不會卡住。

前端：進入 `/admin` 先呼叫 `GET /api/admin/setup`。
- `needed && enabled` → 顯示「初始化管理者」表單：初始化金鑰、帳號、密碼、確認密碼 → QR 設定 TOTP → 進入後台。
- `needed && !enabled` → 顯示說明：請在伺服器 `.env` 設定 `ADMIN_TOKEN` 並重新啟動。
- 否則 → 一般登入畫面。

## 救援用 CLI（選用，不是建立管理者的必要步驟）

`server/src/cli.ts` → `node server/dist/cli.js <command>`，在 VM 上用
`sudo docker exec -it yt2-midi-app-1 node server/dist/cli.js ...` 執行（container 名稱刻意保留舊的 `yt2-midi` 前綴，改名 Arpeglow 不影響既有部署）。讀 `DATABASE_URL`。
只在忘記密碼、遺失 TOTP 裝置、所有管理者都被鎖定時使用。

| 指令 | 說明 |
|---|---|
| `create-admin <username>` | 建立管理者。密碼從 stdin 讀（不回顯）；沒有 TTY 時自動產生 24 字隨機密碼並印出一次。TOTP 未設定，第一次登入時在網頁上掃 QR 設定 |
| `reset-password <username>` | 重設密碼（同上），撤銷所有 session 與信任裝置 |
| `reset-totp <username>` | 清除 TOTP，下次登入重新設定，撤銷所有 session 與信任裝置 |
| `unlock <username>` | 清除失敗次數與鎖定 |
| `list-admins` | 列出管理者（不印任何雜湊或 secret） |

CLI 的操作也寫進稽核紀錄，actor 為 `cli`。

## 資料表（加進 `server/src/db.ts` 的 SCHEMA，`CREATE TABLE IF NOT EXISTS`）

```sql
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

CREATE TABLE IF NOT EXISTS admin_audit (
  id          bigserial PRIMARY KEY,
  created_at  timestamptz NOT NULL DEFAULT now(),
  actor       text NOT NULL,          -- username | 'cli' | 'system' | 嘗試的帳號（失敗登入，前綴 '?'）
  action      text NOT NULL,          -- 見下表
  target      text,                   -- 例如 'blocklist:12'、'setting:siteName'、'user:alice'
  detail      jsonb,                  -- before / after 等；絕不放密碼、TOTP code、secret、token
  ok          boolean NOT NULL DEFAULT true,
  ip          text                    -- 只有已登入的管理者操作才記
);
CREATE INDEX IF NOT EXISTS admin_audit_created_at_idx ON admin_audit (created_at);
CREATE INDEX IF NOT EXISTS admin_audit_actor_idx ON admin_audit (actor, created_at);

CREATE TABLE IF NOT EXISTS settings (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  text
);
```

- 稽核寫入用 `db.exec`（等待結果）。修改資料與寫稽核盡量在同一個 transaction；做不到時至少 await，失敗要回 500，不能默默略過。
- 稽核紀錄保留：env `AUDIT_RETENTION_DAYS`，預設 730 天。
- 過期 session、過期 / 撤銷超過 30 天的信任裝置，每小時清一次。

### 稽核 action 名稱

`admin.setup`、`auth.login`（ok=true/false，detail.reason: bad_password / locked / disabled / bad_totp / trusted_device）、`auth.totp_setup`、
`auth.logout`、`auth.password_change`、`auth.device_revoke`、`admin.create`、`admin.disable`、`admin.enable`、`admin.reset_totp`、
`admin.reset_password`、`admin.unlock`、`setting.update`、`setting.reset`、`featured.add`、`featured.remove`、`report.resolve`、
`blocklist.add`、`blocklist.remove`、`cache.purge`、`account.lookup`、`account.takedown`、`account.takedown_lift`、`account.close`
(the last four are user-account takedown actions, target `account:<id>`; see `docs/account-sync-design.md` §10.1).

## API

所有回應 JSON。錯誤一律 `{error: CODE, message?: string}`。時間一律 ISO 8601 UTC。

### 驗證（`/api/admin/auth/*`，除了 me / logout / password / devices 以外不需要 session）

| Method | Path | Body | 回應 |
|---|---|---|---|
| POST | `/api/admin/auth/login` | `{username, password}` | 見登入流程 |
| POST | `/api/admin/auth/totp` | `{challengeId, code, rememberDevice: boolean}` | `{step:'done', user}` |
| GET | `/api/admin/auth/me` | | `{user}` 或 401 |
| POST | `/api/admin/auth/logout` | | 204，清除 session cookie（不清信任裝置） |
| POST | `/api/admin/auth/password` | `{currentPassword, newPassword}` | 204。新密碼 ≥ 12 字 |
| GET | `/api/admin/auth/devices` | | `{items: TrustedDevice[], currentId: number\|null}` |
| DELETE | `/api/admin/auth/devices/:id` | | 204（`:id` 為 `all` 時撤銷自己全部） |

`login` / `totp` 也要過 Origin 檢查（它們是修改類請求，但不需要 session）。

```ts
type AdminUser = {
  id: number; username: string; totpEnabled: boolean; disabled: boolean;
  lastLoginAt: string | null; createdAt: string; createdBy: string | null; lockedUntil: string | null;
};
type TrustedDevice = {
  id: number; createdAt: string; lastUsedAt: string | null; expiresAt: string; ip: string | null; userAgent: string | null;
};
```

### 管理者帳號（所有管理者權限相同）

| Method | Path | Body | 回應 |
|---|---|---|---|
| GET | `/api/admin/users` | | `{items: AdminUser[]}` |
| POST | `/api/admin/users` | `{username}` | 201 `{user, initialPassword}`。隨機產生 24 字密碼，只顯示這一次 |
| POST | `/api/admin/users/:id/disable` | | 204。不能停用自己；不能停用最後一個啟用中的帳號 |
| POST | `/api/admin/users/:id/enable` | | 204 |
| POST | `/api/admin/users/:id/reset-totp` | | 204 |
| POST | `/api/admin/users/:id/reset-password` | | 200 `{initialPassword}` |
| POST | `/api/admin/users/:id/unlock` | | 204 |

### 稽核紀錄

`GET /api/admin/audit?limit=50&before=<id>&actor=&action=&target=`
→ `{items: AuditEntry[], nextBefore: number | null}`（依 id 遞減，limit 上限 200）

```ts
type AuditEntry = {
  id: number; createdAt: string; actor: string; action: string; target: string | null;
  detail: unknown; ok: boolean; ip: string | null;
};
```

### 設定

env 是預設值，資料庫的值優先。

`GET /api/admin/settings` →
```ts
{
  items: Array<{
    key: string; label: string; description: string;
    type: 'string' | 'int' | 'date' | 'email';
    value: string | number | null;      // 目前生效的值
    default: string | number | null;    // env 或程式預設
    source: 'db' | 'env' | 'default';
    live: boolean;                      // false = 需要重啟才生效
    min?: number; max?: number;
    updatedAt: string | null; updatedBy: string | null;
  }>;
  secrets: { youtubeApiKey: boolean; adminToken: boolean; database: boolean };  // 只顯示有沒有設定
}
```
`PUT /api/admin/settings/:key` `{value}` → 200 新的 item；`DELETE /api/admin/settings/:key` → 200 item（恢復 env/預設）。

可在介面修改的設定：

| key | 對應 env | 型別 | 即時生效 |
|---|---|---|---|
| `siteName` | SITE_NAME | string ≤ 40 | 是 |
| `operatorName` | OPERATOR_NAME | string ≤ 100 | 是 |
| `contactEmail` | CONTACT_EMAIL | email | 是 |
| `governingLaw` | GOVERNING_LAW | string ≤ 100 | 是 |
| `legalEffectiveDate` | LEGAL_EFFECTIVE_DATE | date (YYYY-MM-DD) | 是 |
| `consentVersion` | CONSENT_VERSION | string ≤ 20 | 是（改了所有訪客要重新同意） |
| `takedownResponseDays` | TAKEDOWN_RESPONSE_DAYS | int 1–30 | 是 |
| `dailyYoutubeSearchBudget` | DAILY_YOUTUBE_SEARCH_BUDGET | int 0–1000 | 是（QuotaGuard 加 setter） |
| `cacheTtlMinutes` | CACHE_TTL_MINUTES | int 5–10080 | 否 |
| `eventsRetentionDays` | EVENTS_RETENTION_DAYS | int 30–3650 | 否 |
| `rateLimitSearchPerMin` | RATE_LIMIT_SEARCH_PER_MIN | int 0–600 | 否 |
| `rateLimitYoutubePerHour` | RATE_LIMIT_YOUTUBE_PER_HOUR | int 0–1000 | 否 |
| `rateLimitYoutubePerDay` | RATE_LIMIT_YOUTUBE_PER_DAY | int 0–10000 | 否 |
| `searchTemplates` | (none: admin only) | json, validated by `server/src/searchTemplates.ts` (≤ 6 KB; PUT body limit raised from 4 KB to 8 KB) | 是 (editor in 設定 with 「試算」 preview: `POST /api/admin/search-templates/preview`) |

- `/api/config`（公開）改成每次讀目前生效的設定（記憶體快取，設定修改時更新）。
- 「否」的設定：啟動時讀 DB 的值；介面標示「重啟後生效」。
- `YOUTUBE_API_KEY`、資料庫密碼、`ADMIN_TOKEN` **不能**從介面看或改。

### User accounts: takedown notices and closing accounts

`GET /api/admin/accounts/:id`, `POST /api/admin/accounts/:id/takedown`, `POST /api/admin/accounts/:id/lift`,
`POST /api/admin/accounts/:id/close`. Lookup is by exact account id only and returns metadata, never content.
The contract is in `docs/account-sync-design.md` §10.1. The admin UI tab is 「使用者下架」 (user takedowns).

### 既有的管理 API

`/api/admin/stats`、`featured`、`reports`、`blocklist`、`cache` 的路徑與回應**不變**，只把驗證換成新的
`requireAdmin`（只接受 session），修改類加上 CSRF 檢查與稽核紀錄。

## 前端

- 路徑 `/admin`，用 `React.lazy` 載入 `web/src/admin/AdminApp.tsx`，一般訪客不下載後台程式碼。
- `/admin` 不顯示同意視窗、不送使用紀錄（track）。
- 伺服器對 `/admin` 回應加 `X-Robots-Tag: noindex, nofollow`；前端也在 `/admin` 設 `<meta name="robots" content="noindex">`。
- 所有 fetch 用 `credentials: 'same-origin'`，修改類帶 `Content-Type: application/json`。
- 401 → 回到登入畫面。

畫面：

1. **登入**：帳號、密碼 → TOTP 6 位數（數字鍵盤、自動送出）＋「記住這台裝置 90 天」勾選 → 進入後台。
   首次設定：顯示 QR（`qrcode` 套件本機產生）＋ 可複製的 base32 secret ＋ 輸入一次 code 確認。
2. **後台分頁**：
   - 總覽：`/api/admin/stats`（訪客、搜尋、今日 YouTube 用量、熱門關鍵字…）＋ `/api/admin/cache` 的配額狀態。
   - 檢舉：列表（open / blocked / dismissed / all）、封鎖或駁回。
   - 封鎖清單：新增（kind + value + reason）、刪除。
   - 精選影片：新增（網址或 ID + 備註 + 排序）、刪除。
   - 快取：統計、清除指定關鍵字或全部（要二次確認）。
   - 設定：依 `GET /api/admin/settings` 產生表單，顯示來源（db / env / 預設）、「重啟後生效」標記、恢復預設按鈕；機密只顯示已設定 / 未設定。
   - 稽核紀錄：表格、依 actor / action 篩選、「載入更多」。失敗的登入以紅色標示。
   - 管理員：列表、新增（顯示一次性初始密碼）、停用 / 啟用、重設 TOTP、重設密碼、解除鎖定。
   - 我的帳號：改密碼、信任裝置清單（撤銷單一 / 全部）、登出。
3. 樣式沿用 `styles.css` 的變數與風格，桌機為主，手機可用。

## 驗收

- 未登入呼叫任何 `/api/admin/*`（讀取或修改）→ 401；帶 `Authorization: Bearer <ADMIN_TOKEN>` 呼叫任何 `/api/admin/*` → 一樣 401（token 不能當 API 金鑰）。
- 密碼對、TOTP 錯 → 失敗；同一個 TOTP code 用第二次 → 失敗。
- 勾選記住裝置後登出再登入：只需要帳密。撤銷該裝置後：又需要 TOTP。
- 改密碼後：其他 session 與所有信任裝置失效。
- 連續 5 次錯誤 → 帳號鎖定 15 分鐘。
- app 重啟後 session 仍有效。
- 每個修改操作恰好一筆稽核紀錄；稽核紀錄裡沒有密碼、code、secret、token。
- `pnpm build` 通過；`docker build -f infra/Dockerfile .` 通過。
