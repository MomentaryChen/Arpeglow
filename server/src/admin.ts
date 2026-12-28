import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from './db.js';
import { RateLimiter } from './limits.js';
import { Audit, failedActor, writeAudit } from './audit.js';
import { SettingError, type Settings } from './settings.js';
import { parseSearchTemplates, previewSearchTemplate, TEMPLATE_INSTRUMENTS, TemplateError, type TemplateInstrument } from './searchTemplates.js';
import { queryTerms } from './relevance.js';
import {
  AdminStore,
  CHALLENGE_MAX_ATTEMPTS,
  Challenges,
  DEVICE_COOKIE,
  DEVICE_COOKIE_PATH,
  DEVICE_TTL_MS,
  generatePassword,
  generateTotpSecret,
  getDummyHash,
  hashPassword,
  isLocked,
  normalizeUsername,
  otpauthUri,
  parseCookies,
  serializeCookie,
  SESSION_COOKIE,
  SESSION_COOKIE_PATH,
  toAdminUser,
  uaSummary,
  USERNAME_RE,
  validateNewPassword,
  verifyPassword,
  verifyTotp,
  type AdminUserRow,
  type Queryable,
} from './auth.js';

/**
 * 管理後台：驗證（只接受 session cookie；ADMIN_TOKEN 只當初始化金鑰）、CSRF 檢查、登入流程、管理者帳號、稽核紀錄、線上設定。
 * 規格見 docs/admin-design.md。
 */

export type AdminContext = { user: AdminUserRow; sessionHash: string };

declare module 'fastify' {
  interface FastifyRequest {
    admin: AdminContext | null;
  }
}

export type AdminOptions = {
  db: Db;
  audit: Audit;
  settings: Settings;
  /** 第一個管理者的初始化金鑰（env ADMIN_TOKEN）；空字串 = 初始化停用 */
  adminToken: string;
  trustProxy: boolean;
  cookieSecure: boolean;
  allowedOrigins: string[];
  secrets: { youtubeApiKey: boolean; adminToken: boolean; database: boolean };
};

/** 稽核紀錄的 actor：登入中的管理者帳號 */
export function actorOf(req: FastifyRequest): string {
  return req.admin!.user.username;
}

/** 稽核紀錄的 IP：只有已登入的管理者才記（管理 API 一律需要 session） */
export function auditIpOf(req: FastifyRequest): string | null {
  return req.admin ? req.ip : null;
}

const PUBLIC_POSTS = new Set(['/api/admin/auth/login', '/api/admin/auth/totp', '/api/admin/setup']);
const PUBLIC_GETS = new Set(['/api/admin/setup']);
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const parseId = (s: string) => (/^\d{1,15}$/.test(s) ? Number(s) : null);

