/**
 * 選用登入（docs/account-sync-design.md §5）。其他組從這裡 import：
 *   - optionalAccount / requireAccount：透過 RouteDeps.account 取得，不要自己讀 cookie
 *   - verifyIdToken / AuthError：google（G1）、microsoft（G7）provider 用
 *   - OidcProvider：provider 介面；新的 provider 加進 providers/index.ts 的 buildProviders
 */
export { loadAccountConfig, AccountConfigError, type AccountConfig, type ProviderId } from './config.js';
export { createAccountService, type AccountAuth, type AccountService } from './service.js';
export { registerAccountRoutes } from './routes.js';
export { registerAccountDeleteRoute } from './delete.js';
export { registerNoticeRoutes } from './noticeRoutes.js';
export { AuthError, verifyIdToken, validateIdTokenClaims, decodeJwtPayload, type IdTokenCheck } from './idToken.js';
export type { OidcProvider, AuthorizeParams } from './providers/index.js';
export { originAllowed, sanitizeReturnTo } from './http.js';
