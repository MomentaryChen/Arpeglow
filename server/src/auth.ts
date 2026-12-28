import { createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import type pg from 'pg';
import type { ErrorExtra } from './errors.js';

/**
 * 管理後台驗證（docs/admin-design.md）
 * - 密碼：非同步 scrypt（N=16384, r=8, p=1，約 16 MB 記憶體）
 * - TOTP：RFC 6238（HMAC-SHA1、30 秒、6 位數、前後各 1 個時間窗），同一個時間窗不能重複使用
 * - session / 信任裝置：32 bytes 隨機 token，資料庫只存 SHA-256
 * 全部只用 node:crypto，不新增套件。絕不記錄密碼、code、secret 或 token 原文。
 */

export type Queryable = pg.Pool | pg.PoolClient;

// ---------- 密碼 ----------

const SCRYPT = { N: 16384, r: 8, p: 1, keyLen: 32, saltLen: 16 };
const MAX_PASSWORD_LEN = 1024;
export const MIN_PASSWORD_LEN = 12;

function scryptAsync(password: string, salt: Buffer, N: number, r: number, p: number, keyLen: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, keyLen, { N, r, p, maxmem: 64 * 1024 * 1024 }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SCRYPT.saltLen);
  const key = await scryptAsync(password, salt, SCRYPT.N, SCRYPT.r, SCRYPT.p, SCRYPT.keyLen);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [N, r, p] = parts.slice(1, 4).map(Number);
  // 只接受我們自己產生的參數，避免竄改的雜湊讓 scrypt 吃光記憶體
  if (N !== SCRYPT.N || r !== SCRYPT.r || p !== SCRYPT.p) return false;
  const salt = Buffer.from(parts[4], 'base64');
  const expected = Buffer.from(parts[5], 'base64');
  const key = await scryptAsync(password.slice(0, MAX_PASSWORD_LEN), salt, N, r, p, expected.length || SCRYPT.keyLen);
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** 帳號不存在時用來跑一次 scrypt，讓回應時間不透露帳號是否存在 */
let dummyHash: Promise<string> | null = null;
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(16).toString('hex'));
  return dummyHash;
}

const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
/** 隨機初始密碼（24 字，去掉容易混淆的字元） */
export function generatePassword(length = 24): string {
  let s = '';
  for (let i = 0; i < length; i++) s += PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)];
  return s;
}

/** 新密碼哪裡不合格（WEAK_PASSWORD 的 message 與給後台翻譯的 detail / params）；合格回 null */
export function validateNewPassword(pw: unknown): (ErrorExtra & { message: string }) | null {
  if (typeof pw !== 'string') return { detail: 'PASSWORD_NOT_TEXT', message: '密碼格式不正確' };
  if (pw.length < MIN_PASSWORD_LEN) {
    return { detail: 'PASSWORD_TOO_SHORT', params: { min: MIN_PASSWORD_LEN }, message: `新密碼至少要 ${MIN_PASSWORD_LEN} 個字` };
  }
  if (pw.length > MAX_PASSWORD_LEN) return { detail: 'PASSWORD_TOO_LONG', params: { max: MAX_PASSWORD_LEN }, message: '密碼太長' };
  return null;
}

// ---------- 帳號名稱 ----------

export const USERNAME_RE = /^[a-z0-9_.-]{3,32}$/;
export function normalizeUsername(u: unknown): string | null {
  if (typeof u !== 'string') return null;
  const v = u.trim().toLowerCase();
  return USERNAME_RE.test(v) ? v : null;
}

// ---------- token ----------

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

// ---------- TOTP（RFC 6238）/ base32（RFC 4648）----------

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error('INVALID_BASE32');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export const TOTP_PERIOD = 30;
export const generateTotpSecret = () => base32Encode(randomBytes(20));
export const currentStep = (now = Date.now()) => Math.floor(now / 1000 / TOTP_PERIOD);

