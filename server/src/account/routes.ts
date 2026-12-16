import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { parseCookies } from '../auth.js';
import { AppError } from '../errors.js';
import type { RouteDeps } from '../routes/deps.js';
import { AuthError } from './idToken.js';
import { accountCookies, accountCsrfHook, ACCOUNT_SESSION_COOKIE, LOGIN_COOKIE, sanitizeReturnTo } from './http.js';
import { isProviderId } from './config.js';
import { isStubProvider, STUB_PROVIDER_IDS, STUB_SUBJECT_RE } from './providers/stub.js';
import { AccountStore } from './store.js';
import { SyncStore } from '../sync/store.js';
import { TakedownStore } from './takedown.js';

export type AccountRouteDeps = Pick<RouteDeps, 'db' | 'account' | 'limits'>;

/**
 * 選用登入的路由（docs/account-sync-design.md §5.1–§5.2）：
 *   GET    /api/auth/:provider/start          建立登入流程，導到 provider；?link=1 是連結到目前的帳號（§5.5）
 *   GET    /api/auth/:provider/callback       換 code、建立 session（連結時不建立），導回 returnTo#signin=ok|error
 *   GET    /api/auth/stub(2)/authorize        只有 AUTH_STUB=1（非正式環境）才有：假的 provider 登入頁
 *   GET    /api/account/me                    目前登入的帳號
 *   POST   /api/account/logout                登出（刪掉這個 session）
 *   DELETE /api/account/identities/:provider  取消連結（唯一的登入方式不能取消：409 LAST_IDENTITY）
 * 另外在這裡註冊 /api/account、/api/sync 的 CSRF 檢查（onRequest hook）。
 */

/** 導回前端時 #signin=error&code= 可能出現的代碼（不透露 provider 的錯誤細節） */
export const SIGNIN_ERROR_CODES = [
  'FLOW_EXPIRED',
  'STATE_MISMATCH',
  'ACCESS_DENIED',
  'PROVIDER_ERROR',
  'TOKEN_INVALID',
  'SERVER_ERROR',
  // 連結第二個 provider（?link=1，§5.5）才會出現
  'IDENTITY_IN_USE', // 這個身分已經屬於另一個帳號（不合併）
  'ALREADY_LINKED', // 這個帳號已經連結了同一個 provider 的另一個身分
  'SESSION_EXPIRED', // 開始或導回時已經沒有登入
  // 帳號因重複侵權被停用（§10.1）：同一個登入身分不能再登入
  'ACCOUNT_CLOSED',
] as const;
export type SigninErrorCode = (typeof SIGNIN_ERROR_CODES)[number];

