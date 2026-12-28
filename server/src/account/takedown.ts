import type pg from 'pg';
import type { Collection } from '@arpeglow/midi-core/sync/types';
import type { Queryable } from '../auth.js';
import { AppError } from '../errors.js';
import { tombstone } from '../sync/store.js';

/**
 * 下架通知與停用帳號的資料庫存取（docs/account-sync-design.md §10.1，migration 010）。
 *
 * - 帳號只有 openid、沒有 e-mail：營運者通知使用者只能靠站內通知 account_notices
 * - 管理者只看得到「可能侵權的內容」那幾類的 metadata（類別、id、標題 / 檔名、大小、更新時間），
 *   絕不讀 data 或 blob 本身；瀏覽紀錄、和弦練習紀錄不是託管的內容，不列出也不能下架
 * - 下架：項目變成 tombstone（新的 version，其他裝置 pull 到就刪掉），並記進 sync_takedowns，之後不論 baseVersion 都拒絕寫入
 * - 停用帳號：保留 accounts 那一列與登入身分（擋住同一個 provider + sub 再登入），刪掉 session、同步資料與練習人
 */

/** 管理者可以列出與下架的 collection（託管的內容）。history、chordPractice 不是作品，不給管理者看 */
export const TAKEDOWN_COLLECTIONS = ['chordSheet', 'song', 'tabFile'] as const satisfies readonly Collection[];
export type TakedownCollection = (typeof TAKEDOWN_COLLECTIONS)[number];
export const isTakedownCollection = (c: unknown): c is TakedownCollection => (TAKEDOWN_COLLECTIONS as readonly unknown[]).includes(c);

export const NOTICE_KINDS = ['takedown', 'takedown_lifted', 'account_closed'] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

/** 原因（通知內文）上限 */
export const NOTICE_BODY_MAX = 1000;
/** 一次最多下架幾筆 */
export const TAKEDOWN_MAX_ITEMS = 100;
/** 使用者的通知清單最多回幾筆（新的在前） */
export const NOTICES_LIST_LIMIT = 100;
/** 標題快照的長度上限 */
const TITLE_MAX = 200;

export interface NoticeRef {
  collection: string;
  id: string;
  title: string | null;
}

export interface Notice {
  id: number;
  kind: NoticeKind;
  body: string;
  refs: NoticeRef[];
  createdAt: string;
  readAt: string | null;
}

export interface AdminItemMeta {
  collection: TakedownCollection;
  id: string;
  title: string | null;
  size: number;
  updatedAt: string;
}

export interface AdminTakedown {
  collection: string;
  id: string;
  title: string | null;
  createdAt: string;
  noticeId: number | null;
}

export interface AdminAccountView {
  account: {
    id: string;
    createdAt: string;
    lastSeenAt: string;
    closedAt: string | null;
    closedReason: string | null;
    identities: Array<{ provider: string; createdAt: string }>;
    usageBytes: number;
  };
  items: AdminItemMeta[];
  takedowns: AdminTakedown[];
  notices: Notice[];
}

const num = (v: unknown) => Number(v ?? 0);
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/** 標題：和弦譜用 title，曲子與 TAB 檔用 name（在 SQL 裡取，不把整份 data 讀出來） */
const TITLE_SQL = `left(COALESCE(data ->> 'title', data ->> 'name'), ${TITLE_MAX})`;

function toNotice(r: { id: unknown; kind: NoticeKind; body: string; refs: unknown; created_at: Date; read_at: Date | null }): Notice {
  return {
    id: num(r.id),
    kind: r.kind,
    body: r.body,
    refs: Array.isArray(r.refs) ? (r.refs as NoticeRef[]) : [],
    createdAt: r.created_at.toISOString(),
    readAt: iso(r.read_at),
  };
}

async function insertNotice(q: Queryable, accountId: string, kind: NoticeKind, body: string, refs: NoticeRef[]): Promise<number> {
  const r = await q.query(`INSERT INTO account_notices (account_id, kind, body, refs) VALUES ($1, $2, $3, $4::jsonb) RETURNING id`, [
    accountId,
    kind,
    body,
    JSON.stringify(refs),
  ]);
  return num(r.rows[0].id);
}

/** 鎖住帳號；不存在 404，已停用 409（停用後就沒有東西可下架） */
async function lockOpenAccount(c: pg.PoolClient, accountId: string) {
  const r = await c.query(`SELECT closed_at FROM accounts WHERE id = $1 FOR UPDATE`, [accountId]);
  if (!r.rows[0]) throw new AppError(404, 'ACCOUNT_NOT_FOUND', '找不到這個帳號');
  if (r.rows[0].closed_at) throw new AppError(409, 'ACCOUNT_CLOSED', '這個帳號已經停用');
}