export function hotp(key: Buffer, counter: number, digits = 6): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac('sha1', key).update(msg).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const bin = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return String(bin).padStart(digits, '0');
}

export const totpAt = (secretB32: string, step: number) => hotp(base32Decode(secretB32), step);

/**
 * 驗證 code：允許前後各 1 個時間窗，而且只接受比 lastStep 大的 step（防重放）。
 * 回傳符合的 step；不符合回 null。呼叫端必須用條件式 UPDATE 寫回 totp_last_step。
 */
export function verifyTotp(secretB32: string, code: unknown, lastStep: number, now = Date.now()): number | null {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  const key = base32Decode(secretB32);
  const step = currentStep(now);
  let match: number | null = null;
  for (const s of [step - 1, step, step + 1]) {
    const expected = Buffer.from(hotp(key, s));
    // 每個時間窗都比對（不提早結束），避免時間差洩漏
    if (timingSafeEqual(expected, Buffer.from(code)) && s > lastStep && match === null) match = s;
  }
  return match;
}

export function otpauthUri(issuer: string, username: string, secret: string): string {
  const iss = encodeURIComponent(issuer);
  return `otpauth://totp/${iss}:${encodeURIComponent(username)}?secret=${secret}&issuer=${iss}&algorithm=SHA1&digits=6&period=${TOTP_PERIOD}`;
}

// ---------- cookie（不使用 @fastify/cookie）----------

export const SESSION_COOKIE = 'yt2_admin_session';
export const DEVICE_COOKIE = 'yt2_admin_device';
export const SESSION_COOKIE_PATH = '/api/admin';
export const DEVICE_COOKIE_PATH = '/api/admin/auth';

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k && !(k in out)) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

