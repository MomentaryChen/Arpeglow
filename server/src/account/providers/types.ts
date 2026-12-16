import type { ProviderId } from '../config.js';

/**
 * OpenID Connect provider（docs/account-sync-design.md §5.8）。
 * google（G1）與 microsoft（G7）打真的 endpoint，fetch 可注入方便測試；stub 只在開發與測試用。
 */
export interface OidcProvider {
  id: ProviderId;
  authorizeUrl(p: AuthorizeParams): string;
  /** 換 code 並檢查 claim（§5.4，用 idToken.ts 的 verifyIdToken）。任何失敗都丟 AuthError */
  exchange(p: { code: string; verifier: string; redirectUri: string; nonce: string }): Promise<{ subject: string; tenant?: string }>;
}

export interface AuthorizeParams {
  state: string;
  nonce: string;
  codeChallenge: string;
  redirectUri: string;
  /**
   * 只有 stub 使用：start 的 ?subject= 原樣傳過來，決定假登入的使用者。真的 provider 忽略它。
   */
  stubSubject?: string;
}
