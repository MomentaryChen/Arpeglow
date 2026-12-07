import type { FastifyReply } from 'fastify';
import { YouTubeError } from './youtube.js';

export function dbError(reply: FastifyReply, err: unknown) {
  const msg = (err as Error).message;
  if (msg === 'DATABASE_DISABLED' || msg === 'DATABASE_UNAVAILABLE') {
    return reply.code(503).send({ error: msg, message: '資料庫未設定或無法連線' });
  }
  if (msg === 'VIDEO_NOT_FOUND') return reply.code(404).send({ error: msg, message: '找不到這部影片' });
  if (msg === 'YOUTUBE_API_KEY_MISSING') return reply.code(503).send({ error: msg });
  if (err instanceof YouTubeError) return reply.code(err.status).send({ error: err.code, message: err.message });
  reply.log.error(err);
  return reply.code(500).send({ error: 'INTERNAL' });
}
