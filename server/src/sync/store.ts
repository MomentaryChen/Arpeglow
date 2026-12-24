import type pg from 'pg';
import { COLLECTION_RULES, type ChangesPage, type Collection, type RemoteItem } from '@arpeglow/midi-core/sync/types';
import type { Queryable } from '../auth.js';
import { AppError } from '../errors.js';

/**
 * 雲端同步的資料庫存取（docs/account-sync-design.md §4.2、§7）。
 *
 * - 每個寫入都在一個 transaction 裡，第一步一律鎖住帳號那一列（SELECT … FOR UPDATE），
 *   同一個帳號的寫入因此一個接一個：sync_seq 的順序就是 commit 的順序，用 cursor 拉不會漏掉項目
 * - 每次被接受的寫入：sync_seq + 1、sync_bytes + 差額，項目拿到新的 sync_seq 當 version（每筆 version 都不同）
 * - 不用 SELECT * / RETURNING *：blob 最大 10 MB，只有下載 blob 與匯出才讀 blob 欄位
 * - pg 把 bigint 回傳成字串，一律轉成 number
 */

/** tombstone 保留 400 天 */
export const TOMBSTONE_RETENTION_DAYS = 400;
/** /changes 一頁最多幾筆（預設 200） */
export const CHANGES_DEFAULT_LIMIT = 200;
export const CHANGES_MAX_LIMIT = 500;
/** /changes 一頁的 data 總量上限：曲子的 data 可以到 512 KB，200 筆會超過 heap，所以另外用 bytes 切頁（至少一筆） */
export const CHANGES_PAGE_BYTES = 4 * 1024 * 1024;

/** overflow 是 pruneOldest 的 collection 超過筆數時刪最舊的：依 data 裡的這個欄位（epoch ms）排序 */
const PRUNE_ORDER_FIELD: Partial<Record<Collection, string>> = {
  chordPractice: 'startedAt',
  history: 'openedAt',
  rhythmScore: 'at',
  waitScore: 'at',
  sectionMastery: 'at',
};

const num = (v: unknown) => Number(v ?? 0);

export interface Quotas {
  /** 每個帳號（SYNC_ACCOUNT_QUOTA_MB） */
  accountBytes: number;
  /** 全站（SYNC_TOTAL_QUOTA_MB），只擋 blob 上傳 */
  totalBytes: number;
}

export type WriteResult = { ok: true; version: number } | { ok: false; current: RemoteItem };

/** 選欄位：不含 blob 本身 */
const ITEM_COLUMNS = `collection, item_id, version, deleted, data, updated_at,
  (blob IS NOT NULL) AS has_blob, COALESCE(octet_length(blob), 0) AS blob_size, size`;

interface ItemRow {
  collection: Collection;
  item_id: string;
  version: string;
  deleted: boolean;
  data: unknown;
  updated_at: Date;
  has_blob: boolean;
  blob_size: number | string;
  size: number;
}

export function toRemoteItem(r: ItemRow): RemoteItem {
  return {
    collection: r.collection,
    id: r.item_id,
    version: num(r.version),
    deleted: r.deleted,
    updatedAt: r.updated_at.toISOString(),
    data: r.deleted ? null : (r.data as RemoteItem['data']),
    hasBlob: r.has_blob,
    blobSize: num(r.blob_size),
  };
}

/**
 * 伺服器沒有這一列（從沒建立過，或 tombstone 已經清掉）時 409 的 current：當成 version 0 的 tombstone。
 * 用戶端看到 deleted + version 0 就知道可以用 baseVersion 0 重新建立。
 */
export function missingItem(collection: Collection, id: string): RemoteItem {
  return { collection, id, version: 0, deleted: true, updatedAt: new Date().toISOString(), data: null, hasBlob: false, blobSize: 0 };
}

/** 鎖住帳號並讀目前的計數；帳號不存在（剛被刪除）或已停用就當成沒登入 */
async function lockAccount(c: pg.PoolClient, accountId: string): Promise<{ seq: number; bytes: number }> {
  const r = await c.query(`SELECT sync_seq, sync_bytes, closed_at FROM accounts WHERE id = $1 FOR UPDATE`, [accountId]);
  // 已停用（§10.1）也一樣：停用前就通過 session 檢查、還在排隊等鎖的寫入，不能把內容寫進已停用的帳號
  if (!r.rows[0] || r.rows[0].closed_at) throw new AppError(401, 'UNAUTHORIZED', '請先登入');
  return { seq: num(r.rows[0].sync_seq), bytes: num(r.rows[0].sync_bytes) };
}

