import type { FastifyInstance } from 'fastify';
import { AppError } from '../errors.js';
import type { RouteDeps } from '../routes/deps.js';
import { accountCookies } from './http.js';

export type AccountDeleteRouteDeps = Pick<RouteDeps, 'db' | 'account'>;

/** 刪除帳號時 body 要帶的確認字樣（避免誤刪：前端要使用者自己打字確認） */
export const DELETE_CONFIRM = 'DELETE';

/**
 * POST /api/account/delete { confirm: "DELETE" }（docs/account-sync-design.md §5.1）
 *
 * 在一個 transaction 裡刪掉帳號；其他資料都由外鍵 ON DELETE CASCADE 一起刪：
 * session、登入身分、進行中的連結流程、帳號的跟彈練習人（分數再跟著練習人刪），以及 G2 的 sync_items。
 * 刪完清掉 session cookie，回 204。
 * CSRF（Origin、Content-Type）由 account/http.ts 的 accountCsrfHook 統一檢查。
 */
export function registerAccountDeleteRoute(app: FastifyInstance, deps: AccountDeleteRouteDeps) {
  const { db, account } = deps;
  const cookies = accountCookies(account.cookieSecure);

  app.post<{ Body: { confirm?: unknown } }>(
    '/api/account/delete',
    {
      bodyLimit: 256,
      // 先確認有登入（沒登入一律 401，不管 body 對不對）；結果每個請求只查一次
      preValidation: async (req) => {
        await account.requireAccount(req);
      },
      schema: { body: { type: 'object', required: ['confirm'], properties: { confirm: { type: 'string', const: DELETE_CONFIRM } } } },
      schemaErrorFormatter: () => new AppError(400, 'CONFIRM_REQUIRED', `請輸入 ${DELETE_CONFIRM} 確認刪除帳號`),
    },
    async (req, reply) => {
      const { accountId } = await account.requireAccount(req);
      await db.tx(async (c) => {
        await c.query(`DELETE FROM accounts WHERE id = $1`, [accountId]);
      });
      req.log.info('[account] 使用者刪除了帳號');
      return reply.header('Set-Cookie', cookies.clearSession()).code(204).send();
    },
  );
}
