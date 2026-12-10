import type { FastifyInstance, FastifyRequest } from 'fastify';
import { BLOCK_KINDS, normalizeBlockValue, type BlockKind } from '../moderation.js';
import { isInstrumentId, normalizeTimeZone } from '../analytics.js';
import { parseVideoId } from '../youtube.js';
import { actorOf, auditIpOf } from '../admin.js';
import { AppError, fieldErrors } from '../errors.js';
import type { RouteDeps } from './deps.js';
import { orderedRequired } from './schemas.js';

export type AdminCatalogRouteDeps = Pick<RouteDeps, 'audit' | 'analytics' | 'catalog' | 'blocklist' | 'reports' | 'searchCache' | 'quota'>;

/**
 * 管理 API：使用統計、精選、檢舉與封鎖、搜尋快取。
 * 驗證、CSRF 由 registerAdmin 的 onRequest hook 處理（所有 /api/admin/* 都需要 session）。
 * 錯誤直接 throw，由全域錯誤處理器回應；config.bareInternalError 保留以前 dbError() 的 500 格式（見 errors.ts）。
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
  app.get<{ Querystring: { days?: string; tz?: string; instrument?: string } }>('/api/admin/stats', async (req, reply) => {
    const tz = req.query.tz ? normalizeTimeZone(req.query.tz) : 'UTC';
    if (!tz) return reply.code(400).send({ error: 'INVALID_TIMEZONE', message: 'tz 必須是 IANA 時區，例如 Asia/Taipei' });
    // 關鍵字清單只看某個樂器；沒給 = 全部
    const instrument = req.query.instrument || null;
    if (instrument !== null && !isInstrumentId(instrument)) {
      return reply.code(400).send({ error: 'BAD_INSTRUMENT', message: '不支援的樂器' });
    }
    const days = Math.max(1, Math.min(365, Number(req.query.days) || 30));
    const stats = await analytics.stats(days, tz, instrument);
    if (!stats) return reply.code(503).send({ error: 'DATABASE_UNAVAILABLE', message: '資料庫未設定或無法連線' });
    return stats;
  });

  app.get('/api/admin/featured', { config: { bareInternalError: true } }, async (req, reply) => {
    return { items: await catalog.listFeatured() };
  });

  app.post<{ Body: { video?: unknown; note?: unknown; sortOrder?: unknown } }>(
    '/api/admin/featured',
    { bodyLimit: 4096, config: { bareInternalError: true } },
    async (req, reply) => {
      const { video, note, sortOrder } = req.body ?? {};
      const videoId = typeof video === 'string' ? parseVideoId(video) : null;
      if (!videoId) return reply.code(400).send({ error: 'INVALID_VIDEO', message: 'video 需為 YouTube 網址或 11 碼影片 ID' });
      const n = typeof note === 'string' && note.trim() ? note.trim().slice(0, 200) : null;
      const order = Number.isInteger(sortOrder) ? (sortOrder as number) : 0;
      await catalog.addFeatured(videoId, n, order);
      await auditOf(req, 'featured.add', `featured:${videoId}`, { note: n, sortOrder: order });
      return reply.code(201).send({ ok: true, videoId });
    },
  );

  app.delete<{ Params: { videoId: string } }>('/api/admin/featured/:videoId', { config: { bareInternalError: true } }, async (req, reply) => {
    const removed = await catalog.removeFeatured(req.params.videoId);
    if (removed) await auditOf(req, 'featured.remove', `featured:${req.params.videoId}`);
    return removed ? reply.code(204).send() : reply.code(404).send({ error: 'NOT_FOUND' });
  });

  // ---------- 管理：檢舉與封鎖 ----------
  app.get<{ Querystring: { status?: string } }>('/api/admin/reports', { config: { bareInternalError: true } }, async (req, reply) => {
    const status = ['open', 'blocked', 'dismissed', 'all'].includes(req.query.status ?? '') ? req.query.status! : 'open';
    return { items: await reports.list(status) };
  });

  app.post<{ Params: { id: string }; Body: { action?: unknown; note?: unknown; kind?: unknown; value?: unknown } }>(
    '/api/admin/reports/:id/resolve',
    { config: { bareInternalError: true } },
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
    },
  );

  app.get('/api/admin/blocklist', { config: { bareInternalError: true } }, async (req, reply) => {
    return { items: await blocklist.list() };
  });

  /** 直接封鎖（例如收到 Email 下架通知）。kind: video | channel | url | host；value 可用網址 */
  app.post<{ Body: { kind: BlockKind; value?: unknown; reason?: unknown } }>(
    '/api/admin/blocklist',
    {
      config: { bareInternalError: true },
      schema: { body: orderedRequired([['kind', { type: 'string', enum: [...BLOCK_KINDS] }]]) },
      schemaErrorFormatter: fieldErrors([
        ['kind', () => new AppError(400, 'INVALID_KIND', 'kind 必須是 video / channel / url / host')],
      ]),
    },
    async (req, reply) => {
      const { kind, value, reason } = req.body;
      // value 要依 kind 正規化（網址、頻道…），維持手寫檢查
      const v = typeof value === 'string' ? normalizeBlockValue(kind, value) : null;
      if (!v) return reply.code(400).send({ error: 'INVALID_VALUE', message: `無法解析 ${kind} 的值` });
      const row = await blocklist.add(kind, v, typeof reason === 'string' ? reason.slice(0, 500) : null, null);
      catalog.invalidateDashboard();
      await auditOf(req, 'blocklist.add', `blocklist:${row.id}`, { kind, value: v, reason: row.reason });
      return reply.code(201).send(row);
    },
  );

  app.delete<{ Params: { id: string } }>('/api/admin/blocklist/:id', { config: { bareInternalError: true } }, async (req, reply) => {
    const removed = await blocklist.remove(Number(req.params.id));
    catalog.invalidateDashboard();
    if (removed) await auditOf(req, 'blocklist.remove', `blocklist:${req.params.id}`, removed);
    return removed ? reply.code(204).send() : reply.code(404).send({ error: 'NOT_FOUND' });
  });

  /** 檢查反向代理設定：伺服器看到的用戶端 IP（只回給管理員，不記錄） */
  app.get('/api/admin/whoami', async (req, reply) => {
    return { ip: req.ip, ips: req.ips ?? [], trustProxy: process.env.TRUST_PROXY || null };
  });

  app.get('/api/admin/cache', async (req, reply) => {
    return { cache: await searchCache.stats(), quota: quota.status() };
  });

  /** 清除搜尋快取：?q=關鍵字 只清該關鍵字（含所有分頁）；不帶 q 則全部清除 */
  app.delete<{ Querystring: { q?: string } }>('/api/admin/cache', { config: { bareInternalError: true } }, async (req, reply) => {
    const q = req.query.q?.trim();
    const result = await searchCache.purge(q || undefined);
    await auditOf(req, 'cache.purge', q ? `cache:${q.slice(0, 100)}` : 'cache:all', result);
    return result;
  });
}