async function getItem(q: Queryable, accountId: string, collection: Collection, id: string): Promise<ItemRow | null> {
  const r = await q.query(`SELECT ${ITEM_COLUMNS} FROM sync_items WHERE account_id = $1 AND collection = $2 AND item_id = $3`, [
    accountId,
    collection,
    id,
  ]);
  return (r.rows[0] as ItemRow | undefined) ?? null;
}

/** 下一個 version（同時調整 sync_bytes） */
async function bump(c: pg.PoolClient, accountId: string, delta: number): Promise<number> {
  const r = await c.query(`UPDATE accounts SET sync_seq = sync_seq + 1, sync_bytes = sync_bytes + $2 WHERE id = $1 RETURNING sync_seq`, [
    accountId,
    delta,
  ]);
  return num(r.rows[0].sync_seq);
}

/** §7.2：stored = baseVersion；不存在且 baseVersion = 0；tombstone 且 baseVersion = 0（復活） */
export function writeAccepted(existing: { version: number; deleted: boolean } | null, baseVersion: number): boolean {
  if (!existing) return baseVersion === 0;
  if (existing.version === baseVersion) return true;
  return existing.deleted && baseVersion === 0;
}

/**
 * 這一筆被管理者依權利人通知下架過（sync_takedowns，docs/account-sync-design.md §10.1）：不論 baseVersion 一律拒絕，
 * 舊裝置在 adoption 時才不會用 baseVersion 0 把它默默傳回來。451 不是 401 / 409 / 429，引擎會把它停放（parked）。
 */
async function assertNotTakenDown(q: Queryable, accountId: string, collection: Collection, id: string) {
  const r = await q.query(`SELECT 1 FROM sync_takedowns WHERE account_id = $1 AND collection = $2 AND item_id = $3`, [accountId, collection, id]);
  if (r.rows[0]) throw new AppError(451, 'TAKEN_DOWN', '這個項目已依權利人通知從雲端移除，不能再同步');
}

function assertAccountQuota(current: number, delta: number, q: Quotas) {
  if (delta > 0 && current + delta > q.accountBytes) {
    throw new AppError(413, 'QUOTA_EXCEEDED', '雲端空間已滿，請刪除一些曲子或檔案');
  }
}

