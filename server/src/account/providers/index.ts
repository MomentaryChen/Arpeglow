import type { AccountConfig, ProviderId } from '../config.js';
import { stubProvider } from './stub.js';
import type { OidcProvider } from './types.js';

export type { OidcProvider, AuthorizeParams } from './types.js';

/**
 * 依設定建立可用的 provider。PUBLIC_ORIGIN 沒設定時一個都沒有（功能關閉）。
 * G1 在這裡加 google（cfg.google 有值時），G7 加 microsoft；順序就是 /api/config 回傳的順序。
 */
export function buildProviders(cfg: AccountConfig): Map<ProviderId, OidcProvider> {
  const out = new Map<ProviderId, OidcProvider>();
  if (!cfg.publicOrigin) return out;
  if (cfg.stub) out.set('stub', stubProvider(cfg.publicOrigin));
  return out;
}
