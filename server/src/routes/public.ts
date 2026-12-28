import type { FastifyInstance } from 'fastify';
import { normalizeUrl, REPORT_REASONS, type ReportReason } from '../moderation.js';
import { CLIENT_EVENT_TYPES, isInstrumentId, isVisitorId, type ClientEventType } from '../analytics.js';
import { AppError, fieldErrors } from '../errors.js';
import type { RouteDeps } from './deps.js';
import { orderedRequired, videoIdSchema, visitorIdSchema } from './schemas.js';

export type PublicRouteDeps = Pick<RouteDeps, 'analytics' | 'reports' | 'limits' | 'practice'>;

/**
 * 公開的使用者動作：檢舉、刪除自己的紀錄、前端事件。
 * 錯誤直接 throw，由全域錯誤處理器回應；config.bareInternalError 保留以前 dbError() 的 500 格式（見 errors.ts）。
 * 必填欄位用 JSON Schema 驗證，schemaErrorFormatter 轉回原本的錯誤代碼與訊息（前端依賴這些代碼）。
 */
export function registerPublicRoutes(app: FastifyInstance, deps: PublicRouteDeps) {
  const { analytics, reports, limits, practice } = deps;

  // ---------- 檢舉 ----------
  app.post<{ Body: { visitorId?: unknown; videoId: string; url?: unknown; reason: ReportReason; message?: unknown; contact?: unknown } }>(
    '/api/reports',
    {
      bodyLimit: 4096,
      config: { bareInternalError: true },
      // 限流在驗證之前：格式錯誤的檢舉也算一次（與以前相同）
      preValidation: async (req) => {
        limits.report.hit(req.ip, 'RATE_LIMITED', '檢舉次數太多，請稍後再試', 'RATE_LIMITED_REPORT');
      },
      schema: {
        body: orderedRequired([
          ['videoId', videoIdSchema],
          ['reason', { type: 'string', enum: [...REPORT_REASONS] }],
        ]),
      },
      schemaErrorFormatter: fieldErrors([
        ['videoId', () => new AppError(400, 'INVALID_VIDEO', '影片 ID 不正確')],
        ['reason', () => new AppError(400, 'INVALID_REASON', '請選擇檢舉原因')],
      ]),
    },
    async (req, reply) => {
      const { visitorId, videoId, url, reason, message, contact } = req.body;
      // url 是選填、要用 normalizeUrl 判斷，維持手寫檢查
      const link = typeof url === 'string' && url ? (normalizeUrl(url) ? url.slice(0, 500) : null) : undefined;
      if (link === null) return reply.code(400).send({ error: 'INVALID_URL', message: '連結格式不正確' });
      const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
      const id = await reports.create({
        visitorId: isVisitorId(visitorId) ? visitorId.toLowerCase() : undefined,
        videoId,
        url: link,
        reason,
        message: str(message, 2000),
        contact: str(contact, 200),
      });
      return reply.code(201).send({ ok: true, reportId: id });
    },
  );

  // ---------- 隱私：使用者自行刪除自己的紀錄 ----------
  app.post<{ Body: { visitorId: string } }>(
    '/api/privacy/delete',
    {
      bodyLimit: 512,
      config: { bareInternalError: true },
      schema: { body: orderedRequired([['visitorId', visitorIdSchema]]) },
      schemaErrorFormatter: fieldErrors([['visitorId', () => new AppError(400, 'INVALID_VISITOR_ID')]]),
    },
    async (req) => {
      const { visitorId } = req.body;
      const id = visitorId.toLowerCase();
      const result = await analytics.deleteVisitor(id);
      // 跟彈練習的分數也一起刪（練習人與暱稱）；只刪匿名的，帳號的練習人要刪除帳號才會刪（docs/account-sync-design.md §6）
      const practicePlayers = await practice.deleteVisitor(id);
      return { ok: true, ...result, practicePlayers };
    },
  );

  // 前端事件：進站、選影片、點連結。公開端點，所以嚴格驗證欄位
  app.post<{ Body: { visitorId: string; type: ClientEventType; videoId?: unknown; url?: unknown; instrument?: unknown } }>(
    '/api/track',
    {
      bodyLimit: 2048,
      schema: {
        body: orderedRequired([
          ['visitorId', visitorIdSchema],
          ['type', { type: 'string', enum: [...CLIENT_EVENT_TYPES] }],
        ]),
      },
      schemaErrorFormatter: fieldErrors([
        ['visitorId', () => new AppError(400, 'INVALID_VISITOR_ID')],
        ['type', () => new AppError(400, 'INVALID_TYPE')],
      ]),
    },
    async (req, reply) => {
      const { visitorId, type, videoId, url, instrument } = req.body;
      // videoId、url、instrument 是選填，格式不對就當沒給（不回錯誤），維持手寫處理
      const vid = typeof videoId === 'string' && /^[\w-]{11}$/.test(videoId) ? videoId : undefined;
      const link = typeof url === 'string' && /^https?:\/\//i.test(url) ? url.slice(0, 500) : undefined;

      analytics.recordClientEvent({
        visitorId: visitorId.toLowerCase(),
        userAgent: req.headers['user-agent'],
        type,
        videoId: vid,
        url: link,
        instrument: isInstrumentId(instrument) ? instrument : undefined,
      });
      return reply.code(204).send();
    },
  );
}
