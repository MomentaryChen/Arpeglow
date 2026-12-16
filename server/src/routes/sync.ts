import { Readable } from 'node:stream';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { songKey } from '@arpeglow/midi-core/songLibrary';
import { hashBytes } from '@arpeglow/midi-core/songKey';
import { COLLECTION_RULES, COLLECTIONS, isCollection, isValidItemId, type Collection } from '@arpeglow/midi-core/sync/types';
import { AppError } from '../errors.js';
import { LimitError, type RateLimiter } from '../limits.js';
import { BLOB_CONCURRENCY, exportLines, Semaphore, SyncStore, type Quotas, type WriteResult } from '../sync/index.js';
import { CHANGES_DEFAULT_LIMIT, CHANGES_MAX_LIMIT } from '../sync/store.js';
import type { RouteDeps } from './deps.js';

export type SyncRouteDeps = Pick<RouteDeps, 'db' | 'account' | 'limits'>;

/**
 * 雲端同步 API（docs/account-sync-design.md §7）。全部要登入；修改類的 CSRF 檢查由 account/http.ts 的全域 hook 處理。
 *
 *   GET    /api/sync/changes?since=&limit=          依 version 拉變更
 *   PUT    /api/sync/items/:collection/:id          { baseVersion, data } → { version } / 409 { error: 'CONFLICT', current }
 *   DELETE /api/sync/items/:collection/:id?baseVersion=n
 *   PUT    /api/sync/blobs/:collection/:id          application/octet-stream（song、tabFile；meta 要先寫）
 *   GET    /api/sync/blobs/:collection/:id
 *   GET    /api/account/export                       NDJSON，一行一行串流
 *
 * 登入檢查與每個帳號的限流在路由的 onRequest：沒登入或超過次數的請求在讀 body 之前就被擋掉。
 * blob 路由在 onRequest 先拿到 blob 閘門的名額才讀 body，全站同時最多 2 個 blob 在記憶體裡。
 */

const RATE_MSG = '同步請求太頻繁，請稍後再試';
const maxOf = (f: (c: Collection) => number) => Math.max(...COLLECTIONS.map(f));
/** JSON body 的上限：data 上限的兩倍（用戶端可能用 \uXXXX 寫中文）加一點 baseVersion 的空間；真正的上限以伺服器重新序列化的 data 計算 */
const ITEM_BODY_LIMIT = 2 * maxOf((c) => COLLECTION_RULES[c].maxDataBytes) + 4096;
const BLOB_BODY_LIMIT = maxOf((c) => COLLECTION_RULES[c].maxBlobBytes);
/** 下載 blob 時一次讀多少 */
const BLOB_READ_CHUNK = 1024 * 1024;
/** 閘門滿了：請用戶端幾秒後再試 */
const BUSY_RETRY_SEC = 5;

/** 路由參數 → collection 與 id；不認得的 collection 404，id 格式不對 400 */
function target(req: FastifyRequest, blob = false): { collection: Collection; id: string } {
  const { collection, id } = req.params as { collection: string; id: string };
  if (!isCollection(collection) || (blob && !COLLECTION_RULES[collection].hasBlob)) throw new AppError(404, 'NOT_FOUND', '找不到這個同步類別');
  if (!isValidItemId(collection, id)) throw new AppError(400, 'INVALID_ITEM_ID', '項目 id 格式不正確');
  return { collection, id };
}

const uint = (v: unknown): number | null => (typeof v === 'string' && /^\d{1,15}$/.test(v) ? Number(v) : null);

export interface SyncRouteOptions {
  /** 測試用：換掉 blob 閘門（預設全站一個，同時 2 個） */
  gate?: Semaphore;
  /** 測試用：換掉容量上限（預設 SYNC_ACCOUNT_QUOTA_MB、SYNC_TOTAL_QUOTA_MB） */
  quotas?: Quotas;
}