export function registerAdmin(app: FastifyInstance, o: AdminOptions) {
  const { db, audit, settings } = o;
  const challenges = new Challenges();
  /** 每個 IP：登入 + TOTP（+ 改密碼）合計 15 分鐘 10 次。IP 只在記憶體 */
  const authLimiter = new RateLimiter(10, 15 * 60_000);
  const allowedOrigins = new Set(o.allowedOrigins.map((s) => s.trim().replace(/\/+$/, '').toLowerCase()).filter(Boolean));
  const tokenBuf = Buffer.from(o.adminToken);

  app.decorateRequest('admin', null);

  const cookie = (name: string, value: string, path: string, maxAgeSec?: number) =>
    serializeCookie(name, value, { path, maxAgeSec, secure: o.cookieSecure });
  const clearSession = () => cookie(SESSION_COOKIE, '', SESSION_COOKIE_PATH, 0);
  const clearDevice = () => cookie(DEVICE_COOKIE, '', DEVICE_COOKIE_PATH, 0);

  async function authenticate(req: FastifyRequest): Promise<AdminContext | null> {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (token) {
      const s = await db.exec((p) => AdminStore.sessionUser(p, token));
      if (s) return { user: s.user, sessionHash: s.tokenHash };
    }
    // Authorization header 一律忽略：ADMIN_TOKEN 只當第一個管理者的初始化金鑰
    return null;
  }

  function requestHost(req: FastifyRequest): string {
    const fwd = req.headers['x-forwarded-host'];
    if (o.trustProxy && fwd) return String(Array.isArray(fwd) ? fwd[0] : fwd).split(',')[0].trim().toLowerCase();
    return (req.headers.host ?? '').toLowerCase();
  }

  function originOk(req: FastifyRequest): boolean {
    const origin = req.headers.origin;
    if (!origin || origin === 'null') return false;
    let u: URL;
    try {
      u = new URL(origin);
    } catch {
      return false;
    }
    if (allowedOrigins.has(u.origin.toLowerCase())) return true;
    const host = requestHost(req);
    return Boolean(host) && u.host.toLowerCase() === host;
  }

  // ---------- 驗證 + CSRF（在解析 body 之前） ----------
  app.addHook('onRequest', async (req, reply) => {
    const raw = req.url.split('?')[0];
    // 驗證一律看「比對到的路由」：Fastify 比對前會先解開 %XX，原始網址 /api/%61dmin/... 也會進到管理 API，
    // 只看 req.url 會整個跳過驗證。沒有比對到路由（404）時才退回原始網址
    const url = req.routeOptions.url ?? raw;
    if ([raw, url].some((u) => u === '/admin' || u.startsWith('/admin/') || u.startsWith('/api/admin'))) {
      reply.header('X-Robots-Tag', 'noindex, nofollow');
    }
    if (!url.startsWith('/api/admin/')) return;
    reply.header('Cache-Control', 'no-store');
    const mutating = !SAFE_METHODS.has(req.method);
    const isPublic = (req.method === 'POST' && PUBLIC_POSTS.has(url)) || (req.method === 'GET' && PUBLIC_GETS.has(url));

    if (!isPublic) {
      const ctx = await authenticate(req);
      if (!ctx) return reply.code(401).send({ error: 'UNAUTHORIZED', message: '請先登入' });
      req.admin = ctx;
    }
    if (mutating) {
      if (!originOk(req)) return reply.code(403).send({ error: 'BAD_ORIGIN', message: '請求來源不被允許' });
      const hasBody = Number(req.headers['content-length'] ?? 0) > 0 || req.headers['transfer-encoding'] !== undefined;
      if (hasBody && !/^application\/json\s*(;|$)/i.test(req.headers['content-type'] ?? '')) {
        return reply.code(415).send({ error: 'UNSUPPORTED_MEDIA_TYPE', message: 'Content-Type 必須是 application/json' });
      }
    }
  });

  const session = (req: FastifyRequest) => req.admin!;

  // ---------- 登入 ----------

  const invalidCredentials = (reply: FastifyReply) =>
    reply.code(401).send({ error: 'INVALID_CREDENTIALS', message: '帳號或密碼錯誤，或帳號暫時無法登入' });
  const invalidCode = (reply: FastifyReply) =>
    reply.code(401).send({ error: 'INVALID_CODE', message: '驗證碼錯誤或已過期' });

  /** 失敗：計入失敗次數（可能鎖定）並寫稽核（不記 IP） */
  async function recordFailedLogin(user: AdminUserRow | null, attempted: string, reason: string) {
    await db.tx(async (c) => {
      if (user) await AdminStore.recordFailure(c, user.id);
      await writeAudit(c, { actor: failedActor(attempted), action: 'auth.login', ok: false, detail: { reason } });
    });
  }

  /** 登入完成：建立 session（＋信任裝置），一筆稽核 */
  async function completeLogin(
    req: FastifyRequest,
    reply: FastifyReply,
    user: AdminUserRow,
    opts: { action: string; detail: Record<string, unknown>; rememberDevice?: boolean; pre?: (c: Queryable) => Promise<boolean> },
  ): Promise<boolean> {
    const ua = uaSummary(req.headers['user-agent']);
    const result = await db.tx(async (c) => {
      if (opts.pre && !(await opts.pre(c))) return null;
      await AdminStore.recordLoginSuccess(c, user.id);
      const sessionToken = await AdminStore.createSession(c, user.id, req.ip, ua);
      const deviceToken = opts.rememberDevice ? await AdminStore.createDevice(c, user.id, req.ip, ua) : null;
      await writeAudit(c, { actor: user.username, action: opts.action, target: `user:${user.username}`, detail: opts.detail, ip: req.ip });
      return { sessionToken, deviceToken };
    });
    if (!result) return false;
    const cookies = [cookie(SESSION_COOKIE, result.sessionToken, SESSION_COOKIE_PATH)];
    if (result.deviceToken) cookies.push(cookie(DEVICE_COOKIE, result.deviceToken, DEVICE_COOKIE_PATH, DEVICE_TTL_MS / 1000));
    reply.header('Set-Cookie', cookies);
    const now = new Date().toISOString();
    reply.send({ step: 'done', user: { ...toAdminUser(user), totpEnabled: true, lastLoginAt: now, lockedUntil: null } });
    return true;
  }

  app.post<{ Body: { username?: unknown; password?: unknown } }>('/api/admin/auth/login', { bodyLimit: 4096 }, async (req, reply) => {
    authLimiter.hit(req.ip, 'RATE_LIMITED', '嘗試次數太多，請稍後再試');
    const { username, password } = req.body ?? {};
    const attempted = typeof username === 'string' ? username.trim() : '';
    const name = attempted.toLowerCase();
    const pw = typeof password === 'string' && password.length <= 1024 ? password : null;

    const user = USERNAME_RE.test(name) ? await db.exec((p) => AdminStore.userByName(p, name)) : null;
    // 帳號不存在也跑一次 scrypt，回應時間不透露帳號是否存在
    const pwOk = (await verifyPassword(pw ?? '', user?.password_hash ?? (await getDummyHash()))) && pw !== null;

    if (!user) {
      await recordFailedLogin(null, attempted, 'bad_password');
      return invalidCredentials(reply);
    }
    if (user.disabled || isLocked(user)) {
      // 停用 / 鎖定中不計入失敗次數，以免無限延長鎖定
      await db.exec((p) =>
        writeAudit(p, { actor: failedActor(attempted), action: 'auth.login', ok: false, detail: { reason: user.disabled ? 'disabled' : 'locked' } }),
      );
      return invalidCredentials(reply);
    }
    if (!pwOk) {
      await recordFailedLogin(user, attempted, 'bad_password');
      return invalidCredentials(reply);
    }

    const deviceToken = parseCookies(req.headers.cookie)[DEVICE_COOKIE];
    if (deviceToken && user.totp_enabled) {
      const done = await completeLogin(req, reply, user, {
        action: 'auth.login',
        detail: { reason: 'trusted_device' },
        pre: async (c) => (await AdminStore.useDevice(c, user.id, deviceToken)) !== null,
      });
      if (done) return reply;
    }

    if (!user.totp_enabled) {
      const secret = generateTotpSecret();
      const challengeId = challenges.create({ userId: user.id, username: user.username, setup: true, secret, passwordChangedAt: user.password_changed_at.getTime() });
      const issuer = String(settings.get('siteName') ?? 'Arpeglow');
      return { step: 'totp_setup', challengeId, secret, otpauthUri: otpauthUri(issuer, user.username, secret) };
    }
    const challengeId = challenges.create({ userId: user.id, username: user.username, setup: false, passwordChangedAt: user.password_changed_at.getTime() });
    return { step: 'totp', challengeId };
  });

  app.post<{ Body: { challengeId?: unknown; code?: unknown; rememberDevice?: unknown } }>(
    '/api/admin/auth/totp',
    { bodyLimit: 4096 },
    async (req, reply) => {
      authLimiter.hit(req.ip, 'RATE_LIMITED', '嘗試次數太多，請稍後再試');
      const { challengeId, code, rememberDevice } = req.body ?? {};
      const ch = challenges.get(challengeId);
      if (!ch) return invalidCode(reply);
      const id = challengeId as string;
      ch.attempts++;
      if (ch.attempts > CHALLENGE_MAX_ATTEMPTS) {
        challenges.delete(id);
        return invalidCode(reply);
      }
      const user = await db.exec((p) => AdminStore.userById(p, ch.userId));
      if (
        !user ||
        user.disabled ||
        isLocked(user) ||
        user.totp_enabled === ch.setup ||
        user.password_changed_at.getTime() !== ch.passwordChangedAt
      ) {
        challenges.delete(id);
        if (user && (user.disabled || isLocked(user))) {
          await audit.write({ actor: failedActor(user.username), action: 'auth.login', ok: false, detail: { reason: user.disabled ? 'disabled' : 'locked' } });
        }
        return invalidCode(reply);
      }

      const secret = ch.setup ? ch.secret! : user.totp_secret!;
      const step = verifyTotp(secret, typeof code === 'string' ? code.replace(/\s+/g, '') : code, user.totp_last_step);
      const remember = rememberDevice === true;
      const done =
        step !== null &&
        (await completeLogin(req, reply, user, {
          action: ch.setup ? 'auth.totp_setup' : 'auth.login',
          detail: ch.setup ? { login: true, rememberDevice: remember } : { reason: 'totp', rememberDevice: remember },
          rememberDevice: remember,
          // 條件式 UPDATE：同一個時間窗的 code 只能用一次（並發請求也只有一個成功）
          pre: (c) => (ch.setup ? AdminStore.enableTotp(c, user.id, secret, step) : AdminStore.consumeTotpStep(c, user.id, step)),
        }));
      if (done) {
        challenges.delete(id);
        return reply;
      }
      await recordFailedLogin(user, user.username, 'bad_totp');
      if (ch.attempts >= CHALLENGE_MAX_ATTEMPTS) challenges.delete(id);
      return invalidCode(reply);
    },
  );

  // ---------- 第一個管理者：網頁初始化（只在沒有任何管理者時可用，金鑰 = ADMIN_TOKEN） ----------

  const adminCount = (q: Queryable) => q.query(`SELECT count(*)::int AS n FROM admin_users`).then((r) => r.rows[0].n as number);

  app.get('/api/admin/setup', async () => {
    const n = await db.read(adminCount);
    return { needed: n === 0, enabled: tokenBuf.length > 0 && n !== null };
  });

  app.post<{ Body: { setupKey?: unknown; username?: unknown; password?: unknown } }>(
    '/api/admin/setup',
    { bodyLimit: 4096 },
    async (req, reply) => {
      authLimiter.hit(req.ip, 'RATE_LIMITED', '嘗試次數太多，請稍後再試');
      const fail = async (status: number, error: string, message: string, reason: string) => {
        await audit.write({ actor: '?setup', action: 'admin.setup', ok: false, detail: { reason } });
        return reply.code(status).send({ error, message });
      };
      if (!tokenBuf.length) {
        return reply.code(403).send({ error: 'SETUP_DISABLED', message: '伺服器未設定 ADMIN_TOKEN，無法初始化' });
      }
      if ((await db.exec(adminCount)) > 0) {
        return fail(409, 'SETUP_COMPLETED', '已經有管理者，請直接登入', 'completed');
      }
      const { setupKey, username, password } = req.body ?? {};
      const key = Buffer.from(typeof setupKey === 'string' ? setupKey : '');
      if (key.length !== tokenBuf.length || !timingSafeEqual(key, tokenBuf)) {
        return fail(401, 'INVALID_SETUP_KEY', '初始化金鑰不正確', 'bad_key');
      }
      const name = normalizeUsername(username);
      if (!name) return reply.code(400).send({ error: 'INVALID_USERNAME', message: '帳號需為 3–32 字的小寫英數字或 _ . -' });
      const weak = validateNewPassword(password);
      if (weak) return reply.code(400).send({ error: 'WEAK_PASSWORD', ...weak });
      const hash = await hashPassword(password as string);
      const user = await db.tx(async (c) => {
        // 兩個請求同時初始化時只有一個成功
        await c.query('SELECT pg_advisory_xact_lock(727002)');
        if ((await adminCount(c)) > 0) return null;
        const u = await AdminStore.createUser(c, name, hash, 'setup');
        if (u) await writeAudit(c, { actor: name, action: 'admin.setup', target: `user:${name}`, ip: req.ip });
        return u;
      });
      if (!user) return fail(409, 'SETUP_COMPLETED', '已經有管理者，請直接登入', 'completed');
      const secret = generateTotpSecret();
      const challengeId = challenges.create({
        userId: user.id,
        username: user.username,
        setup: true,
        secret,
        passwordChangedAt: user.password_changed_at.getTime(),
      });
      const issuer = String(settings.get('siteName') ?? 'Arpeglow');
      return { step: 'totp_setup', challengeId, secret, otpauthUri: otpauthUri(issuer, user.username, secret) };
    },
  );

  app.get('/api/admin/auth/me', async (req) => {
    return { user: toAdminUser(session(req).user) };
  });

  app.post('/api/admin/auth/logout', async (req, reply) => {
    const s = session(req);
    await db.tx(async (c) => {
      await AdminStore.deleteSession(c, s.sessionHash);
      await writeAudit(c, { actor: s.user.username, action: 'auth.logout', target: `user:${s.user.username}`, ip: req.ip });
    });
    reply.header('Set-Cookie', clearSession());
    return reply.code(204).send();
  });

  app.post<{ Body: { currentPassword?: unknown; newPassword?: unknown } }>(
    '/api/admin/auth/password',
    { bodyLimit: 8192 },
    async (req, reply) => {
      authLimiter.hit(req.ip, 'RATE_LIMITED', '嘗試次數太多，請稍後再試');
      const s = session(req);
      const { currentPassword, newPassword } = req.body ?? {};
      const cur = typeof currentPassword === 'string' && currentPassword.length <= 1024 ? currentPassword : '';
      if (!(await verifyPassword(cur, s.user.password_hash))) {
        return reply.code(400).send({ error: 'INVALID_CURRENT_PASSWORD', message: '目前的密碼不正確' });
      }
      const weak = validateNewPassword(newPassword);
      if (weak) return reply.code(400).send({ error: 'WEAK_PASSWORD', ...weak });
      const hash = await hashPassword(newPassword as string);
      await db.tx(async (c) => {
        await c.query(`UPDATE admin_users SET password_hash = $2, password_changed_at = now() WHERE id = $1`, [s.user.id, hash]);
        await AdminStore.revokeAll(c, s.user.id, { exceptSessionHash: s.sessionHash });
        await writeAudit(c, { actor: s.user.username, action: 'auth.password_change', target: `user:${s.user.username}`, ip: req.ip });
      });
      challenges.deleteForUser(s.user.id);
      reply.header('Set-Cookie', clearDevice());
      return reply.code(204).send();
    },
  );

  app.get('/api/admin/auth/devices', async (req) => {
    const a = session(req);
    const deviceToken = parseCookies(req.headers.cookie)[DEVICE_COOKIE];
    const [items, currentId] = await db.exec(async (p) =>
      Promise.all([AdminStore.listDevices(p, a.user.id), deviceToken ? AdminStore.deviceIdByToken(p, a.user.id, deviceToken) : null]),
    );
    return { items, currentId };
  });

  app.delete<{ Params: { id: string } }>('/api/admin/auth/devices/:id', async (req, reply) => {
    const s = session(req);
    const all = req.params.id === 'all';
    const id = all ? null : parseId(req.params.id);
    if (!all && id === null) return reply.code(400).send({ error: 'INVALID_ID' });
    const n = await db.tx(async (c) => {
      const count = await AdminStore.revokeDevices(c, s.user.id, id);
      if (count > 0 || all) {
        await writeAudit(c, { actor: s.user.username, action: 'auth.device_revoke', target: all ? 'device:all' : `device:${id}`, detail: { count }, ip: req.ip });
      }
      return count;
    });
    if (!all && n === 0) return reply.code(404).send({ error: 'NOT_FOUND' });
    return reply.code(204).send();
  });

  // ---------- 管理者帳號 ----------

  app.get('/api/admin/users', async () => ({
    items: (await db.exec((p) => AdminStore.listUsers(p))).map(toAdminUser),
  }));

  app.post<{ Body: { username?: unknown } }>('/api/admin/users', { bodyLimit: 1024 }, async (req, reply) => {
    const s = session(req);
    const username = normalizeUsername(req.body?.username);
    if (!username) {
      return reply.code(400).send({ error: 'INVALID_USERNAME', message: '帳號需為 3–32 字的小寫英數字或 _ . -' });
    }
    const initialPassword = generatePassword();
    const hash = await hashPassword(initialPassword);
    const user = await db.tx(async (c) => {
      const u = await AdminStore.createUser(c, username, hash, s.user.username);
      if (u) await writeAudit(c, { actor: s.user.username, action: 'admin.create', target: `user:${username}`, ip: req.ip });
      return u;
    });
    if (!user) return reply.code(409).send({ error: 'USERNAME_TAKEN', message: '這個帳號已經存在' });
    return reply.code(201).send({ user: toAdminUser(user), initialPassword });
  });

  /** 對單一帳號的管理動作：找不到回 404；fn 在 transaction 裡執行並寫一筆稽核 */
  function userAction(
    path: string,
    action: string,
    fn: (c: Queryable, target: AdminUserRow, req: FastifyRequest, reply: FastifyReply) => Promise<unknown>,
  ) {
    app.post<{ Params: { id: string } }>(`/api/admin/users/:id/${path}`, async (req, reply) => {
      const s = session(req);
      const id = parseId(req.params.id);
      if (id === null) return reply.code(400).send({ error: 'INVALID_ID' });
      const out = await db.tx(async (c) => {
        const target = await AdminStore.userById(c, id);
        if (!target) return { status: 404, body: { error: 'NOT_FOUND' } };
        const r = (await fn(c, target, req, reply)) as { status: number; body?: unknown } | undefined;
        if (r && r.status >= 400) return r;
        await writeAudit(c, { actor: s.user.username, action, target: `user:${target.username}`, ip: req.ip });
        challenges.deleteForUser(target.id);
        return r ?? { status: 204 };
      });
      return out.body === undefined ? reply.code(out.status).send() : reply.code(out.status).send(out.body);
    });
  }

  userAction('disable', 'admin.disable', async (c, target, req) => {
    if (target.id === session(req).user.id) {
      return { status: 400, body: { error: 'CANNOT_DISABLE_SELF', message: '不能停用自己的帳號' } };
    }
    // 鎖住所有帳號列，避免兩個人同時互相停用變成沒有人能登入
    await c.query(`SELECT id FROM admin_users FOR UPDATE`);
    const r = await c.query(`SELECT count(*)::int AS n FROM admin_users WHERE NOT disabled AND id <> $1`, [target.id]);
    if (r.rows[0].n === 0) return { status: 400, body: { error: 'LAST_ACTIVE_ADMIN', message: '不能停用最後一個啟用中的帳號' } };
    await c.query(`UPDATE admin_users SET disabled = true WHERE id = $1`, [target.id]);
    await AdminStore.revokeAll(c, target.id);
  });

  userAction('enable', 'admin.enable', async (c, target) => {
    await c.query(`UPDATE admin_users SET disabled = false WHERE id = $1`, [target.id]);
  });

  userAction('reset-totp', 'admin.reset_totp', async (c, target) => {
    // totp_last_step 保留：新的 secret 只會接受更大的 step，不影響使用
    await c.query(`UPDATE admin_users SET totp_secret = NULL, totp_enabled = false WHERE id = $1`, [target.id]);
    await AdminStore.revokeAll(c, target.id);
  });

  userAction('reset-password', 'admin.reset_password', async (c, target) => {
    const initialPassword = generatePassword();
    const hash = await hashPassword(initialPassword);
    await c.query(`UPDATE admin_users SET password_hash = $2, password_changed_at = now() WHERE id = $1`, [target.id, hash]);
    await AdminStore.revokeAll(c, target.id);
    return { status: 200, body: { initialPassword } };
  });

  userAction('unlock', 'admin.unlock', async (c, target) => {
    await c.query(`UPDATE admin_users SET failed_attempts = 0, locked_until = NULL WHERE id = $1`, [target.id]);
  });

  // ---------- 稽核紀錄 ----------

  app.get<{ Querystring: { limit?: string; before?: string; actor?: string; action?: string; target?: string } }>(
    '/api/admin/audit',
    async (req, reply) => {
      const q = req.query;
      const before = q.before ? parseId(q.before) : undefined;
      if (before === null) return reply.code(400).send({ error: 'INVALID_BEFORE' });
      const str = (v?: string) => (v && v.trim() ? v.trim().slice(0, 100) : undefined);
      return audit.list({
        limit: Number(q.limit) || 50,
        before,
        actor: str(q.actor),
        action: str(q.action),
        target: str(q.target),
      });
    },
  );

  // ---------- 線上設定 ----------

  app.get('/api/admin/settings', async () => ({ items: settings.list(), secrets: o.secrets }));

  const settingError = (reply: FastifyReply, err: unknown) => {
    if (err instanceof SettingError) {
      return reply.code(err.code === 'UNKNOWN_SETTING' ? 404 : 400).send({ error: err.code, ...err.extra, message: err.message });
    }
    throw err;
  };

  // 搜尋查詢範本（json）最多 6 KB（預設約 1 KB），所以這個路由放寬到 8 KB
  app.put<{ Params: { key: string }; Body: { value?: unknown } }>('/api/admin/settings/:key', { bodyLimit: 8192 }, async (req, reply) => {
    try {
      return await settings.set(req.params.key, req.body?.value, actorOf(req), auditIpOf(req));
    } catch (err) {
      return settingError(reply, err);
    }
  });

  app.delete<{ Params: { key: string } }>('/api/admin/settings/:key', async (req, reply) => {
    try {
      return await settings.reset(req.params.key, actorOf(req), auditIpOf(req));
    } catch (err) {
      return settingError(reply, err);
    }
  });

  // ---------- 搜尋查詢範本：試算（不打 YouTube、不花配額） ----------

  app.post<{ Body: { instrument?: unknown; input?: unknown; templates?: unknown } }>(
    '/api/admin/search-templates/preview',
    { bodyLimit: 8192 },
    async (req, reply) => {
      const b = req.body ?? {};
      const instrument = b.instrument;
      if (typeof instrument !== 'string' || !(TEMPLATE_INSTRUMENTS as readonly string[]).includes(instrument)) {
        return reply.code(400).send({ error: 'BAD_INSTRUMENT', message: '不支援的樂器' });
      }
      const input = typeof b.input === 'string' ? b.input.trim() : '';
      if (!input) return reply.code(400).send({ error: 'QUERY_REQUIRED', message: '請輸入歌名或關鍵字' });
      if (input.length > 100) return reply.code(400).send({ error: 'QUERY_TOO_LONG', message: '關鍵字太長（上限 100 字）' });
      try {
        // 沒帶 templates = 用目前生效的範本；帶了 = 試算還沒儲存的草稿
        const templates = parseSearchTemplates(b.templates === undefined ? settings.get('searchTemplates') : b.templates);
        return previewSearchTemplate(templates, instrument as TemplateInstrument, input, queryTerms);
      } catch (err) {
        if (err instanceof TemplateError) return reply.code(400).send({ error: 'INVALID_VALUE', ...err.extra, message: err.message });
        throw err;
      }
    },
  );

  // ---------- 每小時清理 ----------
  const cleanup = () => {
    // 啟動時資料庫還沒好的話，設定在這裡補讀
    if (!settings.loaded) void settings.load().then((ok) => ok && app.log.info('[settings] 已從資料庫讀回設定'));
    db.write(async (p) => {
      const r = await AdminStore.cleanup(p);
      const a = await audit.cleanup(p);
      if (r.sessions || r.devices || a) app.log.info({ ...r, audit: a }, '[admin] 清除過期 session / 信任裝置 / 稽核紀錄');
    });
  };
  setTimeout(cleanup, 60_000).unref();
  setInterval(cleanup, 3600_000).unref();
}
