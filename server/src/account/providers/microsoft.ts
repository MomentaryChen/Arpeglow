import { AuthError, verifyIdToken } from '../idToken.js';
import type { FetchLike } from './google.js';
import type { OidcProvider } from './types.js';

/**
 * Microsoft 身分識別平台（Entra ID，v2.0）OpenID Connect（docs/account-sync-design.md §5.2、§5.4）。
 *
 * - common endpoint：個人 Microsoft 帳號與任何組織的帳號都可以登入
 * - 授權：scope 只有 openid（拿不到 e-mail、名字），PKCE S256、state、nonce
 * - 換 code：伺服器直接 POST 到 token endpoint（TLS），帶 client secret 與 PKCE verifier
 * - ID token 直接從 token endpoint 拿到，不驗簽章（OIDC Core 3.1.3.7 (6)），每個 claim 用 verifyIdToken 檢查；
 *   issuer 是 https://login.microsoftonline.com/{tid}/v2.0，{tid} 必須等於 token 自己的 tid（idToken.ts）
 * - tid 存進 account_identities.tenant（只是參考資訊；身分仍然只看 (provider, sub)）
 * - access token 丟掉，不呼叫 Microsoft Graph
 * 任何失敗都丟 AuthError；provider 的錯誤細節只進日誌（routes.ts 轉成粗的代碼給前端）。
 */

/** 端點取自 https://login.microsoftonline.com/common/v2.0/.well-known/openid-configuration（2026-12-16 確認） */
export const MICROSOFT_AUTHORITY = 'https://login.microsoftonline.com/common';
export const MICROSOFT_AUTHORIZE_URL = `${MICROSOFT_AUTHORITY}/oauth2/v2.0/authorize`;
export const MICROSOFT_TOKEN_URL = `${MICROSOFT_AUTHORITY}/oauth2/v2.0/token`;
/** token endpoint 逾時 */
export const MICROSOFT_TOKEN_TIMEOUT_MS = 10_000;

export interface MicrosoftProviderOptions {
  clientId: string;
  clientSecret: string;
  /** 測試注入假的 fetch；預設用全域 fetch */
  fetch?: FetchLike;
  /** 測試注入現在時間（epoch ms） */
  now?: () => number;
}

export function microsoftProvider(o: MicrosoftProviderOptions): OidcProvider {
  const doFetch: FetchLike = o.fetch ?? ((url, init) => fetch(url, init));
  const now = o.now ?? Date.now;

  return {
    id: 'microsoft',
    authorizeUrl({ state, nonce, codeChallenge, redirectUri }) {
      const q = new URLSearchParams({
        client_id: o.clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        response_mode: 'query',
        scope: 'openid',
        state,
        nonce,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
      });
      return `${MICROSOFT_AUTHORIZE_URL}?${q}`;
    },

    async exchange({ code, verifier, redirectUri, nonce }) {
      const body = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: o.clientId,
        client_secret: o.clientSecret,
        redirect_uri: redirectUri,
        code_verifier: verifier,
        scope: 'openid',
      });
      let res: Awaited<ReturnType<FetchLike>>;
      let text: string;
      try {
        res = await doFetch(MICROSOFT_TOKEN_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
          body: body.toString(),
          redirect: 'error',
          signal: AbortSignal.timeout(MICROSOFT_TOKEN_TIMEOUT_MS),
        });
        text = await res.text();
      } catch (err) {
        throw new AuthError('PROVIDER_ERROR', `microsoft token endpoint 連線失敗：${(err as Error).message}`);
      }
      if (!res.ok) {
        // 例如 invalid_grant（code 已用過或過期）；只記錯誤代碼（與 AADSTS 編號），不記整個回應
        throw new AuthError('PROVIDER_ERROR', `microsoft token endpoint ${res.status} ${errorCodeOf(text)}`.trim());
      }
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        throw new AuthError('PROVIDER_ERROR', 'microsoft token endpoint 回應不是 JSON');
      }
      const idToken = json && typeof json === 'object' ? (json as { id_token?: unknown }).id_token : undefined;
      if (typeof idToken !== 'string') throw new AuthError('PROVIDER_ERROR', 'microsoft token endpoint 回應沒有 id_token');
      // claim 檢查失敗丟 AuthError('ID_TOKEN_*')，前端看到 TOKEN_INVALID
      const { subject, tenant } = verifyIdToken(idToken, { issuer: 'microsoft', clientId: o.clientId, nonce, now: now() });
      return tenant ? { subject, tenant } : { subject };
    },
  };
}

/** OAuth 錯誤回應的 error 欄位（例如 invalid_grant）與第一個 AADSTS 編號；拿不到回空字串。不記 error_description 全文 */
function errorCodeOf(text: string): string {
  try {
    const j = JSON.parse(text) as { error?: unknown; error_codes?: unknown };
    const e = typeof j.error === 'string' ? j.error.replace(/[^a-z_]/gi, '').slice(0, 40) : '';
    const n = Array.isArray(j.error_codes) && Number.isInteger(j.error_codes[0]) ? ` AADSTS${j.error_codes[0]}` : '';
    return `${e}${n}`.trim();
  } catch {
    return '';
  }
}
