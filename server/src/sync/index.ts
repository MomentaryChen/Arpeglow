import type { FastifyBaseLogger, FastifyRequest } from 'fastify';
import type { AccountAuth } from '../account/service.js';
import type { Db } from '../db.js';
import type { RateLimiter } from '../limits.js';
import { SyncStore, TOMBSTONE_RETENTION_DAYS } from './store.js';

/**
 * 雲端同步（docs/account-sync-design.md §7）。路由在 routes/sync.ts；這裡是 index.ts 要接上的其他東西。
 */
export { SyncStore, type Quotas, type WriteResult } from './store.js';
export { Semaphore } from './semaphore.js';
export { exportLines } from './export.js';

/** 同時最多幾個 blob 上傳 / 下載（§7.6） */
export const BLOB_CONCURRENCY = 2;

const DAY_MS = 86_400_000;

/** 每天清一次超過 400 天的 tombstone（啟動 1 分鐘後先跑一次） */
export function startSyncCleanup(db: Db, log?: FastifyBaseLogger) {
  if (!db.enabled) return;
  const run = () =>
    db.write(async (p) => {
      const n = await SyncStore.purgeTombstones(p, TOMBSTONE_RETENTION_DAYS);
      if (n) log?.info({ tombstones: n }, '[sync] 已清除過期的 tombstone');
    });
  setTimeout(run, 60_000).unref();
  setInterval(run, DAY_MS).unref();
}

/**
 * 全站每個 IP 的 /api 限流（RATE_LIMIT_API_PER_MIN）。/api/sync/* 帶著有效 session 時跳過，
 * 改由每個帳號的 syncWrite / syncBlob / syncRead 限流（§5.9）：同步第一次可能要送幾百個請求。
 * 看比對到的路由，不看原始網址：/%61pi/... 解碼後一樣會進到 API 路由（見 admin.ts 的驗證 hook）。
 */
export function apiRateLimitHook(limiter: RateLimiter, account: Pick<AccountAuth, 'optionalAccount'>) {
  return async (req: FastifyRequest) => {
    const path = req.routeOptions.url ?? req.url;
    if (!path.startsWith('/api/') || path.startsWith('/api/health')) return;
    if (path.startsWith('/api/sync/')) {
      // 資料庫故障時當成沒登入：照 IP 限流，路由自己會回 503
      const signedIn = await account.optionalAccount(req).catch(() => null);
      if (signedIn) return;
    }
    limiter.hit(req.ip, 'RATE_LIMITED', '請求太頻繁，請稍後再試');
  };
}
