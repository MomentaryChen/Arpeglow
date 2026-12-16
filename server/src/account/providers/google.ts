import { AuthError, verifyIdToken } from '../idToken.js';
import type { OidcProvider } from './types.js';

/**
 * Google OpenID Connect（docs/account-sync-design.md §5.2、§5.4）。
 *
 * - 授權：scope 只有 openid（拿不到 e-mail、名字、頭像），PKCE S256、state、nonce
 * - 換 code：伺服器直接 POST 到 token endpoint（TLS），帶 client secret 與 PKCE verifier
 * - ID token 直接從 token endpoint 拿到，不驗簽章（OIDC Core 3.1.3.7 (6)），每個 claim 用 verifyIdToken 檢查
 * - access token 丟掉，不呼叫任何 Google API
 * 任何失敗都丟 AuthError；provider 的錯誤細節只進日誌（routes.ts 轉成粗的代碼給前端）。
 */

export const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
/** token endpoint 逾時 */
export const GOOGLE_TOKEN_TIMEOUT_MS = 10_000;

export type FetchLike = (url: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'text'>>;

export interface GoogleProviderOptions {
  clientId: string;
  clientSecret: string;
  /** 測試注入假的 fetch；預設用全域 fetch */
  fetch?: FetchLike;
  /** 測試注入現在時間（epoch ms） */
  now?: () => number;
}

export function googleProvider(o: GoogleProviderOptions): OidcProvider {
  const doFetch: FetchLike = o.fetch ?? ((url, init) => fetch(url, init));
  const now = o.now ?? Date.now;

  return {
    id: 'google',
    authorizeUrl({ state, nonce, codeChallenge, redirectUri }) {
      const q = new URLSearchParams({
        client_id: o.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid',
        state,
        nonce,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
      });
      return `${GOOGLE_AUTHORIZE_URL}?${q}`;
    },

    async exchange({ code, verifier, redirectUri, nonce }) {
      const body = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: o.clientId,
        client_secret: o.clientSecret,
        redirect_uri: redirectUri,
        code_verifier: verifier,
      });
      let res: Awaited<ReturnType<FetchLike>>;
      let text: string;
      try {
        res = await doFetch(GOOGLE_TOKEN_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
          body: body.toString(),
          redirect: 'error',
          signal: AbortSignal.timeout(GOOGLE_TOKEN_TIMEOUT_MS),
        });
        text = await res.text();
      } catch (err) {
        throw new AuthError('PROVIDER_ERROR', `google token endpoint 連線失敗：${(err as Error).message}`);
      }
      if (!res.ok) {
        // 例如 invalid_grant（code 已用過或過期）；只記錯誤代碼，不記整個回應
        throw new AuthError('PROVIDER_ERROR', `google token endpoint ${res.status} ${errorCodeOf(text)}`.trim());
      }
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        throw new AuthError('PROVIDER_ERROR', 'google token endpoint 回應不是 JSON');
      }
      const idToken = json && typeof json === 'object' ? (json as { id_token?: unknown }).id_token : undefined;
      if (typeof idToken !== 'string') throw new AuthError('PROVIDER_ERROR', 'google token endpoint 回應沒有 id_token');
      // claim 檢查失敗丟 AuthError('ID_TOKEN_*')，前端看到 TOKEN_INVALID
      const { subject } = verifyIdToken(idToken, { issuer: 'google', clientId: o.clientId, nonce, now: now() });
      return { subject };
    },
  };
}

/** OAuth 錯誤回應的 error 欄位（例如 invalid_grant）；拿不到回空字串 */
function errorCodeOf(text: string): string {
  try {
    const e = (JSON.parse(text) as { error?: unknown }).error;
    return typeof e === 'string' ? e.replace(/[^a-z_]/gi, '').slice(0, 40) : '';
  } catch {
    return '';
  }
}
