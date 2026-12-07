import type { FastifyInstance } from 'fastify';
import { normalizeUrl, REPORT_REASONS, type ReportReason } from '../moderation.js';
import { CLIENT_EVENT_TYPES, isVisitorId, type ClientEventType } from '../analytics.js';
import { dbError } from '../errors.js';
import type { RouteDeps } from './deps.js';

export type PublicRouteDeps = Pick<RouteDeps, 'analytics' | 'reports' | 'limits'>;

/** 公開的使用者動作：檢舉、刪除自己的紀錄、前端事件 */
export function registerPublicRoutes(app: FastifyInstance, deps: PublicRouteDeps) {
  const { analytics, reports, limits } = deps;

  // ---------- 檢舉 ----------
  app.post<{ Body: { visitorId?: unknown; videoId?: unknown; url?: unknown; reason?: unknown; message?: unknown; contact?: unknown } }>(
    '/api/reports',
    { bodyLimit: 4096 },
    async (req, reply) => {
      limits.report.hit(req.ip, 'RATE_LIMITED', '檢舉次數太多，請稍後再試');
      const { visitorId, videoId, url, reason, message, contact } = req.body ?? {};
      if (typeof videoId !== 'string' || !/^[\w-]{11}$/.test(videoId)) {
        return reply.code(400).send({ error: 'INVALID_VIDEO', message: '影片 ID 不正確' });
      }
      if (typeof reason !== 'string' || !REPORT_REASONS.has(reason as ReportReason)) {
        return reply.code(400).send({ error: 'INVALID_REASON', message: '請選擇檢舉原因' });
      }
      const link = typeof url === 'string' && url ? (normalizeUrl(url) ? url.slice(0, 500) : null) : undefined;
      if (link === null) return reply.code(400).send({ error: 'INVALID_URL', message: '連結格式不正確' });
      const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
      try {
        const id = await reports.create({
          visitorId: isVisitorId(visitorId) ? visitorId.toLowerCase() : undefined,
          videoId,
          url: link,
          reason: reason as ReportReason,
          message: str(message, 2000),
          contact: str(contact, 200),
        });
        return reply.code(201).send({ ok: true, reportId: id });
      } catch (err) {
        return dbError(reply, err);
      }
    },
  );

  // ---------- 隱私：使用者自行刪除自己的紀錄 ----------
  app.post<{ Body: { visitorId?: unknown } }>('/api/privacy/delete', { bodyLimit: 512 }, async (req, reply) => {
    const { visitorId } = req.body ?? {};
    if (!isVisitorId(visitorId)) return reply.code(400).send({ error: 'INVALID_VISITOR_ID' });
    try {
      const result = await analytics.deleteVisitor(visitorId.toLowerCase());
      return { ok: true, ...result };
    } catch (err) {
      return dbError(reply, err);
    }
  });

  // 前端事件：進站、選影片、點連結。公開端點，所以嚴格驗證欄位
  app.post<{ Body: { visitorId?: unknown; type?: unknown; videoId?: unknown; url?: unknown } }>(
    '/api/track',
    { bodyLimit: 2048 },
    async (req, reply) => {
      const { visitorId, type, videoId, url } = req.body ?? {};
      if (!isVisitorId(visitorId)) return reply.code(400).send({ error: 'INVALID_VISITOR_ID' });
      if (typeof type !== 'string' || !CLIENT_EVENT_TYPES.has(type as ClientEventType)) {
        return reply.code(400).send({ error: 'INVALID_TYPE' });
      }
      const vid = typeof videoId === 'string' && /^[\w-]{11}$/.test(videoId) ? videoId : undefined;
      const link = typeof url === 'string' && /^https?:\/\//i.test(url) ? url.slice(0, 500) : undefined;

      analytics.recordClientEvent({
        visitorId: visitorId.toLowerCase(),
        userAgent: req.headers['user-agent'],
        type: type as ClientEventType,
        videoId: vid,
        url: link,
      });
      return reply.code(204).send();
    },
  );
}