export const TakedownStore = {
  // ---------- 使用者 ----------

  async listNotices(q: Queryable, accountId: string): Promise<{ items: Notice[]; unread: number }> {
    const r = await q.query(
      `SELECT id, kind, body, refs, created_at, read_at FROM account_notices WHERE account_id = $1 ORDER BY id DESC LIMIT $2`,
      [accountId, NOTICES_LIST_LIMIT],
    );
    return { items: r.rows.map(toNotice), unread: await TakedownStore.unreadCount(q, accountId) };
  },

  async unreadCount(q: Queryable, accountId: string): Promise<number> {
    const r = await q.query(`SELECT count(*)::int AS n FROM account_notices WHERE account_id = $1 AND read_at IS NULL`, [accountId]);
    return num(r.rows[0]?.n);
  },

  /** 標成已讀；只看自己的（account_id 也要對）。找不到回 false */
  async markRead(q: Queryable, accountId: string, id: number): Promise<boolean> {
    const r = await q.query(
      `UPDATE account_notices SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND account_id = $2 RETURNING id`,
      [id, accountId],
    );
    return (r.rowCount ?? 0) > 0;
  },

  // ---------- 管理者 ----------

  /** 依帳號 id 查（只有 metadata）；帳號不存在回 null */
  async adminView(q: Queryable, accountId: string): Promise<AdminAccountView | null> {
    const a = await q.query(`SELECT id, created_at, last_seen_at, closed_at, closed_reason, sync_bytes FROM accounts WHERE id = $1`, [
      accountId,
    ]);
    const row = a.rows[0];
    if (!row) return null;
    const ids = await q.query(`SELECT provider, created_at FROM account_identities WHERE account_id = $1 ORDER BY created_at, provider`, [
      accountId,
    ]);
    // 絕不 SELECT data / blob：只取標題與大小
    const items = await q.query(
      `SELECT collection, item_id, ${TITLE_SQL} AS title, size, updated_at FROM sync_items
        WHERE account_id = $1 AND NOT deleted AND collection = ANY($2::text[])
        ORDER BY collection, updated_at DESC, item_id`,
      [accountId, TAKEDOWN_COLLECTIONS],
    );
    const takedowns = await q.query(
      `SELECT collection, item_id, title, notice_id, created_at FROM sync_takedowns WHERE account_id = $1 ORDER BY created_at DESC, item_id`,
      [accountId],
    );
    const notices = await q.query(
      `SELECT id, kind, body, refs, created_at, read_at FROM account_notices WHERE account_id = $1 ORDER BY id DESC LIMIT $2`,
      [accountId, NOTICES_LIST_LIMIT],
    );
    return {
      account: {
        id: row.id,
        createdAt: row.created_at.toISOString(),
        lastSeenAt: row.last_seen_at.toISOString(),
        closedAt: iso(row.closed_at),
        closedReason: row.closed_reason,
        identities: ids.rows.map((r) => ({ provider: r.provider, createdAt: (r.created_at as Date).toISOString() })),
        usageBytes: num(row.sync_bytes),
      },
      items: items.rows.map((r) => ({
        collection: r.collection,
        id: r.item_id,
        title: r.title,
        size: num(r.size),
        updatedAt: (r.updated_at as Date).toISOString(),
      })),
      takedowns: takedowns.rows.map((r) => ({
        collection: r.collection,
        id: r.item_id,
        title: r.title,
        createdAt: (r.created_at as Date).toISOString(),
        noticeId: r.notice_id === null ? null : num(r.notice_id),
      })),
      notices: notices.rows.map(toNotice),
    };
  },

  /**
   * 下架幾筆（同一個 transaction）：先記下標題（tombstone 會清掉 data），再變成 tombstone（不管 baseVersion，sync_bytes 跟著調整），
   * 記進 sync_takedowns，最後寫一則 takedown 通知。任何一筆在伺服器上完全沒有（從沒同步過）就整批 404。
   * 已經是 tombstone 的（使用者自己刪了）照樣記下來，擋住之後再傳上來。
   */
  async takedown(
    c: pg.PoolClient,
    p: { accountId: string; items: Array<{ collection: TakedownCollection; id: string }>; reason: string },
  ): Promise<{ noticeId: number; refs: NoticeRef[]; removed: number }> {
    // 和同步寫入一樣先鎖帳號那一列：version 的順序就是 commit 的順序
    await lockOpenAccount(c, p.accountId);
    const refs: NoticeRef[] = [];
    let removed = 0;
    const missing: string[] = [];
    const rows: Array<{ collection: TakedownCollection; id: string; title: string | null; deleted: boolean; size: number }> = [];
    for (const it of p.items) {
      const r = await c.query(
        `SELECT ${TITLE_SQL} AS title, deleted, size FROM sync_items WHERE account_id = $1 AND collection = $2 AND item_id = $3`,
        [p.accountId, it.collection, it.id],
      );
      if (!r.rows[0]) {
        // tombstone 已經被清掉、但之前下架過：沿用當時的標題
        const prev = await c.query(`SELECT title FROM sync_takedowns WHERE account_id = $1 AND collection = $2 AND item_id = $3`, [
          p.accountId,
          it.collection,
          it.id,
        ]);
        if (!prev.rows[0]) missing.push(`${it.collection}/${it.id}`);
        else rows.push({ ...it, title: prev.rows[0].title, deleted: true, size: 0 });
        continue;
      }
      rows.push({ ...it, title: r.rows[0].title, deleted: r.rows[0].deleted, size: num(r.rows[0].size) });
    }
    if (missing.length) {
      const items = missing.slice(0, 5).join(', ');
      throw new AppError(404, 'ITEM_NOT_FOUND', `找不到這些項目：${items}`, { params: { items } });
    }

    for (const r of rows) {
      if (!r.deleted) {
        await tombstone(c, p.accountId, r.collection, r.id, r.size);
        removed++;
      }
      refs.push({ collection: r.collection, id: r.id, title: r.title });
    }
    const noticeId = await insertNotice(c, p.accountId, 'takedown', p.reason, refs);
    for (const r of rows) {
      await c.query(
        `INSERT INTO sync_takedowns (account_id, collection, item_id, title, notice_id) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (account_id, collection, item_id) DO UPDATE SET notice_id = EXCLUDED.notice_id, title = COALESCE(EXCLUDED.title, sync_takedowns.title)`,
        [p.accountId, r.collection, r.id, r.title, noticeId],
      );
    }
    return { noticeId, refs, removed };
  },

  /**
   * 解除下架（例如使用者提出反通知、權利人沒有起訴）：刪掉 sync_takedowns 那一列並通知使用者。
   * 伺服器上的內容已經刪了，不會自己回來；使用者裝置上停放的項目下次載入頁面會重新上傳。找不到回 null
   */
  async lift(c: pg.PoolClient, p: { accountId: string; collection: string; id: string; reason: string }): Promise<{ noticeId: number } | null> {
    await lockOpenAccount(c, p.accountId);
    const r = await c.query(`DELETE FROM sync_takedowns WHERE account_id = $1 AND collection = $2 AND item_id = $3 RETURNING title`, [
      p.accountId,
      p.collection,
      p.id,
    ]);
    if (!r.rows[0]) return null;
    const noticeId = await insertNotice(c, p.accountId, 'takedown_lifted', p.reason, [{ collection: p.collection, id: p.id, title: r.rows[0].title }]);
    return { noticeId };
  },

  /**
   * 停用帳號（重複侵權）：保留帳號那一列與登入身分（同一個 provider + sub 不能再登入），
   * 刪掉 session、進行中的連結流程、同步項目（包含 tombstone）與帳號的練習人，sync_bytes 歸零（全站上限加總這一欄）。
   * 寫一則 account_closed 通知當紀錄；使用者看不到（session 已刪），他再登入時會看到 ACCOUNT_CLOSED 的說明。
   */
  async close(c: pg.PoolClient, p: { accountId: string; reason: string }): Promise<{ closedAt: string; removedItems: number }> {
    await lockOpenAccount(c, p.accountId);
    const items = await c.query(`DELETE FROM sync_items WHERE account_id = $1`, [p.accountId]);
    await c.query(`DELETE FROM account_sessions WHERE account_id = $1`, [p.accountId]);
    await c.query(`DELETE FROM account_login_flows WHERE link_account_id = $1`, [p.accountId]);
    await c.query(`DELETE FROM practice_players WHERE account_id = $1`, [p.accountId]);
    const r = await c.query(
      `UPDATE accounts SET closed_at = now(), closed_reason = $2, sync_bytes = 0 WHERE id = $1 RETURNING closed_at`,
      [p.accountId, p.reason],
    );
    await insertNotice(c, p.accountId, 'account_closed', p.reason, []);
    return { closedAt: (r.rows[0].closed_at as Date).toISOString(), removedItems: items.rowCount ?? 0 };
  },
};
