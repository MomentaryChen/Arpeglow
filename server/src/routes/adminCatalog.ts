import type { FastifyInstance, FastifyRequest } from 'fastify';
import { BLOCK_KINDS, normalizeBlockValue, type BlockKind } from '../moderation.js';
import { normalizeTimeZone } from '../analytics.js';
import { parseVideoId } from '../youtube.js';
import { actorOf, auditIpOf } from '../admin.js';
import { dbError } from '../errors.js';
import type { RouteDeps } from './deps.js';

export type AdminCatalogRouteDeps = Pick<RouteDeps, 'audit' | 'analytics' | 'catalog' | 'blocklist' | 'reports' | 'searchCache' | 'quota'>;

/**
 * 管理 API：使用統計、精選、檢舉與封鎖、搜尋快取。
 * 驗證、CSRF 由 registerAdmin 的 onRequest hook 處理（所有 /api/admin/* 都需要 session）。
 */
export function registerAdminCatalogRoutes(app: FastifyInstance, deps: AdminCatalogRouteDeps) {
  const { audit, analytics, catalog, blocklist, reports, searchCache, quota } = deps;

  /** 稽核紀錄（修改類管理 API 成功後寫一筆；寫入失敗會讓請求回 500） */
  const auditOf = (req: FastifyRequest, action: string, target: string | null, detail?: unknown) =>
    audit.write({ actor: actorOf(req), action, target, detail, ip: auditIpOf(req) });

  /**
   * 使用統計。時間戳記一律以 UTC（ISO 8601）回傳；
   * tz 只用來決定「每日」怎麼切，前端會帶使用者瀏覽器的時區，預設 UTC。
   */
  app.get<{ Querystring: { days?: string; tz?: string } }>('/api/admin/stats', async (req, reply) => {
    const tz = req.query.tz ? normalizeTimeZone(req.query.tz) : 'UTC';
    if (!tz) return reply.code(400).send({ error: 'INVALID_TIMEZONE', message: 'tz 必須是 IANA 時區，例如 Asia/Taipei' });
    const days = Math.max(1, Math.min(365, Number(req.query.days) || 30));
    const stats = await analytics.stats(days, tz);
    if (!stats) return reply.code(503).send({ error: 'DATABASE_UNAVAILABLE', message: '資料庫未設定或無法連線' });
    return stats;
  });

  app.get('/api/admin/featured', async (req, reply) => {
    try {
      return { items: await catalog.listFeatured() };
    } catch (err) {
      return dbError(reply, err);
    }
  });

  app.post<{ Body: { video?: unknown; note?: unknown; sortOrder?: unknown } }>(
    '/api/admin/featured',
    { bodyLimit: 4096 },
    async (req, reply) => {
      const { video, note, sortOrder } = req.body ?? {};
      const videoId = typeof video === 'string' ? parseVideoId(video) : null;
      if (!videoId) return reply.code(400).send({ error: 'INVALID_VIDEO', message: 'video 需為 YouTube 網址或 11 碼影片 ID' });
      const n = typeof note === 'string' && note.trim() ? note.trim().slice(0, 200) : null;
      const order = Number.isInteger(sortOrder) ? (sortOrder as number) : 0;
      try {
        await catalog.addFeatured(videoId, n, order);
        await auditOf(req, 'featured.add', `featured:${videoId}`, { note: n, sortOrder: order });
        return reply.code(201).send({ ok: true, videoId });
      } catch (err) {
        return dbError(reply, err);
      }
    },
  );

  app.delete<{ Params: { videoId: string } }>('/api/admin/featured/:videoId', async (req, reply) => {
    try {
      const removed = await catalog.removeFeatured(req.params.videoId);
      if (removed) await auditOf(req, 'featured.remove', `featured:${req.params.videoId}`);
      return removed ? reply.code(204).send() : reply.code(404).send({ error: 'NOT_FOUND' });
    } catch (err) {
      return dbError(reply, err);
    }
  });

  // ---------- 管理：檢舉與封鎖 ----------
  app.get<{ Querystring: { status?: string } }>('/api/admin/reports', async (req, reply) => {
    const status = ['open', 'blocked', 'dismissed', 'all'].includes(req.query.status ?? '') ? req.query.status! : 'open';
    try {
      return { items: await reports.list(status) };
    } catch (err) {
      return dbError(reply, err);
    }
  });

  app.post<{ Params: { id: string }; Body: { action?: unknown; note?: unknown; kind?: unknown; value?: unknown } }>(
    '/api/admin/reports/:id/resolve',
    async (req, reply) => {
      const id = Number(req.params.id);
      const { action, note, kind, value } = req.body ?? {};
      if (!Number.isInteger(id)) return reply.code(400).send({ error: 'INVALID_ID' });
      if (action !== 'block' && action !== 'dismiss') {
        return reply.code(400).send({ error: 'INVALID_ACTION', message: "action 必須是 'block' 或 'dismiss'" });
      }
      let block: { kind: BlockKind; value: string } | undefined;
      if (kind !== undefined || value !== undefined) {
        const v = typeof kind === 'string' && BLOCK_KINDS.has(kind as BlockKind) && typeof value === 'string'
          ? normalizeBlockValue(kind as BlockKind, value) : null;
        if (!v) return reply.code(400).send({ error: 'INVALID_BLOCK', message: 'kind / value 不正確' });
        block = { kind: kind as BlockKind, value: v };
      }
      try {
        const r = await reports.resolve(id, action, typeof note === 'string' ? note.slice(0, 500) : null, block);
        if (!r) return reply.code(404).send({ error: 'NOT_FOUND' });
        catalog.invalidateDashboard();
        await auditOf(req, 'report.resolve', `report:${id}`, {
          action,
          note: typeof note === 'string' ? note.slice(0, 500) : null,
          blocked: r.blocked ? { id: Number(r.blocked.id), kind: r.blocked.kind, value: r.blocked.value } : null,
          closedReports: r.closedReports,
        });
        return r;
      } catch (err) {
        return dbError(reply, err);
      }
    },
  );

  app.get('/api/admin/blocklist', async (req, reply) => {
    try {
      return { items: await blocklist.list() };
    } catch (err) {
      return dbError(reply, err);
    }
  });

  /** 直接封鎖（例如收到 Email 下架通知）。kind: video | channel | url | host；value 可用網址 */
  app.post<{ Body: { kind?: unknown; value?: unknown; reason?: unknown } }>('/api/admin/blocklist', async (req, reply) => {
    const { kind, value, reason } = req.body ?? {};
    if (typeof kind !== 'string' || !BLOCK_KINDS.has(kind as BlockKind)) {
      return reply.code(400).send({ error: 'INVALID_KIND', message: 'kind 必須是 video / channel / url / host' });
    }
    const v = typeof value === 'string' ? normalizeBlockValue(kind as BlockKind, value) : null;
    if (!v) return reply.code(400).send({ error: 'INVALID_VALUE', message: `無法解析 ${kind} 的值` });
    try {
      const row = await blocklist.add(kind as BlockKind, v, typeof reason === 'string' ? reason.slice(0, 500) : null, null);
      catalog.invalidateDashboard();
      await auditOf(req, 'blocklist.add', `blocklist:${row.id}`, { kind, value: v, reason: row.reason });
      return reply.code(201).send(row);
    } catch (err) {
      return dbError(reply, err);
    }
  });

  app.delete<{ Params: { id: string } }>('/api/admin/blocklist/:id', async (req, reply) => {
    try {
      const removed = await blocklist.remove(Number(req.params.id));
      catalog.invalidateDashboard();
      if (removed) await auditOf(req, 'blocklist.remove', `blocklist:${req.params.id}`, removed);
      return removed ? reply.code(204).send() : reply.code(404).send({ error: 'NOT_FOUND' });
    } catch (err) {
      return dbError(reply, err);
    }
  });

  /** 檢查反向代理設定：伺服器看到的用戶端 IP（只回給管理員，不記錄） */
  app.get('/api/admin/whoami', async (req, reply) => {
    return { ip: req.ip, ips: req.ips ?? [], trustProxy: process.env.TRUST_PROXY || null };
  });

  app.get('/api/admin/cache', async (req, reply) => {
    return { cache: await searchCache.stats(), quota: quota.status() };
  });

  /** 清除搜尋快取：?q=關鍵字 只清該關鍵字（含所有分頁）；不帶 q 則全部清除 */
  app.delete<{ Querystring: { q?: string } }>('/api/admin/cache', async (req, reply) => {
    const q = req.query.q?.trim();
    try {
      const result = await searchCache.purge(q || undefined);
      await auditOf(req, 'cache.purge', q ? `cache:${q.slice(0, 100)}` : 'cache:all', result);
      return result;
    } catch (err) {
      return dbError(reply, err);
    }
  });
}
