import type { FastifyInstance, FastifyRequest } from 'fastify';
import { isVisitorId } from '../analytics.js';
import { AppError } from '../errors.js';
import {
  cleanMisses,
  cleanNickname,
  HANDS,
  MAX_MISSES,
  MAX_NICKNAME_LEN,
  MAX_TITLE_LEN,
  sessionProblem,
  type PracticeOwner,
  type PracticeStore,
  type SessionInput,
} from '../practice.js';
import type { RouteDeps } from './deps.js';

export type PracticeRouteDeps = Pick<RouteDeps, 'practice' | 'limits' | 'account'>;

const UUID = '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
const uuidSchema = { type: 'string', pattern: UUID } as const;
/** 曲子雜湊值：前端算的 32 位十六進位（見 packages/midi-core/src/songKey.ts） */
const songKeySchema = { type: 'string', pattern: '^[0-9a-f]{16,64}$' } as const;
const count = (max: number) => ({ type: 'integer', minimum: 0, maximum: max }) as const;

const INVALID = (msg = '資料格式不正確') => new AppError(400, 'INVALID_PRACTICE', msg);
const NOT_FOUND = () => new AppError(404, 'PLAYER_NOT_FOUND', '找不到這個練習人');

/** 擁有者：X-Visitor-Id header（不放在網址，避免出現在日誌與瀏覽紀錄） */
function visitorOf(req: FastifyRequest): string {
  const v = req.headers['x-visitor-id'];
  if (!isVisitorId(v)) throw new AppError(400, 'INVALID_VISITOR_ID');
  return v.toLowerCase();
}

/**
 * 跟彈練習的分數：不需要登入，以匿名訪客 ID 區分擁有者；登入時改以帳號區分（docs/account-sync-design.md §6）。
 * 每個請求都要帶 X-Visitor-Id（登入時新建的練習人也會記下訪客 ID）；練習人不是自己的一律回 404。
 * 另外提供 POST /api/account/claim：把這個訪客的匿名練習人掛到登入的帳號上。
 */
export function registerPracticeRoutes(app: FastifyInstance, deps: PracticeRouteDeps) {
  const { limits, account } = deps;
  const store: PracticeStore = deps.practice;
  const limit = async (req: FastifyRequest) => {
    limits.practice.hit(req.ip, 'RATE_LIMITED', '請求太頻繁，請稍後再試');
  };
  /** 訪客 ID 先檢查（格式錯就不碰資料庫），再看有沒有登入；沒有 session cookie 時不查資料庫 */
  const ownerOf = async (req: FastifyRequest): Promise<PracticeOwner> => {
    const visitorId = visitorOf(req);
    const a = await account.optionalAccount(req);
    return { visitorId, accountId: a?.accountId ?? null };
  };

  app.get('/api/practice/players', { preValidation: limit }, async (req) => {
    return { players: await store.listPlayers(await ownerOf(req)) };
  });

  app.put<{ Params: { id: string }; Body: { nickname?: unknown } }>(
    '/api/practice/players/:id',
    {
      bodyLimit: 1024,
      preValidation: limit,
      schema: {
        params: { type: 'object', required: ['id'], properties: { id: uuidSchema } },
        body: { type: 'object', properties: { nickname: { type: ['string', 'null'], maxLength: MAX_NICKNAME_LEN * 4 } } },
      },
      schemaErrorFormatter: () => INVALID(),
    },
    async (req) => {
      const r = await store.savePlayer(await ownerOf(req), req.params.id.toLowerCase(), cleanNickname(req.body?.nickname));
      if (!r) throw NOT_FOUND();
      return r;
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/api/practice/players/:id',
    {
      preValidation: limit,
      schema: { params: { type: 'object', required: ['id'], properties: { id: uuidSchema } } },
      schemaErrorFormatter: () => INVALID(),
    },
    async (req, reply) => {
      if (!(await store.deletePlayer(await ownerOf(req), req.params.id.toLowerCase()))) throw NOT_FOUND();
      return reply.code(204).send();
    },
  );

  app.post<{ Body: Omit<SessionInput, 'misses'> & { misses?: unknown } }>(
    '/api/practice/sessions',
    {
      // 400 個音高再加上曲名，會超過原本的 2KB
      bodyLimit: 8192,
      preValidation: limit,
      schema: {
        body: {
          type: 'object',
          required: ['id', 'playerId', 'songKey', 'hand', 'startStep', 'steps', 'totalSteps', 'cleanSteps', 'correct', 'wrong', 'elapsedMs'],
          properties: {
            id: uuidSchema,
            playerId: uuidSchema,
            songKey: songKeySchema,
            songTitle: { type: 'string', maxLength: MAX_TITLE_LEN * 4 },
            hand: { type: 'string', enum: [...HANDS] },
            startStep: count(1_000_000),
            steps: { type: 'integer', minimum: 1, maximum: 1_000_000 },
            totalSteps: { type: 'integer', minimum: 1, maximum: 1_000_000 },
            cleanSteps: count(1_000_000),
            correct: count(10_000_000),
            wrong: count(10_000_000),
            // 一天以內
            elapsedMs: count(86_400_000),
            // 元素是否為 0–127 整數由 cleanMisses 處理（不合法的丟掉，不整筆拒絕）
            misses: { type: 'array', maxItems: MAX_MISSES },
          },
        },
      },
      schemaErrorFormatter: () => INVALID(),
    },
    async (req, reply) => {
      const owner = await ownerOf(req);
      const misses = cleanMisses(req.body.misses);
      if (typeof misses === 'string') throw INVALID(misses);
      const s: SessionInput = { ...req.body, id: req.body.id.toLowerCase(), playerId: req.body.playerId.toLowerCase(), misses };
      const problem = sessionProblem(s);
      if (problem) throw INVALID(problem);
      const r = await store.saveSession(owner, s);
      if (!r) throw NOT_FOUND();
      return reply.code(r.created ? 201 : 200).send({ ok: true, created: r.created });
    },
  );

  app.get<{ Querystring: { playerId: string; songKey: string } }>(
    '/api/practice/sessions',
    {
      preValidation: limit,
      schema: {
        querystring: {
          type: 'object',
          required: ['playerId', 'songKey'],
          properties: { playerId: uuidSchema, songKey: songKeySchema },
        },
      },
      schemaErrorFormatter: () => INVALID(),
    },
    async (req) => {
      const rows = await store.listSessions(await ownerOf(req), req.query.playerId.toLowerCase(), req.query.songKey);
      if (!rows) throw NOT_FOUND();
      return { sessions: rows };
    },
  );

  app.get('/api/practice/summary', { preValidation: limit }, async (req) => {
    const owner = await ownerOf(req);
    const [players, songs] = await Promise.all([store.listPlayers(owner), store.summary(owner)]);
    return { players, songs };
  });

  /**
   * 認領（docs/account-sync-design.md §6）：登入後把這個訪客的匿名練習人掛到帳號上。
   * 可以重複呼叫（每次登入都呼叫）；已經屬於任何帳號的練習人不動。
   * CSRF（Origin、Content-Type）由 account/http.ts 的 accountCsrfHook 統一檢查。
   */
  app.post('/api/account/claim', { preValidation: limit }, async (req) => {
    const { accountId } = await account.requireAccount(req);
    return { practicePlayers: await store.claim(visitorOf(req), accountId) };
  });
}
