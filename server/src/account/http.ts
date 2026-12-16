import type { FastifyReply, FastifyRequest } from 'fastify';
import { serializeCookie } from '../auth.js';

/**
 * 使用者登入的 cookie、CSRF 與 returnTo（docs/account-sync-design.md §5.2、§5.6）。
 * cookie 解析與 COOKIE_SECURE 與管理後台共用（auth.ts），不使用 @fastify/cookie。
 */

export const ACCOUNT_SESSION_COOKIE = 'arpeglow_session';
export const ACCOUNT_SESSION_COOKIE_PATH = '/api';
/** 1 年；真正的期限由伺服器判斷（閒置 90 天 / 絕對 1 年） */
export const ACCOUNT_SESSION_COOKIE_MAX_AGE = 365 * 86400;
export const LOGIN_COOKIE = 'arpeglow_login';
export const LOGIN_COOKIE_PATH = '/api/auth';
export const LOGIN_COOKIE_MAX_AGE = 600;

/** 兩個 cookie 都是 SameSite=Lax：callback 是從 provider 導回來的跨站 GET，Strict 不會帶 cookie */
export function accountCookies(secure: boolean) {
  const c = (name: string, value: string, path: string, maxAgeSec: number) =>
    serializeCookie(name, value, { path, maxAgeSec, secure, sameSite: 'Lax' });
  return {
    session: (token: string) => c(ACCOUNT_SESSION_COOKIE, token, ACCOUNT_SESSION_COOKIE_PATH, ACCOUNT_SESSION_COOKIE_MAX_AGE),
    clearSession: () => c(ACCOUNT_SESSION_COOKIE, '', ACCOUNT_SESSION_COOKIE_PATH, 0),
    login: (flowId: string) => c(LOGIN_COOKIE, flowId, LOGIN_COOKIE_PATH, LOGIN_COOKIE_MAX_AGE),
    clearLogin: () => c(LOGIN_COOKIE, '', LOGIN_COOKIE_PATH, 0),
  };
}

/**
 * 登入後要回到的頁面：只接受同站的路徑（/ 開頭，不是 // 或 /\），其他一律變成 /。
 * 去掉 #… （callback 會自己接上 #signin=…）；控制字元、反斜線、太長都不接受。
 */
export function sanitizeReturnTo(v: unknown): string {
  if (typeof v !== 'string' || v.length === 0 || v.length > 1024) return '/';
  const path = v.split('#')[0];
  if (!path.startsWith('/') || path.startsWith('//')) return '/';
  // 反斜線（瀏覽器會把 /\evil 當成 //evil）與控制字元
  if (/[\\\u0000-\u001f\u007f]/.test(path)) return '/';
  return path;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Origin 要完全等於 PUBLIC_ORIGIN 或 ACCOUNT_ALLOWED_ORIGINS 之一（絕不拿 Host header 比對） */
export function originAllowed(origin: unknown, allowed: ReadonlySet<string>): boolean {
  if (typeof origin !== 'string' || !origin || origin === 'null') return false;
  let u: URL;
  try {
    u = new URL(origin);
  } catch {
    return false;
  }
  return allowed.has(u.origin.toLowerCase());
}

/** 這個路徑的修改類請求要不要做 CSRF 檢查（/api/account/*、/api/sync/*） */
export function csrfProtectedPath(url: string): boolean {
  const p = url.split('?')[0];
  return p === '/api/account' || p.startsWith('/api/account/') || p === '/api/sync' || p.startsWith('/api/sync/');
}

/**
 * CSRF：/api/account、/api/sync 底下的 POST / PUT / PATCH / DELETE
 *   - Origin 必須是允許的來源（不論有沒有帶 cookie，一律檢查）
 *   - 有 body 時 Content-Type 必須是 application/json；/api/sync/blobs/ 另外接受 application/octet-stream
 * 以 onRequest hook 註冊（在解析 body 之前）。G2 的 /api/sync 路由自動套用，不用自己檢查。
 */
export function accountCsrfHook(allowed: ReadonlySet<string>) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    // 用比對到的路由樣板判斷，不用原始網址：/api/%61ccount/... 解碼後一樣會進 /api/account 的路由
    const path = req.routeOptions?.url ?? req.url;
    if (SAFE_METHODS.has(req.method) || !csrfProtectedPath(path)) return;
    reply.header('Cache-Control', 'no-store');
    if (!originAllowed(req.headers.origin, allowed)) {
      return reply.code(403).send({ error: 'BAD_ORIGIN', message: '請求來源不被允許' });
    }
    const hasBody = Number(req.headers['content-length'] ?? 0) > 0 || req.headers['transfer-encoding'] !== undefined;
    if (!hasBody) return;
    const ct = req.headers['content-type'] ?? '';
    const json = /^application\/json\s*(;|$)/i.test(ct);
    const octet = path.startsWith('/api/sync/blobs/') && /^application\/octet-stream\s*(;|$)/i.test(ct);
    if (!json && !octet) {
      return reply.code(415).send({ error: 'UNSUPPORTED_MEDIA_TYPE', message: 'Content-Type 必須是 application/json' });
    }
  };
}