export const SyncStore = {
  /**
   * PUT /api/sync/items/:collection/:id。dataJson 是伺服器自己序列化的 data（大小以它計算）。
   * blob collection 的 meta 更新保留已上傳的 blob；從 tombstone 復活的項目沒有 blob，要重新上傳。
   */
  async putItem(
    c: pg.PoolClient,
    p: { accountId: string; collection: Collection; id: string; baseVersion: number; dataJson: string; quotas: Quotas },
  ): Promise<WriteResult> {
    const { accountId, collection, id } = p;
    const rule = COLLECTION_RULES[collection];
    const acc = await lockAccount(c, accountId);
    await assertNotTakenDown(c, accountId, collection, id);
    const existing = await getItem(c, accountId, collection, id);
    const cur = existing && { version: num(existing.version), deleted: existing.deleted };
    // 只能新增或刪除的 collection：已存在的項目再送一次 baseVersion 0（回應遺失後重送）不算衝突，原樣回目前的 version
    if (cur && !cur.deleted && p.baseVersion === 0 && rule.mutability === 'createDelete') return { ok: true, version: cur.version };
    if (!writeAccepted(cur, p.baseVersion)) return { ok: false, current: existing ? toRemoteItem(existing) : missingItem(collection, id) };

    const live = existing && !existing.deleted;
    const blobBytes = live ? num(existing.blob_size) : 0;
    const size = Buffer.byteLength(p.dataJson) + blobBytes;
    const delta = size - (existing?.size ?? 0);

    // 新增一筆（不存在或從 tombstone 復活）才檢查筆數
    if (!live && rule.overflow === 'refuse') {
      const n = await c.query(`SELECT count(*)::int AS n FROM sync_items WHERE account_id = $1 AND collection = $2 AND NOT deleted`, [
        accountId,
        collection,
      ]);
      if (n.rows[0].n >= rule.maxItems) {
        throw new AppError(413, 'TOO_MANY_ITEMS', `這一類最多同步 ${rule.maxItems} 筆`);
      }
    }
    assertAccountQuota(acc.bytes, delta, p.quotas);

    const version = await bump(c, accountId, delta);
    await c.query(
      `INSERT INTO sync_items (account_id, collection, item_id, version, deleted, data, blob, size, updated_at)
       VALUES ($1, $2, $3, $4, false, $5::jsonb, NULL, $6, now())
       ON CONFLICT (account_id, collection, item_id) DO UPDATE
         SET version = EXCLUDED.version, deleted = false, data = EXCLUDED.data,
             blob = CASE WHEN sync_items.deleted THEN NULL ELSE sync_items.blob END,
             size = EXCLUDED.size, updated_at = now()`,
      [accountId, collection, id, version, p.dataJson, size],
    );
    if (!live && rule.overflow === 'pruneOldest') await pruneOldest(c, accountId, collection, rule.maxItems);
    return { ok: true, version };
  },

  /**
   * DELETE /api/sync/items/:collection/:id?baseVersion=n。
   * 已經是 tombstone：不論 baseVersion 都回 200 與 tombstone 的 version（重送不會出錯）。
   * 不存在：null（路由回 404）。
   */
  async deleteItem(
    c: pg.PoolClient,
    p: { accountId: string; collection: Collection; id: string; baseVersion: number },
  ): Promise<WriteResult | null> {
    await lockAccount(c, p.accountId);
    const existing = await getItem(c, p.accountId, p.collection, p.id);
    if (!existing) return null;
    if (existing.deleted) return { ok: true, version: num(existing.version) };
    if (num(existing.version) !== p.baseVersion) return { ok: false, current: toRemoteItem(existing) };
    const version = await tombstone(c, p.accountId, p.collection, p.id, existing.size);
    return { ok: true, version };
  },

  /**
   * PUT /api/sync/blobs/:collection/:id（雜湊已由路由檢查）。meta 要先寫：
   *   - 沒有這筆或是 tombstone → null（路由回 404）
   *   - 已經有 blob → 不動，回目前的 version（內容由雜湊決定，一樣的 id 就是一樣的內容）
   *   - 其他 → 存 blob、version + 1（pull 才看得到 hasBlob）
   */
  async putBlob(
    c: pg.PoolClient,
    p: { accountId: string; collection: Collection; id: string; bytes: Buffer; quotas: Quotas },
  ): Promise<{ version: number } | null> {
    const acc = await lockAccount(c, p.accountId);
    await assertNotTakenDown(c, p.accountId, p.collection, p.id);
    const existing = await getItem(c, p.accountId, p.collection, p.id);
    if (!existing || existing.deleted) return null;
    if (existing.has_blob) return { version: num(existing.version) };
    const delta = p.bytes.length;
    assertAccountQuota(acc.bytes, delta, p.quotas);
    // 全站上限只擋 blob 上傳（metadata 照常）。加總所有帳號：帳號數不多，直接算
    const total = await c.query(`SELECT COALESCE(sum(sync_bytes), 0) AS n FROM accounts`);
    if (num(total.rows[0].n) + delta > p.quotas.totalBytes) {
      throw new AppError(507, 'STORAGE_FULL', '伺服器的雲端空間已滿，暫時無法上傳檔案');
    }
    const version = await bump(c, p.accountId, delta);
    await c.query(
      `UPDATE sync_items SET blob = $4, size = size + $5, version = $6, updated_at = now()
        WHERE account_id = $1 AND collection = $2 AND item_id = $3`,
      [p.accountId, p.collection, p.id, p.bytes, delta, version],
    );
    return { version };
  },

  /**
   * GET /api/sync/changes。resync：
   *   - 0 < since < sync_purged_seq：裝置沒看過的 tombstone 已經被清掉
   *   - since > sync_seq：cursor 比伺服器還新（例如資料庫從備份還原）
   * 兩種都回空的一頁、cursor 0，用戶端丟掉 cursor 從 0 重拉（since = 0 永遠不會 resync，不會無限迴圈）。
   */
  async changes(q: Queryable, accountId: string, since: number, limit: number): Promise<ChangesPage> {
    const a = await q.query(`SELECT sync_seq, sync_purged_seq FROM accounts WHERE id = $1`, [accountId]);
    if (!a.rows[0]) throw new AppError(401, 'UNAUTHORIZED', '請先登入');
    const seq = num(a.rows[0].sync_seq);
    const purged = num(a.rows[0].sync_purged_seq);
    if ((since > 0 && since < purged) || since > seq) return { items: [], cursor: 0, more: false, resync: true };

    // 先只讀 version 與 data 大小決定這一頁到哪裡，再讀內容（不會一次讀進幾百個大項目）
    const sizes = await q.query(
      `SELECT version, size - COALESCE(octet_length(blob), 0) AS data_bytes
         FROM sync_items WHERE account_id = $1 AND version > $2 ORDER BY version LIMIT $3`,
      [accountId, since, limit + 1],
    );
    if (!sizes.rows.length) return { items: [], cursor: since, more: false, resync: false };
    let taken = 0;
    let bytes = 0;
    for (const r of sizes.rows) {
      if (taken >= limit || (taken > 0 && bytes + num(r.data_bytes) > CHANGES_PAGE_BYTES)) break;
      bytes += num(r.data_bytes);
      taken++;
    }
    const cursor = num(sizes.rows[taken - 1].version);
    const rows = await q.query(
      `SELECT ${ITEM_COLUMNS} FROM sync_items WHERE account_id = $1 AND version > $2 AND version <= $3 ORDER BY version`,
      [accountId, since, cursor],
    );
    return { items: rows.rows.map((r) => toRemoteItem(r as ItemRow)), cursor, more: sizes.rows.length > taken, resync: false };
  },

  /** blob 的大小；沒有這筆、是 tombstone 或還沒上傳 blob → null */
  async blobSize(q: Queryable, accountId: string, collection: Collection, id: string): Promise<number | null> {
    const r = await q.query(
      `SELECT octet_length(blob) AS n FROM sync_items
        WHERE account_id = $1 AND collection = $2 AND item_id = $3 AND NOT deleted AND blob IS NOT NULL`,
      [accountId, collection, id],
    );
    return r.rows[0] ? num(r.rows[0].n) : null;
  },

  /** 分段讀 blob（offset 從 0 開始）；項目在讀的途中被刪掉回 null */
  async blobChunk(q: Queryable, accountId: string, collection: Collection, id: string, offset: number, length: number): Promise<Buffer | null> {
    const r = await q.query(
      `SELECT substring(blob FROM $4 FOR $5) AS b FROM sync_items
        WHERE account_id = $1 AND collection = $2 AND item_id = $3 AND NOT deleted AND blob IS NOT NULL`,
      [accountId, collection, id, offset + 1, length],
    );
    return (r.rows[0]?.b as Buffer | undefined) ?? null;
  },

  /** /api/account/me 的 usage.bytes */
  async usageBytes(q: Queryable, accountId: string): Promise<number> {
    const r = await q.query(`SELECT sync_bytes FROM accounts WHERE id = $1`, [accountId]);
    return num(r.rows[0]?.sync_bytes);
  },

  /**
   * 每日清理：刪掉超過 400 天的 tombstone，並把每個帳號刪掉的最大 version 記進 sync_purged_seq（同一個語句，不會只做一半）。
   * olderThanDays 讓測試可以只清自己的資料（配合把 updated_at 往回改）。
   */
  async purgeTombstones(q: Queryable, olderThanDays = TOMBSTONE_RETENTION_DAYS, accountId?: string): Promise<number> {
    const r = await q.query(
      `WITH del AS (
         DELETE FROM sync_items
          WHERE deleted AND updated_at < now() - $1 * interval '1 day' AND ($2::uuid IS NULL OR account_id = $2)
          RETURNING account_id, version
       ), m AS (SELECT account_id, max(version) AS v, count(*)::int AS n FROM del GROUP BY account_id)
       UPDATE accounts a SET sync_purged_seq = GREATEST(a.sync_purged_seq, m.v) FROM m WHERE a.id = m.account_id
       RETURNING m.n`,
      [olderThanDays, accountId ?? null],
    );
    return r.rows.reduce((s, row) => s + Number(row.n), 0);
  },
};

