import type { FastifyBaseLogger, FastifyRequest } from 'fastify';
import { parseCookies } from '../auth.js';
import type { Db } from '../db.js';
import { AppError } from '../errors.js';
import type { AccountConfig, ProviderId } from './config.js';
import { ACCOUNT_SESSION_COOKIE } from './http.js';
import { buildProviders, type OidcProvider } from './providers/index.js';
import { AccountStore } from './store.js';

/**
 * 使用者帳號服務：其他組只用 optionalAccount / requireAccount（docs/account-sync-design.md §5.7），
 * 不自己讀 cookie 或 token。由 index.ts 建立，放在 RouteDeps.account 傳給路由。
 */
export interface AccountAuth {
  /** 啟用中的 provider（/api/config 的 account.providers）；空的 = 功能關閉 */
  readonly providers: readonly ProviderId[];
  /** 從 cookie 找 session；沒有或過期回 null，「沒登入」絕不丟錯（資料庫故障仍會丟 503） */
  optionalAccount(req: FastifyRequest): Promise<{ accountId: string } | null>;
  /** 同上，但沒登入丟 AppError(401, 'UNAUTHORIZED') */
  requireAccount(req: FastifyRequest): Promise<{ accountId: string }>;
}

export interface AccountService extends AccountAuth {
  readonly config: AccountConfig;
  readonly cookieSecure: boolean;
  provider(id: string): OidcProvider | null;
  /** 每 10 分鐘清掉過期的登入流程與 session */
  startCleanup(): void;
}

export const CLEANUP_INTERVAL_MS = 10 * 60_000;

export function createAccountService(o: { db: Db; config: AccountConfig; cookieSecure: boolean; log?: FastifyBaseLogger }): AccountService {
  const { db, config } = o;
  // 沒有資料庫就不能登入：整個功能關閉，/api/config 也不會宣告 provider
  const providerMap = db.enabled ? buildProviders(config) : new Map<ProviderId, OidcProvider>();
  const providers = [...providerMap.keys()];
  const enabled = providers.length > 0;
  /** 同一個請求只查一次資料庫 */
  const cache = new WeakMap<FastifyRequest, Promise<{ accountId: string } | null>>();

  const optionalAccount = (req: FastifyRequest) => {
    let p = cache.get(req);
    if (!p) {
      const token = enabled ? parseCookies(req.headers.cookie)[ACCOUNT_SESSION_COOKIE] : undefined;
      // 沒有 cookie（或格式明顯不對）就不碰資料庫：匿名請求很多（例如每個跟彈練習請求）
      p = token && /^[A-Za-z0-9_-]{20,100}$/.test(token) ? db.exec((pool) => AccountStore.resolveSession(pool, token)) : Promise.resolve(null);
      cache.set(req, p);
    }
    return p;
  };

  return {
    providers,
    config,
    cookieSecure: o.cookieSecure,
    provider: (id) => providerMap.get(id as ProviderId) ?? null,
    optionalAccount,
    async requireAccount(req) {
      const a = await optionalAccount(req);
      if (!a) throw new AppError(401, 'UNAUTHORIZED', '請先登入');
      return a;
    },
    startCleanup() {
      if (!enabled) return;
      setInterval(() => {
        db.write(async (pool) => {
          const r = await AccountStore.cleanup(pool);
          if (r.flows || r.sessions) o.log?.info(r, '[account] 已清除過期的登入流程與 session');
        });
      }, CLEANUP_INTERVAL_MS).unref();
    },
  };
}
