/**
 * 選用登入的設定（docs/account-sync-design.md §9）：只從環境變數讀，啟動時讀一次。
 * 純函式，不碰 process.env 以外的東西，測試直接傳 env 物件。
 *
 * 功能開關：PUBLIC_ORIGIN 有設定、資料庫有設定、而且至少一個 provider 可用時才開；否則 providers 是空的，前端什麼都不顯示。
 */

/** stub、stub2 只在 AUTH_STUB=1（非正式環境）；stub2 是第二個假 provider，用來測試連結（§5.8） */
export type ProviderId = 'google' | 'microsoft' | 'stub' | 'stub2';
export const PROVIDER_IDS: readonly ProviderId[] = ['google', 'microsoft', 'stub', 'stub2'];
export const isProviderId = (v: unknown): v is ProviderId => typeof v === 'string' && (PROVIDER_IDS as readonly string[]).includes(v);

export interface AccountConfig {
  /** 例如 https://free-vm.tail0aa9e3.ts.net（沒有結尾斜線）。null = 功能關閉。絕不從 Host header 推導 */
  publicOrigin: string | null;
  /** CSRF 檢查允許的 Origin：PUBLIC_ORIGIN + ACCOUNT_ALLOWED_ORIGINS（小寫、去結尾斜線） */
  allowedOrigins: ReadonlySet<string>;
  /** 有設定 client id / secret 的 provider（實作由各組加進 providers/index.ts） */
  google: { clientId: string; clientSecret: string } | null;
  microsoft: { clientId: string; clientSecret: string } | null;
  /** AUTH_STUB=1 而且不是正式環境（啟用 stub 與 stub2） */
  stub: boolean;
  /** 每個帳號的同步容量（bytes） */
  accountQuotaBytes: number;
  totalQuotaBytes: number;
}

export class AccountConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AccountConfigError';
  }
}

type Env = Record<string, string | undefined>;

/** 只接受 http(s) 的 origin（不能有路徑），回傳正規化後的值；不合法回 null */
export function normalizeOrigin(v: string | undefined): string | null {
  const s = (v ?? '').trim();
  if (!s) return null;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if ((u.pathname !== '/' && u.pathname !== '') || u.search || u.hash || u.username || u.password) return null;
  return u.origin.toLowerCase();
}

const mb = (env: Env, name: string, def: number) => {
  const raw = (env[name] ?? '').trim();
  const n = Number(raw);
  return (raw && Number.isFinite(n) && n > 0 ? n : def) * 1024 * 1024;
};

const pair = (id: string | undefined, secret: string | undefined) =>
  id?.trim() && secret?.trim() ? { clientId: id.trim(), clientSecret: secret.trim() } : null;

/**
 * 讀設定。AUTH_STUB=1 遇到 NODE_ENV=production 直接丟錯：server 拒絕啟動，不會默默停用。
 * PUBLIC_ORIGIN 有填但格式不對也丟錯（打錯字不該讓功能默默關掉或變成錯的網址）。
 */
export function loadAccountConfig(env: Env): AccountConfig {
  const production = (env.NODE_ENV ?? '').trim() === 'production';
  const stubFlag = (env.AUTH_STUB ?? '').trim() === '1';
  if (stubFlag && production) {
    throw new AccountConfigError('AUTH_STUB=1 不能在正式環境（NODE_ENV=production）使用，請移除 AUTH_STUB');
  }
  const rawOrigin = (env.PUBLIC_ORIGIN ?? '').trim();
  const publicOrigin = normalizeOrigin(rawOrigin);
  if (rawOrigin && !publicOrigin) {
    throw new AccountConfigError(`PUBLIC_ORIGIN 格式不正確（要像 https://example.com，不能有路徑）：${rawOrigin}`);
  }
  const allowed = new Set<string>();
  if (publicOrigin) allowed.add(publicOrigin);
  for (const part of (env.ACCOUNT_ALLOWED_ORIGINS ?? '').split(',')) {
    const o = normalizeOrigin(part);
    if (o) allowed.add(o);
  }
  return {
    publicOrigin,
    allowedOrigins: allowed,
    google: pair(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET),
    microsoft: pair(env.MICROSOFT_CLIENT_ID, env.MICROSOFT_CLIENT_SECRET),
    stub: stubFlag && !production,
    accountQuotaBytes: mb(env, 'SYNC_ACCOUNT_QUOTA_MB', 50),
    totalQuotaBytes: mb(env, 'SYNC_TOTAL_QUOTA_MB', 500),
  };
}
