import type { Db } from './db.js';
import type { Queryable } from './auth.js';

/**
 * 管理後台稽核紀錄（admin_audit）
 * - 寫入一律 await；呼叫端在修改資料的同一個 transaction 裡寫，失敗就回 500，不能默默略過
 * - detail 絕不放密碼、TOTP code、secret、token
 * - ip 只有已登入的管理者操作才記；未登入者的失敗登入只記嘗試的帳號（前綴 '?'）
 */

export type AuditInput = {
  actor: string;
  action: string;
  target?: string | null;
  detail?: unknown;
  ok?: boolean;
  ip?: string | null;
};

export type AuditEntry = {
  id: number;
  createdAt: string;
  actor: string;
  action: string;
  target: string | null;
  detail: unknown;
  ok: boolean;
  ip: string | null;
};

export async function writeAudit(q: Queryable, e: AuditInput): Promise<void> {
  await q.query(`INSERT INTO admin_audit (actor, action, target, detail, ok, ip) VALUES ($1, $2, $3, $4, $5, $6)`, [
    e.actor.slice(0, 100),
    e.action,
    e.target ?? null,
    e.detail === undefined ? null : JSON.stringify(e.detail),
    e.ok ?? true,
    e.ip ?? null,
  ]);
}

/** 失敗登入的 actor：嘗試的帳號名稱（截斷 64 字）加 '?' 前綴 */
export const failedActor = (username: unknown) => '?' + (typeof username === 'string' ? username.slice(0, 64) : '');

export class Audit {
  constructor(
    private db: Db,
    private retentionDays: number,
  ) {}

  write(e: AuditInput): Promise<void> {
    return this.db.exec((p) => writeAudit(p, e));
  }

  async list(f: { limit?: number; before?: number; actor?: string; action?: string; target?: string }) {
    const limit = Math.max(1, Math.min(200, Math.floor(f.limit ?? 50)));
    const where: string[] = [];
    const args: unknown[] = [];
    const add = (sql: string, v: unknown) => {
      args.push(v);
      where.push(sql.replace('?', `$${args.length}`));
    };
    if (f.before !== undefined) add('id < ?', f.before);
    if (f.actor) add('actor = ?', f.actor);
    if (f.action) add('action = ?', f.action);
    if (f.target) add('target = ?', f.target);
    args.push(limit + 1);
    const rows = await this.db.exec(
      async (p) =>
        (
          await p.query(
            `SELECT id::float8 AS id, created_at, actor, action, target, detail, ok, ip FROM admin_audit
             ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT $${args.length}`,
            args,
          )
        ).rows,
    );
    const more = rows.length > limit;
    const items: AuditEntry[] = rows.slice(0, limit).map((r) => ({
      id: r.id,
      createdAt: r.created_at.toISOString(),
      actor: r.actor,
      action: r.action,
      target: r.target,
      detail: r.detail,
      ok: r.ok,
      ip: r.ip,
    }));
    return { items, nextBefore: more ? items[items.length - 1].id : null };
  }

  /** 刪除超過保存期限的稽核紀錄 */
  async cleanup(q: Queryable): Promise<number> {
    const r = await q.query(`DELETE FROM admin_audit WHERE created_at < now() - $1 * interval '1 day'`, [this.retentionDays]);
    return r.rowCount ?? 0;
  }
}
