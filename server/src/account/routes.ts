import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { parseCookies } from '../auth.js';
import { AppError } from '../errors.js';
import type { RouteDeps } from '../routes/deps.js';
import { AuthError } from './idToken.js';
import { accountCookies, accountCsrfHook, ACCOUNT_SESSION_COOKIE, LOGIN_COOKIE, sanitizeReturnTo } from './http.js';
import { STUB_SUBJECT_RE } from './providers/stub.js';
import { AccountStore } from './store.js';
import { SyncStore } from '../sync/store.js';
import { TakedownStore } from './takedown.js';

export type AccountRouteDeps = Pick<RouteDeps, 'db' | 'account' | 'limits'>;

/**
 * 選用登入的路由（docs/account-sync-design.md §5.1–§5.2）：
 *   GET  /api/auth/:provider/start      建立登入流程，導到 provider
 *   GET  /api/auth/:provider/callback   換 code、建立 session，導回 returnTo#signin=ok|error
 *   GET  /api/auth/stub/authorize       只有 AUTH_STUB=1（非正式環境）才有：假的 provider 登入頁
 *   GET  /api/account/me                目前登入的帳號
 *   POST /api/account/logout            登出（刪掉這個 session）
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
  // G7（連結第二個 provider）會用到
  'IDENTITY_IN_USE',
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
      // 連結第二個 provider（?link=1）是 G7 的範圍
      if (req.query.link !== undefined) throw new AppError(400, 'LINK_NOT_SUPPORTED', '目前不支援連結其他登入方式');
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
          returnTo: sanitizeReturnTo(req.query.returnTo),
        }),
      );
      const url = provider.authorizeUrl({
        state,
        nonce,
        codeChallenge,
        redirectUri: redirectUri(provider.id),
        stubSubject: provider.id === 'stub' ? str(req.query.subject, 64) : undefined,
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
      const fail = (code: SigninErrorCode, detail?: string) => {
        req.log.warn({ provider: provider.id, code, detail }, '[account] 登入失敗');
        return reply.header('Set-Cookie', cookies.clearLogin()).redirect(`${origin}${returnTo}#signin=error&code=${code}`, 302);
      };
      try {
        const flowId = parseCookies(req.headers.cookie)[LOGIN_COOKIE];
        // 一次性：先刪掉再檢查，同一個流程不能用第二次
        const flow = flowId && UUID_RE.test(flowId) ? await db.exec((p) => AccountStore.takeFlow(p, flowId)) : null;
        if (!flow) return fail('FLOW_EXPIRED', 'no flow');
        returnTo = sanitizeReturnTo(flow.returnTo ?? '/');
        if (flow.expired) return fail('FLOW_EXPIRED', 'expired');
        if (flow.provider !== provider.id) return fail('STATE_MISMATCH', 'provider');
        const state = str(req.query.state);
        if (!state || !safeEqual(state, flow.state)) return fail('STATE_MISMATCH');
        if (req.query.error !== undefined) return fail(req.query.error === 'access_denied' ? 'ACCESS_DENIED' : 'PROVIDER_ERROR');
        const code = str(req.query.code);
        if (!code) return fail('PROVIDER_ERROR', 'no code');

        let identity: { subject: string; tenant?: string };
        try {
          identity = await provider.exchange({ code, verifier: flow.pkceVerifier, redirectUri: redirectUri(provider.id), nonce: flow.nonce });
        } catch (err) {
          if (err instanceof AuthError) return fail(publicSigninCode(err.code), err.code);
          throw err;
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

  // ---------- 假的 provider（只在 AUTH_STUB=1、非正式環境） ----------
  if (account.provider('stub')) {
    app.get<{ Querystring: Record<string, unknown> }>('/api/auth/stub/authorize', async (req, reply) => {
      const state = str(req.query.state, 256) ?? '';
      const subject = str(req.query.subject, 64) ?? '';
      if (!STUB_SUBJECT_RE.test(subject)) throw new AppError(400, 'INVALID_SUBJECT');
      const q = new URLSearchParams({ code: `stub:${subject}`, state });
      return reply.redirect(`${redirectUri('stub')}?${q}`, 302);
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

  /** 登出：刪掉這個 session。已經沒登入也回 204（前端重試或多個分頁同時登出都不會出錯） */
  app.post('/api/account/logout', async (req: FastifyRequest, reply: FastifyReply) => {
    const token = parseCookies(req.headers.cookie)[ACCOUNT_SESSION_COOKIE];
    if (token && account.providers.length > 0) await db.exec((p) => AccountStore.deleteSession(p, token));
    return reply.header('Set-Cookie', cookies.clearSession()).code(204).send();
  });
}