/** AuthError 的代碼 → 前端看到的代碼：ID token 檢查失敗一律 TOKEN_INVALID，其他未列出的當 PROVIDER_ERROR */
export function publicSigninCode(code: string): SigninErrorCode {
  if (code.startsWith('ID_TOKEN_')) return 'TOKEN_INVALID';
  return (SIGNIN_ERROR_CODES as readonly string[]).includes(code) ? (code as SigninErrorCode) : 'PROVIDER_ERROR';
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v: unknown, max = 2048) => (typeof v === 'string' && v.length <= max ? v : undefined);
const random = () => randomBytes(32).toString('base64url');
const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function registerAccountRoutes(app: FastifyInstance, deps: AccountRouteDeps) {
  const { db, account, limits } = deps;
  const origin = account.config.publicOrigin ?? '';
  const cookies = accountCookies(account.cookieSecure);
  const redirectUri = (provider: string) => `${origin}/api/auth/${provider}/callback`;

  app.addHook('onRequest', accountCsrfHook(account.config.allowedOrigins));
  app.addHook('onRequest', async (req, reply) => {
    if (req.url.startsWith('/api/auth/') || req.url.startsWith('/api/account')) reply.header('Cache-Control', 'no-store');
  });

  const providerOf = (req: FastifyRequest<{ Params: { provider: string } }>) => {
    const p = account.provider(req.params.provider);
    if (!p) throw new AppError(404, 'NOT_FOUND', '找不到這個登入方式');
    return p;
  };

  // ---------- 開始登入 ----------
  app.get<{ Params: { provider: string }; Querystring: Record<string, unknown> }>(
    '/api/auth/:provider/start',
    {
      preValidation: async (req) => {
        limits.authStart.hit(req.ip, 'RATE_LIMITED', '登入嘗試太頻繁，請稍後再試');
      },
    },
    async (req, reply) => {
      const provider = providerOf(req);
      const returnTo = sanitizeReturnTo(req.query.returnTo);
      // 連結第二個 provider（§5.5）：要有登入中的 session，流程記下這個帳號；callback 不會換 session
      let linkAccountId: string | null = null;
      if (req.query.link !== undefined) {
        if (req.query.link !== '1') throw new AppError(400, 'INVALID_REQUEST', 'link 只能是 1');
        const current = await account.optionalAccount(req);
        // 這是瀏覽器整頁導過來的：沒登入時導回去顯示錯誤，而不是一頁 JSON
        if (!current) return reply.redirect(`${origin}${returnTo}#signin=error&code=SESSION_EXPIRED&link=${provider.id}`, 302);
        linkAccountId = current.accountId;
      }
      const state = random();
      const nonce = random();
      const verifier = random();
      const codeChallenge = createHash('sha256').update(verifier).digest('base64url');
      const flowId = await db.exec((p) =>
        AccountStore.createFlow(p, {
          provider: provider.id,
          state,
          nonce,
          pkceVerifier: verifier,
          returnTo,
          linkAccountId,
        }),
      );
      const url = provider.authorizeUrl({
        state,
        nonce,
        codeChallenge,
        redirectUri: redirectUri(provider.id),
        stubSubject: isStubProvider(provider.id) ? str(req.query.subject, 64) : undefined,
      });
      return reply.header('Set-Cookie', cookies.login(flowId)).redirect(url, 302);
    },
  );

  // ---------- provider 導回 ----------
  app.get<{ Params: { provider: string }; Querystring: Record<string, unknown> }>(
    '/api/auth/:provider/callback',
    {
      preValidation: async (req) => {
        limits.authCallback.hit(req.ip, 'RATE_LIMITED', '登入嘗試太頻繁，請稍後再試');
      },
    },
    async (req, reply) => {
      const provider = providerOf(req);
      let returnTo = '/';
      /** 連結流程：導回時加上 &link=<provider>，前端顯示「連結」而不是「登入」的訊息 */
      let linkSuffix = '';
      const fail = (code: SigninErrorCode, detail?: string) => {
        req.log.warn({ provider: provider.id, code, detail, link: linkSuffix !== '' }, '[account] 登入失敗');
        return reply.header('Set-Cookie', cookies.clearLogin()).redirect(`${origin}${returnTo}#signin=error&code=${code}${linkSuffix}`, 302);
      };
      try {
        const flowId = parseCookies(req.headers.cookie)[LOGIN_COOKIE];
        // 一次性：先刪掉再檢查，同一個流程不能用第二次
        const flow = flowId && UUID_RE.test(flowId) ? await db.exec((p) => AccountStore.takeFlow(p, flowId)) : null;
        if (!flow) return fail('FLOW_EXPIRED', 'no flow');
        returnTo = sanitizeReturnTo(flow.returnTo ?? '/');
        if (flow.linkAccountId) linkSuffix = `&link=${provider.id}`;
        if (flow.expired) return fail('FLOW_EXPIRED', 'expired');
        if (flow.provider !== provider.id) return fail('STATE_MISMATCH', 'provider');
        const state = str(req.query.state);
        if (!state || !safeEqual(state, flow.state)) return fail('STATE_MISMATCH');
        if (req.query.error !== undefined) return fail(req.query.error === 'access_denied' ? 'ACCESS_DENIED' : 'PROVIDER_ERROR');
        const code = str(req.query.code);
        if (!code) return fail('PROVIDER_ERROR', 'no code');
        // 連結：這個瀏覽器現在的 session 必須還是開始連結的那個帳號（中途登出、過期或換人都拒絕），先檢查再去換 code
        if (flow.linkAccountId) {
          const current = await account.optionalAccount(req);
          if (!current) return fail('SESSION_EXPIRED', 'link without session');
          if (current.accountId !== flow.linkAccountId) return fail('STATE_MISMATCH', 'link account');
        }

        let identity: { subject: string; tenant?: string };
        try {
          identity = await provider.exchange({ code, verifier: flow.pkceVerifier, redirectUri: redirectUri(provider.id), nonce: flow.nonce });
        } catch (err) {
          if (err instanceof AuthError) return fail(publicSigninCode(err.code), err.code);
          throw err;
        }
        if (flow.linkAccountId) {
          const linkAccountId = flow.linkAccountId;
          const r = await db.tx((c) => AccountStore.linkIdentity(c, linkAccountId, provider.id, identity.subject, identity.tenant ?? null));
          if (r === 'in_use') return fail('IDENTITY_IN_USE');
          if (r === 'provider_taken') return fail('ALREADY_LINKED');
          if (r === 'no_account') return fail('SESSION_EXPIRED', 'account gone');
          req.log.info({ provider: provider.id, result: r }, '[account] 已連結登入方式');
          // 不換 session、不發新的 session cookie
          return reply.header('Set-Cookie', cookies.clearLogin()).redirect(`${origin}${returnTo}#signin=ok${linkSuffix}`, 302);
        }
        const token = await db.tx(async (c) => {
          const { accountId } = await AccountStore.findOrCreateAccount(c, provider.id, identity.subject, identity.tenant ?? null);
          if (await AccountStore.isClosed(c, accountId)) return null;
          return AccountStore.createSession(c, accountId, 'web');
        });
        if (!token) return fail('ACCOUNT_CLOSED');
        return reply.header('Set-Cookie', [cookies.session(token), cookies.clearLogin()]).redirect(`${origin}${returnTo}#signin=ok`, 302);
      } catch (err) {
        req.log.error({ err: (err as Error).message }, '[account] 登入時發生錯誤');
        return fail('SERVER_ERROR');
      }
    },
  );

  // ---------- 假的 provider（只在 AUTH_STUB=1、非正式環境；stub2 用來測試連結） ----------
  for (const id of STUB_PROVIDER_IDS) {
    if (!account.provider(id)) continue;
    app.get<{ Querystring: Record<string, unknown> }>(`/api/auth/${id}/authorize`, async (req, reply) => {
      const state = str(req.query.state, 256) ?? '';
      const subject = str(req.query.subject, 64) ?? '';
      if (!STUB_SUBJECT_RE.test(subject)) throw new AppError(400, 'INVALID_SUBJECT');
      const q = new URLSearchParams({ code: `stub:${subject}`, state });
      return reply.redirect(`${redirectUri(id)}?${q}`, 302);
    });
  }

  // ---------- 帳號 ----------
  app.get('/api/account/me', async (req) => {
    const { accountId } = await account.requireAccount(req);
    const info = await db.exec((p) => AccountStore.accountInfo(p, accountId));
    if (!info) throw new AppError(401, 'UNAUTHORIZED', '請先登入');
    const bytes = await db.exec((p) => SyncStore.usageBytes(p, accountId));
    // 未讀的站內通知（下架等，§10.1）：帳號選單顯示提示用
    const unread = await db.exec((p) => TakedownStore.unreadCount(p, accountId));
    return { account: info, usage: { bytes, quota: account.config.accountQuotaBytes }, notices: { unread } };
  });

  /**
   * 取消連結一個登入方式（§5.5）。唯一的登入方式不能取消（409 LAST_IDENTITY）；session 都保留。
   * 已經停用的 provider 也可以取消（例如設定拿掉了 Microsoft，帳號上還留著它）。CSRF 由 accountCsrfHook 檢查。
   */
  app.delete<{ Params: { provider: string } }>('/api/account/identities/:provider', async (req, reply) => {
    const { accountId } = await account.requireAccount(req);
    const provider = req.params.provider;
    if (!isProviderId(provider)) throw new AppError(404, 'NOT_FOUND', '這個帳號沒有連結這個登入方式');
    const r = await db.tx((c) => AccountStore.unlinkIdentity(c, accountId, provider));
    if (r === 'not_found') throw new AppError(404, 'NOT_FOUND', '這個帳號沒有連結這個登入方式');
    if (r === 'last') throw new AppError(409, 'LAST_IDENTITY', '這是唯一的登入方式，不能取消連結');
    req.log.info({ provider }, '[account] 已取消連結登入方式');
    return reply.code(204).send();
  });

  /** 登出：刪掉這個 session。已經沒登入也回 204（前端重試或多個分頁同時登出都不會出錯） */
  app.post('/api/account/logout', async (req: FastifyRequest, reply: FastifyReply) => {
    const token = parseCookies(req.headers.cookie)[ACCOUNT_SESSION_COOKIE];
    if (token && account.providers.length > 0) await db.exec((p) => AccountStore.deleteSession(p, token));
    return reply.header('Set-Cookie', cookies.clearSession()).code(204).send();
  });
}
