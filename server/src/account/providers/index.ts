import type { AccountConfig, ProviderId } from '../config.js';
import { googleProvider } from './google.js';
import { microsoftProvider } from './microsoft.js';
import { stubProvider } from './stub.js';
import type { OidcProvider } from './types.js';

export type { OidcProvider, AuthorizeParams } from './types.js';

/**
 * 依設定建立可用的 provider。PUBLIC_ORIGIN 沒設定時一個都沒有（功能關閉）。
 * 順序就是 /api/config 回傳的順序：google、microsoft（各自的 CLIENT_ID / CLIENT_SECRET 都有設定時），
 * 最後是只在 AUTH_STUB=1 時的 stub 與 stub2（第二個假 provider，測試連結用）。
 */
export function buildProviders(cfg: AccountConfig): Map<ProviderId, OidcProvider> {
  const out = new Map<ProviderId, OidcProvider>();
  if (!cfg.publicOrigin) return out;
  if (cfg.google) out.set('google', googleProvider(cfg.google));
  if (cfg.microsoft) out.set('microsoft', microsoftProvider(cfg.microsoft));
  if (cfg.stub) {
    out.set('stub', stubProvider(cfg.publicOrigin));
    out.set('stub2', stubProvider(cfg.publicOrigin, 'stub2'));
  }
  return out;
}
