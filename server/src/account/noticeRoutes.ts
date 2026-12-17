import type { FastifyInstance } from 'fastify';
import { AppError } from '../errors.js';
import type { RouteDeps } from '../routes/deps.js';
import { TakedownStore } from './takedown.js';

export type NoticeRouteDeps = Pick<RouteDeps, 'db' | 'account'>;

/**
 * 站內通知（docs/account-sync-design.md §10.1）：帳號沒有 e-mail，營運者只能用這個告訴使用者「哪個項目被下架了、為什麼」。
 *   GET  /api/account/notices            { items: Notice[], unread }（新的在前，最多 100 筆）
 *   POST /api/account/notices/:id/read   204；不是自己的或不存在 404
 * CSRF（Origin、Content-Type）由 account/http.ts 的 accountCsrfHook 統一檢查。
 */
export function registerNoticeRoutes(app: FastifyInstance, deps: NoticeRouteDeps) {
  const { db, account } = deps;

  app.get('/api/account/notices', async (req) => {
    const { accountId } = await account.requireAccount(req);
    return db.exec((p) => TakedownStore.listNotices(p, accountId));
  });

  app.post<{ Params: { id: string } }>('/api/account/notices/:id/read', { bodyLimit: 256 }, async (req, reply) => {
    const { accountId } = await account.requireAccount(req);
    const id = /^\d{1,15}$/.test(req.params.id) ? Number(req.params.id) : null;
    if (id === null) throw new AppError(404, 'NOT_FOUND', '找不到這則通知');
    const ok = await db.exec((p) => TakedownStore.markRead(p, accountId, id));
    if (!ok) throw new AppError(404, 'NOT_FOUND', '找不到這則通知');
    return reply.code(204).send();
  });
}
