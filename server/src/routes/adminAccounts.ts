import type { FastifyInstance, FastifyRequest } from 'fastify';
import { isValidItemId } from '@arpeglow/midi-core/sync/types';
import { actorOf, auditIpOf } from '../admin.js';
import { writeAudit } from '../audit.js';
import { AppError } from '../errors.js';
import { isTakedownCollection, NOTICE_BODY_MAX, TAKEDOWN_MAX_ITEMS, TakedownStore, type TakedownCollection } from '../account/takedown.js';
import type { RouteDeps } from './deps.js';

export type AdminAccountRouteDeps = Pick<RouteDeps, 'db'>;

/**
 * 管理 API：下架通知與停用帳號（docs/account-sync-design.md §10.1）。
 * 驗證、CSRF 由 registerAdmin 的 onRequest hook 處理（比對到的路由在 /api/admin/ 底下就需要 session），所以要在它之後註冊。
 *
 *   GET    /api/admin/accounts/:id                                   帳號與可下架項目的 metadata（不含內容）
 *   POST   /api/admin/accounts/:id/takedown { items, reason }        下架（tombstone + 擋住再上傳）並通知使用者
 *   POST   /api/admin/accounts/:id/lift { collection, id, reason }   解除下架（反通知後），通知使用者
 *   POST   /api/admin/accounts/:id/close { reason, confirm: 'CLOSE' } 停用帳號（重複侵權）
 *
 * 只能用完整的帳號 id 查，沒有依標題或內容搜尋所有帳號的功能（刻意的）。每個操作（包括查詢）都寫一筆稽核紀錄。
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CLOSE_CONFIRM = 'CLOSE';

function accountIdOf(req: FastifyRequest): string {
  const id = (req.params as { id: string }).id;
  if (!UUID_RE.test(id)) throw new AppError(400, 'INVALID_ACCOUNT_ID', '帳號 id 格式不正確');
  return id.toLowerCase();
}

function reasonOf(v: unknown): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) throw new AppError(400, 'REASON_REQUIRED', '請填寫原因（會顯示在使用者的通知裡）');
  if (s.length > NOTICE_BODY_MAX) throw new AppError(400, 'REASON_TOO_LONG', `原因最多 ${NOTICE_BODY_MAX} 字`, { params: { max: NOTICE_BODY_MAX } });
  return s;
}

export function registerAdminAccountRoutes(app: FastifyInstance, deps: AdminAccountRouteDeps) {
  const { db } = deps;
  const auditIn = (req: FastifyRequest) => (action: string, target: string, detail?: unknown) => ({
    actor: actorOf(req),
    action,
    target,
    detail,
    ip: auditIpOf(req),
  });

  app.get('/api/admin/accounts/:id', async (req) => {
    const accountId = accountIdOf(req);
    const view = await db.exec((p) => TakedownStore.adminView(p, accountId));
    if (!view) throw new AppError(404, 'ACCOUNT_NOT_FOUND', '找不到這個帳號');
    // 查詢也留紀錄：這是唯一看得到使用者資料（標題）的地方
    await db.exec((p) => writeAudit(p, auditIn(req)('account.lookup', `account:${accountId}`, { items: view.items.length })));
    return view;
  });

  app.post<{ Body: { items?: unknown; reason?: unknown } }>('/api/admin/accounts/:id/takedown', { bodyLimit: 64 * 1024 }, async (req) => {
    const accountId = accountIdOf(req);
    const reason = reasonOf(req.body?.reason);
    const raw = req.body?.items;
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > TAKEDOWN_MAX_ITEMS) {
      throw new AppError(400, 'INVALID_ITEMS', `items 需要 1–${TAKEDOWN_MAX_ITEMS} 筆 { collection, id }`, {
        detail: 'INVALID_ITEMS_COUNT',
        params: { max: TAKEDOWN_MAX_ITEMS },
      });
    }
    const seen = new Set<string>();
    const items: Array<{ collection: TakedownCollection; id: string }> = [];
    for (const it of raw as Array<{ collection?: unknown; id?: unknown }>) {
      const collection = it?.collection;
      const id = it?.id;
      if (!isTakedownCollection(collection) || typeof id !== 'string' || !isValidItemId(collection, id)) {
        throw new AppError(400, 'INVALID_ITEMS', 'collection 只能是 chordSheet / song / tabFile，id 要是同步項目的 id', {
          detail: 'INVALID_ITEMS_ENTRY',
        });
      }
      const key = `${collection}/${id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ collection, id });
    }
    return db.tx(async (c) => {
      const r = await TakedownStore.takedown(c, { accountId, items, reason });
      await writeAudit(c, auditIn(req)('account.takedown', `account:${accountId}`, { items: r.refs.map(({ collection, id }) => ({ collection, id })), reason, noticeId: r.noticeId }));
      return { noticeId: r.noticeId, removed: r.removed, items: r.refs };
    });
  });

  app.post<{ Body: { collection?: unknown; id?: unknown; reason?: unknown } }>(
    '/api/admin/accounts/:id/lift',
    { bodyLimit: 8 * 1024 },
    async (req, reply) => {
      const accountId = accountIdOf(req);
      const { collection, id } = req.body ?? {};
      if (!isTakedownCollection(collection) || typeof id !== 'string' || !isValidItemId(collection, id)) {
        throw new AppError(400, 'INVALID_ITEMS', '項目不正確', { detail: 'INVALID_ITEM' });
      }
      const reason = reasonOf(req.body?.reason);
      const r = await db.tx(async (c) => {
        const lifted = await TakedownStore.lift(c, { accountId, collection, id, reason });
        if (lifted) await writeAudit(c, auditIn(req)('account.takedown_lift', `account:${accountId}`, { collection, id, reason, noticeId: lifted.noticeId }));
        return lifted;
      });
      if (!r) throw new AppError(404, 'NOT_FOUND', '這個項目沒有被下架', { detail: 'TAKEDOWN_NOT_FOUND' });
      return reply.code(204).send();
    },
  );

  app.post<{ Body: { reason?: unknown; confirm?: unknown } }>('/api/admin/accounts/:id/close', { bodyLimit: 8 * 1024 }, async (req) => {
    const accountId = accountIdOf(req);
    if (req.body?.confirm !== CLOSE_CONFIRM) {
      throw new AppError(400, 'CONFIRM_REQUIRED', `請輸入 ${CLOSE_CONFIRM} 確認停用帳號`, { params: { confirm: CLOSE_CONFIRM } });
    }
    const reason = reasonOf(req.body?.reason);
    return db.tx(async (c) => {
      const r = await TakedownStore.close(c, { accountId, reason });
      await writeAudit(c, auditIn(req)('account.close', `account:${accountId}`, { reason, removedItems: r.removedItems }));
      return r;
    });
  });
}