/** 把一筆變成 tombstone（data、blob 清掉，size 歸零），回傳新的 version。管理者下架（account/takedown.ts）也用這個 */
export async function tombstone(c: pg.PoolClient, accountId: string, collection: Collection, id: string, oldSize: number): Promise<number> {
  const version = await bump(c, accountId, -oldSize);
  await c.query(
    `UPDATE sync_items SET deleted = true, data = NULL, blob = NULL, size = 0, version = $4, updated_at = now()
      WHERE account_id = $1 AND collection = $2 AND item_id = $3`,
    [accountId, collection, id, version],
  );
  return version;
}

/**
 * overflow 是 pruneOldest 的 collection 超過上限：把最舊的變成 tombstone（各自拿新的 version，其他裝置也會刪掉）。
 * 剛寫入的那筆也一起比較：如果它本身就是最舊的，它會立刻變成 tombstone（保留的一定是最新的 maxItems 筆）。
 */
async function pruneOldest(c: pg.PoolClient, accountId: string, collection: Collection, maxItems: number) {
  const field = PRUNE_ORDER_FIELD[collection] ?? '';
  const old = await c.query(
    `SELECT item_id, size FROM sync_items
      WHERE account_id = $1 AND collection = $2 AND NOT deleted
      ORDER BY CASE WHEN jsonb_typeof(data -> $3) = 'number' THEN (data ->> $3)::float8 END ASC NULLS FIRST, updated_at, item_id
      LIMIT GREATEST((SELECT count(*) FROM sync_items WHERE account_id = $1 AND collection = $2 AND NOT deleted) - $4, 0)`,
    [accountId, collection, field, maxItems],
  );
  for (const r of old.rows) await tombstone(c, accountId, collection, r.item_id, r.size);
}
