import type { AccountConfig, ProviderId } from '../config.js';
import { googleProvider } from './google.js';
import { stubProvider } from './stub.js';
import type { OidcProvider } from './types.js';

export type { OidcProvider, AuthorizeParams } from './types.js';

/**
 * 依設定建立可用的 provider。PUBLIC_ORIGIN 沒設定時一個都沒有（功能關閉）。
 * google（GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET 都有設定時）在前；G7 加 microsoft；順序就是 /api/config 回傳的順序。
 */
export function buildProviders(cfg: AccountConfig): Map<ProviderId, OidcProvider> {
  const out = new Map<ProviderId, OidcProvider>();
  if (!cfg.publicOrigin) return out;
  if (cfg.google) out.set('google', googleProvider(cfg.google));
  if (cfg.stub) out.set('stub', stubProvider(cfg.publicOrigin));
  return out;
}