export function serializeCookie(
  name: string,
  value: string,
  /** sameSite 預設 Strict（管理後台）；使用者登入的 cookie 要從 provider 導回，所以用 Lax */
  opts: { path: string; maxAgeSec?: number; secure: boolean; sameSite?: 'Strict' | 'Lax' },
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${opts.path}`, 'HttpOnly', `SameSite=${opts.sameSite ?? 'Strict'}`];
  if (opts.secure) parts.push('Secure');
  if (opts.maxAgeSec !== undefined) parts.push(`Max-Age=${opts.maxAgeSec}`);
  return parts.join('; ');
}

// ---------- 期限 ----------

export const SESSION_IDLE_MS = 2 * 3600_000;
export const SESSION_ABSOLUTE_MS = 12 * 3600_000;
export const SESSION_TOUCH_MS = 60_000;
export const DEVICE_TTL_MS = 90 * 86400_000;
export const CHALLENGE_TTL_MS = 5 * 60_000;
export const CHALLENGE_MAX_ATTEMPTS = 5;
export const LOCK_THRESHOLD = 5;
const LOCK_BASE_MS = 15 * 60_000;
const LOCK_MAX_MS = 24 * 3600_000;

/** 第 n 次連續失敗後要鎖多久（0 = 不鎖）：5 次 15 分鐘，之後每多 5 次加倍，上限 24 小時 */
export function lockDurationMs(failedAttempts: number): number {
  if (failedAttempts < LOCK_THRESHOLD || failedAttempts % LOCK_THRESHOLD !== 0) return 0;
  const n = failedAttempts / LOCK_THRESHOLD - 1;
  return Math.min(LOCK_MAX_MS, LOCK_BASE_MS * 2 ** Math.min(n, 20));
}

// ---------- 登入 challenge（記憶體）----------

export type Challenge = {
  userId: number;
  username: string;
  setup: boolean;
  /** 只有 setup 才有：尚未啟用的新 secret，驗證成功才寫進資料庫 */
  secret?: string;
  /** 建立時的 password_changed_at；之後改過密碼（例如 CLI reset-password）這個 challenge 就失效 */
  passwordChangedAt: number;
  expiresAt: number;
  attempts: number;
};

export class Challenges {
  private map = new Map<string, Challenge>();
  constructor(private maxSize = 1000) {
    setInterval(() => this.purge(), 60_000).unref();
  }

  create(c: Omit<Challenge, 'expiresAt' | 'attempts'>): string {
    this.purge();
    if (this.map.size >= this.maxSize) {
      // 被灌爆時丟掉最舊的（Map 依插入順序）
      const first = this.map.keys().next().value;
      if (first !== undefined) this.map.delete(first);
    }
    const id = randomToken(18);
    this.map.set(id, { ...c, expiresAt: Date.now() + CHALLENGE_TTL_MS, attempts: 0 });
    return id;
  }

  get(id: unknown): Challenge | null {
    if (typeof id !== 'string') return null;
    const c = this.map.get(id);
    if (!c) return null;
    if (c.expiresAt <= Date.now()) {
      this.map.delete(id);
      return null;
    }
    return c;
  }

  delete(id: string) {
    this.map.delete(id);
  }

  /** 該帳號的所有 challenge 失效（改密碼、重設 TOTP、停用時） */
  deleteForUser(userId: number) {
    for (const [k, v] of this.map) if (v.userId === userId) this.map.delete(k);
  }

  purge() {
    const now = Date.now();
    for (const [k, v] of this.map) if (v.expiresAt <= now) this.map.delete(k);
  }
}

// ---------- 資料庫 ----------

export type AdminUserRow = {
  id: number;
  username: string;
  password_hash: string;
  totp_secret: string | null;
  totp_enabled: boolean;
  totp_last_step: number;
  disabled: boolean;
  failed_attempts: number;
  locked_until: Date | null;
  password_changed_at: Date;
  last_login_at: Date | null;
  created_at: Date;
  created_by: string | null;
};

export type AdminUser = {
  id: number;
  username: string;
  totpEnabled: boolean;
  disabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  createdBy: string | null;
  lockedUntil: string | null;
};

export type TrustedDevice = {
  id: number;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
  ip: string | null;
  userAgent: string | null;
};

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/** bigint 欄位在 pg 會變字串，這裡統一轉成 number */
const userCols = (t = '') =>
  `${t}id::int AS id, ${t}username, ${t}password_hash, ${t}totp_secret, ${t}totp_enabled,
   ${t}totp_last_step::float8 AS totp_last_step, ${t}disabled, ${t}failed_attempts, ${t}locked_until,
   ${t}password_changed_at, ${t}last_login_at, ${t}created_at, ${t}created_by`;
const USER_COLS = userCols();

export function toAdminUser(u: AdminUserRow): AdminUser {
  return {
    id: u.id,
    username: u.username,
    totpEnabled: u.totp_enabled,
    disabled: u.disabled,
    lastLoginAt: iso(u.last_login_at),
    createdAt: u.created_at.toISOString(),
    createdBy: u.created_by,
    lockedUntil: u.locked_until && u.locked_until.getTime() > Date.now() ? u.locked_until.toISOString() : null,
  };
}

export const isLocked = (u: AdminUserRow) => Boolean(u.locked_until && u.locked_until.getTime() > Date.now());

export const AdminStore = {
  async userByName(q: Queryable, username: string): Promise<AdminUserRow | null> {
    const r = await q.query(`SELECT ${USER_COLS} FROM admin_users WHERE username = $1`, [username]);
    return r.rows[0] ?? null;
  },

  async userById(q: Queryable, id: number): Promise<AdminUserRow | null> {
    const r = await q.query(`SELECT ${USER_COLS} FROM admin_users WHERE id = $1`, [id]);
    return r.rows[0] ?? null;
  },

  async listUsers(q: Queryable): Promise<AdminUserRow[]> {
    return (await q.query(`SELECT ${USER_COLS} FROM admin_users ORDER BY id`)).rows;
  },

  async createUser(q: Queryable, username: string, passwordHash: string, createdBy: string): Promise<AdminUserRow | null> {
    const r = await q.query(
      `INSERT INTO admin_users (username, password_hash, created_by) VALUES ($1, $2, $3)
       ON CONFLICT (username) DO NOTHING RETURNING ${USER_COLS}`,
      [username, passwordHash, createdBy],
    );
    return r.rows[0] ?? null;
  },

  /** 記一次失敗（單一 UPDATE），達門檻時鎖定；回傳新的失敗次數 */
  async recordFailure(q: Queryable, userId: number): Promise<number> {
    const r = await q.query(
      `UPDATE admin_users SET failed_attempts = failed_attempts + 1 WHERE id = $1 RETURNING failed_attempts`,
      [userId],
    );
    const n = (r.rows[0]?.failed_attempts as number) ?? 0;
    const lockMs = lockDurationMs(n);
    if (lockMs > 0) {
      await q.query(`UPDATE admin_users SET locked_until = now() + $2 * interval '1 millisecond' WHERE id = $1`, [userId, lockMs]);
    }
    return n;
  },

  async recordLoginSuccess(q: Queryable, userId: number) {
    await q.query(
      `UPDATE admin_users SET failed_attempts = 0, locked_until = NULL, last_login_at = now() WHERE id = $1`,
      [userId],
    );
  },

  /** 條件式寫回 totp_last_step：同一個時間窗的 code 只能成功一次 */
  async consumeTotpStep(q: Queryable, userId: number, step: number): Promise<boolean> {
    const r = await q.query(
      `UPDATE admin_users SET totp_last_step = $2 WHERE id = $1 AND totp_enabled AND totp_last_step < $2`,
      [userId, step],
    );
    return r.rowCount === 1;
  },

  /** 首次設定：驗證成功才把 secret 寫入並啟用 */
  async enableTotp(q: Queryable, userId: number, secret: string, step: number): Promise<boolean> {
    const r = await q.query(
      `UPDATE admin_users SET totp_secret = $2, totp_enabled = true, totp_last_step = $3
        WHERE id = $1 AND NOT totp_enabled AND totp_last_step < $3`,
      [userId, secret, step],
    );
    return r.rowCount === 1;
  },

  async createSession(q: Queryable, userId: number, ip: string | null, userAgent: string | null): Promise<string> {
    const token = randomToken();
    await q.query(
      `INSERT INTO admin_sessions (token_hash, user_id, expires_at, ip, user_agent)
       VALUES ($1, $2, now() + $3 * interval '1 millisecond', $4, $5)`,
      [sha256(token), userId, SESSION_ABSOLUTE_MS, ip, userAgent],
    );
    return token;
  },

  /** 有效的 session（未過絕對期限、未閒置過久、帳號未停用）；每分鐘最多更新一次 last_seen_at */
  async sessionUser(q: Queryable, token: string): Promise<{ user: AdminUserRow; tokenHash: string } | null> {
    const hash = sha256(token);
    const r = await q.query(
      `SELECT s.last_seen_at, ${userCols('u.')}
         FROM admin_sessions s JOIN admin_users u ON u.id = s.user_id
        WHERE s.token_hash = $1 AND s.expires_at > now()
          AND s.last_seen_at > now() - $2 * interval '1 millisecond' AND NOT u.disabled`,
      [hash, SESSION_IDLE_MS],
    );
    const row = r.rows[0];
    if (!row) return null;
    if (Date.now() - (row.last_seen_at as Date).getTime() > SESSION_TOUCH_MS) {
      await q.query(`UPDATE admin_sessions SET last_seen_at = now() WHERE token_hash = $1`, [hash]);
    }
    const { last_seen_at: _ignored, ...user } = row;
    return { user: user as AdminUserRow, tokenHash: hash };
  },

  async deleteSession(q: Queryable, tokenHash: string) {
    await q.query(`DELETE FROM admin_sessions WHERE token_hash = $1`, [tokenHash]);
  },

  /** 撤銷該帳號的 session（exceptHash = 保留目前這個）與所有信任裝置 */
  async revokeAll(q: Queryable, userId: number, opts: { exceptSessionHash?: string; devices?: boolean } = {}) {
    await q.query(`DELETE FROM admin_sessions WHERE user_id = $1 AND token_hash IS DISTINCT FROM $2`, [
      userId,
      opts.exceptSessionHash ?? null,
    ]);
    if (opts.devices !== false) {
      await q.query(`UPDATE admin_trusted_devices SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [userId]);
    }
  },

  async createDevice(q: Queryable, userId: number, ip: string | null, userAgent: string | null): Promise<string> {
    const token = randomToken();
    await q.query(
      `INSERT INTO admin_trusted_devices (token_hash, user_id, expires_at, ip, user_agent)
       VALUES ($1, $2, now() + $3 * interval '1 millisecond', $4, $5)`,
      [sha256(token), userId, DEVICE_TTL_MS, ip, userAgent],
    );
    return token;
  },

  /** 信任裝置 cookie 是否對這個帳號有效；有效時更新 last_used_at（不延長期限） */
  async useDevice(q: Queryable, userId: number, token: string): Promise<number | null> {
    const r = await q.query(
      `UPDATE admin_trusted_devices d SET last_used_at = now()
         FROM admin_users u
        WHERE d.token_hash = $1 AND d.user_id = $2 AND u.id = d.user_id
          AND d.revoked_at IS NULL AND d.expires_at > now() AND d.created_at >= u.password_changed_at
        RETURNING d.id::int AS id`,
      [sha256(token), userId],
    );
    return r.rows[0]?.id ?? null;
  },

  async deviceIdByToken(q: Queryable, userId: number, token: string): Promise<number | null> {
    const r = await q.query(
      `SELECT id::int AS id FROM admin_trusted_devices
        WHERE token_hash = $1 AND user_id = $2 AND revoked_at IS NULL AND expires_at > now()`,
      [sha256(token), userId],
    );
    return r.rows[0]?.id ?? null;
  },

  async listDevices(q: Queryable, userId: number): Promise<TrustedDevice[]> {
    const r = await q.query(
      `SELECT id::int AS id, created_at, last_used_at, expires_at, ip, user_agent FROM admin_trusted_devices
        WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now() ORDER BY id DESC`,
      [userId],
    );
    return r.rows.map((d) => ({
      id: d.id,
      createdAt: d.created_at.toISOString(),
      lastUsedAt: iso(d.last_used_at),
      expiresAt: d.expires_at.toISOString(),
      ip: d.ip,
      userAgent: d.user_agent,
    }));
  },

  /** 撤銷自己的信任裝置；id = null 表示全部。回傳撤銷數量 */
  async revokeDevices(q: Queryable, userId: number, id: number | null): Promise<number> {
    const r = await q.query(
      `UPDATE admin_trusted_devices SET revoked_at = now()
        WHERE user_id = $1 AND revoked_at IS NULL AND ($2::bigint IS NULL OR id = $2)`,
      [userId, id],
    );
    return r.rowCount ?? 0;
  },

  /** 每小時清理：過期 / 閒置的 session，過期或撤銷超過 30 天的信任裝置 */
  async cleanup(q: Queryable) {
    const s = await q.query(
      `DELETE FROM admin_sessions WHERE expires_at < now() OR last_seen_at < now() - $1 * interval '1 millisecond'`,
      [SESSION_IDLE_MS],
    );
    const d = await q.query(
      `DELETE FROM admin_trusted_devices WHERE expires_at < now() - interval '30 days' OR revoked_at < now() - interval '30 days'`,
    );
    return { sessions: s.rowCount ?? 0, devices: d.rowCount ?? 0 };
  },
};

/** User-Agent 摘要（只存前 200 字） */
export const uaSummary = (ua: string | undefined) => (ua ? ua.slice(0, 200) : null);
