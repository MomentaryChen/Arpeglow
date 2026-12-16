import type { Db } from '../db.js';
import { AccountStore } from '../account/store.js';
import type { Semaphore } from './semaphore.js';
import { SyncStore } from './store.js';

/**
 * GET /api/account/export（docs/account-sync-design.md §5.1、§7.6）：帳號的所有資料，一行一個 JSON（NDJSON）。
 *
 *   {"type":"account", …}                      第一行：帳號、身分、匯出時間
 *   {"type":"syncItem", …, "blob":"<base64>"}   每個同步項目（不含 tombstone）；沒有 blob 時 "blob":null
 *   {"type":"practicePlayer", …}                跟彈練習的練習人（屬於這個帳號的）
 *   {"type":"practiceSession", …}               練習人的每一次練習
 *
 * 記憶體：一次只讀一小批列；blob 分段讀、分段轉 base64 直接送出，一個 10 MB 的 TAB 檔也不會整個放進記憶體。
 * 讀 blob 時佔用 blob 閘門的一個名額（與上傳、下載共用）。不長時間佔用資料庫連線（每批各自一個查詢）。
 */

export const EXPORT_FORMAT = 1;
const ITEM_BATCH = 25;
const SESSION_BATCH = 500;
/** base64 每 3 bytes 一組：分段大小必須是 3 的倍數，接起來才會是一個合法的 base64 字串 */
export const BLOB_EXPORT_CHUNK = 3 * 256 * 1024;
const ZERO_UUID = '00000000-0000-0000-0000-000000000000';

const line = (o: unknown) => `${JSON.stringify(o)}\n`;

export async function* exportLines(db: Db, accountId: string, gate: Semaphore): AsyncGenerator<string> {
  const info = await db.exec((p) => AccountStore.accountInfo(p, accountId));
  const usage = await db.exec((p) => SyncStore.usageBytes(p, accountId));
  yield line({ type: 'account', format: EXPORT_FORMAT, exportedAt: new Date().toISOString(), account: info, usage: { bytes: usage } });

  // ---------- 同步項目：依 (collection, item_id) 分批 ----------
  let after = ['', ''];
  for (;;) {
    const rows = await db.exec(
      async (p) =>
        (
          await p.query(
            `SELECT collection, item_id, version, updated_at, data, COALESCE(octet_length(blob), 0) AS blob_size
               FROM sync_items
              WHERE account_id = $1 AND NOT deleted AND (collection, item_id) > ($2, $3)
              ORDER BY collection, item_id LIMIT $4`,
            [accountId, after[0], after[1], ITEM_BATCH],
          )
        ).rows,
    );
    if (!rows.length) break;
    for (const r of rows) {
      const head = JSON.stringify({
        type: 'syncItem',
        collection: r.collection,
        id: r.item_id,
        version: Number(r.version),
        updatedAt: (r.updated_at as Date).toISOString(),
        data: r.data,
      });
      const blobSize = Number(r.blob_size);
      if (!blobSize) {
        yield `${head.slice(0, -1)},"blob":null}\n`;
        continue;
      }
      yield `${head.slice(0, -1)},"blob":"`;
      yield* blobBase64(db, gate, accountId, r.collection, r.item_id, blobSize);
      yield '"}\n';
    }
    const last = rows[rows.length - 1];
    after = [last.collection, last.item_id];
  }

  // ---------- 跟彈練習 ----------
  const players = await db.exec(
    async (p) =>
      (
        await p.query(
          `SELECT id, nickname, created_at, last_practiced_at FROM practice_players WHERE account_id = $1 ORDER BY id`,
          [accountId],
        )
      ).rows,
  );
  for (const pl of players) {
    yield line({ type: 'practicePlayer', id: pl.id, nickname: pl.nickname, createdAt: pl.created_at, lastPracticedAt: pl.last_practiced_at });
  }
  let cursor = [ZERO_UUID, ZERO_UUID];
  for (;;) {
    const rows = await db.exec(
      async (p) =>
        (
          await p.query(
            `SELECT s.* FROM practice_sessions s JOIN practice_players pl ON pl.id = s.player_id
              WHERE pl.account_id = $1 AND (s.player_id, s.id) > ($2::uuid, $3::uuid)
              ORDER BY s.player_id, s.id LIMIT $4`,
            [accountId, cursor[0], cursor[1], SESSION_BATCH],
          )
        ).rows,
    );
    if (!rows.length) break;
    for (const s of rows) {
      const out: Record<string, unknown> = { type: 'practiceSession' };
      for (const [k, v] of Object.entries(s)) out[k.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase())] = v;
      yield line(out);
    }
    const last = rows[rows.length - 1];
    cursor = [last.player_id, last.id];
  }
}

/** 分段讀 blob 並轉成 base64；每一段都佔用 blob 閘門的一個名額，送出後才放掉 */
async function* blobBase64(db: Db, gate: Semaphore, accountId: string, collection: string, id: string, size: number): AsyncGenerator<string> {
  for (let offset = 0; offset < size; offset += BLOB_EXPORT_CHUNK) {
    let release: (() => void) | null = null;
    // 閘門滿了就一直等（匯出不急，不能中途回錯誤：回應已經開始送了）。
    // 隊伍滿時 acquire 立刻回 null：一定要真的睡一下，否則只跑 microtask 的迴圈會卡死整個程式
    while (!(release = await gate.acquire())) await new Promise((r) => setTimeout(r, 250));
    let piece: string;
    try {
      const chunk = await db.exec((p) => SyncStore.blobChunk(p, accountId, collection as never, id, offset, BLOB_EXPORT_CHUNK));
      // 讀到一半被刪掉：中斷匯出（回應已經開始，只能斷線）
      if (!chunk) throw new Error('EXPORT_ITEM_CHANGED');
      piece = chunk.toString('base64');
    } finally {
      release();
    }
    yield piece;
  }
}