export function registerSyncRoutes(app: FastifyInstance, deps: SyncRouteDeps, opts: SyncRouteOptions = {}) {
  const { db, account, limits } = deps;
  const gate = opts.gate ?? new Semaphore(BLOB_CONCURRENCY);
  const quotas: Quotas = opts.quotas ?? { accountBytes: account.config.accountQuotaBytes, totalBytes: account.config.totalQuotaBytes };
  /** 每個請求拿到的閘門名額（onResponse / onRequestAbort 放掉） */
  const held = new WeakMap<FastifyRequest, () => void>();

  /** 登入 + 每個帳號的限流；回傳帳號 id（同一個請求的 session 有快取，handler 再叫一次不會再查資料庫） */
  const guard = (limiter: RateLimiter) => async (req: FastifyRequest) => {
    const { accountId } = await account.requireAccount(req);
    limiter.hit(accountId, 'RATE_LIMITED', RATE_MSG);
  };
  const accountOf = async (req: FastifyRequest) => (await account.requireAccount(req)).accountId;

  /** 拿 blob 閘門的名額；等太久回 503 SERVER_BUSY + Retry-After */
  async function hold(req: FastifyRequest, reply: FastifyReply) {
    const release = await gate.acquire();
    if (!release) throw new LimitError('SERVER_BUSY', '伺服器忙碌中，請稍後再試', BUSY_RETRY_SEC, 503);
    // 排隊時使用者已經斷線：直接放掉
    if (req.raw.destroyed) {
      release();
      throw new AppError(499, 'CLIENT_CLOSED');
    }
    held.set(req, release);
    reply.raw.once('close', release);
  }
  const releaseHeld = async (req: FastifyRequest) => {
    held.get(req)?.();
  };

  const sendWrite = (reply: FastifyReply, r: WriteResult) =>
    r.ok ? { version: r.version } : reply.code(409).send({ error: 'CONFLICT', message: '伺服器上的版本比較新', current: r.current });

  // ---------- 拉變更 ----------
  app.get<{ Querystring: Record<string, unknown> }>('/api/sync/changes', { onRequest: guard(limits.syncRead) }, async (req, reply) => {
    const accountId = await accountOf(req);
    const since = req.query.since === undefined ? 0 : uint(req.query.since);
    const limit = req.query.limit === undefined ? CHANGES_DEFAULT_LIMIT : uint(req.query.limit);
    if (since === null || limit === null || limit < 1) throw new AppError(400, 'INVALID_REQUEST', 'since / limit 格式不正確');
    reply.header('Cache-Control', 'no-store');
    return db.exec((p) => SyncStore.changes(p, accountId, since, Math.min(limit, CHANGES_MAX_LIMIT)));
  });

  // ---------- 寫入一筆 ----------
  app.put<{ Body: unknown }>(
    '/api/sync/items/:collection/:id',
    { bodyLimit: ITEM_BODY_LIMIT, onRequest: guard(limits.syncWrite) },
    async (req, reply) => {
      const accountId = await accountOf(req);
      const { collection, id } = target(req);
      const body = req.body as { baseVersion?: unknown; data?: unknown } | undefined;
      const baseVersion = body?.baseVersion;
      const data = body?.data;
      if (!Number.isSafeInteger(baseVersion) || (baseVersion as number) < 0 || !data || typeof data !== 'object' || Array.isArray(data)) {
        throw new AppError(400, 'INVALID_REQUEST', '需要 { baseVersion: 整數, data: 物件 }');
      }
      const dataJson = JSON.stringify(data);
      // PostgreSQL 的 jsonb 不接受 \u0000
      if (dataJson.includes('\\u0000')) throw new AppError(400, 'INVALID_REQUEST', '內容含有不支援的字元');
      if (Buffer.byteLength(dataJson) > COLLECTION_RULES[collection].maxDataBytes) {
        throw new AppError(413, 'PAYLOAD_TOO_LARGE', '這個項目太大，無法同步');
      }
      const r = await db
        .tx((c) => SyncStore.putItem(c, { accountId, collection, id, baseVersion: baseVersion as number, dataJson, quotas }))
        .catch((err) => {
          // jsonb 不接受的內容（例如落單的 surrogate \ud83d）：是請求的問題，不是伺服器錯誤
          if (['22P02', '22P05', '22025'].includes((err as { code?: string }).code ?? '')) {
            throw new AppError(400, 'INVALID_REQUEST', '內容含有不支援的字元');
          }
          throw err;
        });
      return sendWrite(reply, r);
    },
  );

  // ---------- 刪除一筆（留下 tombstone） ----------
  app.delete<{ Querystring: Record<string, unknown> }>(
    '/api/sync/items/:collection/:id',
    { onRequest: guard(limits.syncWrite) },
    async (req, reply) => {
      const accountId = await accountOf(req);
      const { collection, id } = target(req);
      const baseVersion = uint(req.query.baseVersion);
      if (baseVersion === null) throw new AppError(400, 'INVALID_REQUEST', '需要 baseVersion');
      const r = await db.tx((c) => SyncStore.deleteItem(c, { accountId, collection, id, baseVersion }));
      if (!r) throw new AppError(404, 'NOT_FOUND', '找不到這個項目');
      return sendWrite(reply, r);
    },
  );

  // ---------- blob：自己的 scope，只有這裡接受 application/octet-stream ----------
  void app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: BLOB_BODY_LIMIT }, (_req, body, done) =>
      done(null, body),
    );
    scope.addHook('onResponse', releaseHeld);
    scope.addHook('onRequestAbort', releaseHeld);

    scope.put<{ Body: Buffer }>(
      '/api/sync/blobs/:collection/:id',
      {
        bodyLimit: BLOB_BODY_LIMIT,
        onRequest: async (req, reply) => {
          await guard(limits.syncBlob)(req);
          const { collection } = target(req, true);
          const len = Number(req.headers['content-length']);
          if (Number.isFinite(len) && len > COLLECTION_RULES[collection].maxBlobBytes) {
            throw new AppError(413, 'PAYLOAD_TOO_LARGE', '檔案太大，無法同步');
          }
          await hold(req, reply);
        },
      },
      async (req) => {
        const accountId = await accountOf(req);
        const { collection, id } = target(req, true);
        const bytes = req.body;
        if (!Buffer.isBuffer(bytes) || bytes.length === 0) throw new AppError(400, 'INVALID_REQUEST', '需要檔案內容');
        if (bytes.length > COLLECTION_RULES[collection].maxBlobBytes) throw new AppError(413, 'PAYLOAD_TOO_LARGE', '檔案太大，無法同步');
        // 伺服器自己算內容雜湊，與網頁用的同一個函式
        const hash = collection === 'song' ? songKey(bytes) : hashBytes(bytes);
        if (hash !== id) throw new AppError(400, 'HASH_MISMATCH', '檔案內容與 id 不符');
        const r = await db.tx((c) => SyncStore.putBlob(c, { accountId, collection, id, bytes, quotas }));
        if (!r) throw new AppError(404, 'NOT_FOUND', '請先同步這個項目的資料，再上傳檔案');
        return r;
      },
    );

    scope.get(
      '/api/sync/blobs/:collection/:id',
      {
        onRequest: async (req, reply) => {
          await guard(limits.syncBlob)(req);
          target(req, true);
          await hold(req, reply);
        },
      },
      async (req, reply) => {
        const accountId = await accountOf(req);
        const { collection, id } = target(req, true);
        const size = await db.exec((p) => SyncStore.blobSize(p, accountId, collection, id));
        if (size === null) throw new AppError(404, 'NOT_FOUND', '找不到這個檔案');
        async function* chunks() {
          for (let offset = 0; offset < size!; offset += BLOB_READ_CHUNK) {
            const b = await db.exec((p) => SyncStore.blobChunk(p, accountId, collection, id, offset, BLOB_READ_CHUNK));
            if (!b) throw new Error('BLOB_GONE');
            yield b;
          }
        }
        return reply
          .header('Content-Type', 'application/octet-stream')
          .header('Content-Length', String(size))
          .header('Cache-Control', 'private, no-store')
          .send(Readable.from(chunks()));
      },
    );
  });

  // ---------- 匯出（§5.1）：一行一行串流，不整份放進記憶體 ----------
  app.get('/api/account/export', { onRequest: guard(limits.syncRead) }, async (req, reply) => {
    const accountId = await accountOf(req);
    const day = new Date().toISOString().slice(0, 10);
    return reply
      .header('Content-Type', 'application/x-ndjson; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="arpeglow-export-${day}.ndjson"`)
      .header('Cache-Control', 'no-store')
      .send(Readable.from(exportLines(db, accountId, gate)));
  });
}
