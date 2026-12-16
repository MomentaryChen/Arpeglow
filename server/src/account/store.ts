import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { Queryable } from '../auth.js';

/**
 * 帳號、身分、session、登入流程的資料庫存取（docs/account-sync-design.md §4.1、§5.6）。
 * - session token：32 bytes 隨機值，cookie 放原文，資料庫只存 SHA-256（bytea）
 * - 期限一律用資料庫的 now() 判斷（測試可以直接把時間往回改）
 * - 不存 IP、不存 User-Agent
 */

/** 閒置 90 天失效 */
export const ACCOUNT_SESSION_IDLE_MS = 90 * 86400_000;
/** 建立後 1 年絕對失效 */
export const ACCOUNT_SESSION_ABSOLUTE_MS = 365 * 86400_000;
/** last_seen_at 最多每小時寫一次 */
export const ACCOUNT_SESSION_TOUCH_MS = 3600_000;
/** 登入流程 10 分鐘內有效 */
export const LOGIN_FLOW_TTL_MS = 10 * 60_000;

export const newSessionToken = () => randomBytes(32).toString('base64url');
export const tokenHash = (token: string) => createHash('sha256').update(token).digest();

export interface LoginFlow {
  id: string;
  provider: string;
  state: string;
  nonce: string;
  pkceVerifier: string;
  returnTo: string | null;
  linkAccountId: string | null;
  /** 是否已超過 10 分鐘（資料庫判斷） */
  expired: boolean;
}

export interface AccountInfo {
  id: string;
  createdAt: string;
  identities: Array<{ provider: string; createdAt: string }>;
}

export const AccountStore = {
  async createFlow(
    q: Queryable,
    f: { provider: string; state: string; nonce: string; pkceVerifier: string; returnTo: string; linkAccountId?: string | null },
  ): Promise<string> {
    const id = randomUUID();
    await q.query(
      `INSERT INTO account_login_flows (id, provider, state, nonce, pkce_verifier, return_to, link_account_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, f.provider, f.state, f.nonce, f.pkceVerifier, f.returnTo, f.linkAccountId ?? null],
    );
    return id;
  },

  /** 一次性：刪除並回傳；不存在回 null。過期的也刪掉，回傳 expired = true 讓呼叫端拒絕 */
  async takeFlow(q: Queryable, id: string): Promise<LoginFlow | null> {
    const r = await q.query(
      `DELETE FROM account_login_flows WHERE id = $1
       RETURNING id, provider, state, nonce, pkce_verifier, return_to, link_account_id,
                 created_at <= now() - $2 * interval '1 millisecond' AS expired`,
      [id, LOGIN_FLOW_TTL_MS],
    );
    const row = r.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      provider: row.provider,
      state: row.state,
      nonce: row.nonce,
      pkceVerifier: row.pkce_verifier,
      returnTo: row.return_to,
      linkAccountId: row.link_account_id,
      expired: row.expired,
    };
  },

  /**
   * 找 (provider, subject) 的帳號；沒有就建立帳號與身分（同一個 transaction 內呼叫）。
   * 兩個請求同時第一次登入時：身分用 ON CONFLICT DO NOTHING，輸的那邊刪掉剛建立的空帳號、改用已存在的。
   */
  async findOrCreateAccount(c: pg.PoolClient, provider: string, subject: string, tenant: string | null): Promise<{ accountId: string; created: boolean }> {
    const found = await c.query(
      `UPDATE account_identities SET last_used_at = now(), tenant = COALESCE($3, tenant)
        WHERE provider = $1 AND subject = $2 RETURNING account_id`,
      [provider, subject, tenant],
    );
    if (found.rows[0]) return { accountId: found.rows[0].account_id, created: false };
    const accountId = randomUUID();
    await c.query(`INSERT INTO accounts (id) VALUES ($1)`, [accountId]);
    const ins = await c.query(
      `INSERT INTO account_identities (account_id, provider, subject, tenant) VALUES ($1, $2, $3, $4)
       ON CONFLICT (provider, subject) DO NOTHING RETURNING account_id`,
      [accountId, provider, subject, tenant],
    );
    if (ins.rows[0]) return { accountId, created: true };
    await c.query(`DELETE FROM accounts WHERE id = $1`, [accountId]);
    const again = await c.query(`SELECT account_id FROM account_identities WHERE provider = $1 AND subject = $2`, [provider, subject]);
    if (!again.rows[0]) throw new Error('IDENTITY_RACE');
    return { accountId: again.rows[0].account_id, created: false };
  },

  /** 帳號已被停用（重複侵權，§10.1）：同一個登入身分不能再登入 */
  async isClosed(q: Queryable, accountId: string): Promise<boolean> {
    const r = await q.query(`SELECT closed_at IS NOT NULL AS closed FROM accounts WHERE id = $1`, [accountId]);
    return Boolean(r.rows[0]?.closed);
  },

  async createSession(q: Queryable, accountId: string, client = 'web'): Promise<string> {
    const token = newSessionToken();
    await q.query(
      `INSERT INTO account_sessions (token_hash, account_id, client, expires_at)
       VALUES ($1, $2, $3, now() + $4 * interval '1 millisecond')`,
      [tokenHash(token), accountId, client, ACCOUNT_SESSION_ABSOLUTE_MS],
    );
    await q.query(`UPDATE accounts SET last_seen_at = now() WHERE id = $1`, [accountId]);
    return token;
  },

  /** 有效的 session（未過絕對期限、未閒置 90 天、帳號沒被停用）→ 帳號 id；last_seen_at 每小時最多寫一次 */
  async resolveSession(q: Queryable, token: string): Promise<{ accountId: string } | null> {
    const hash = tokenHash(token);
    const r = await q.query(
      `SELECT s.account_id, s.last_seen_at <= now() - $3 * interval '1 millisecond' AS stale
         FROM account_sessions s JOIN accounts a ON a.id = s.account_id
        WHERE s.token_hash = $1 AND s.expires_at > now() AND s.last_seen_at > now() - $2 * interval '1 millisecond'
          AND a.closed_at IS NULL`,
      [hash, ACCOUNT_SESSION_IDLE_MS, ACCOUNT_SESSION_TOUCH_MS],
    );
    const row = r.rows[0];
    if (!row) return null;
    if (row.stale) {
      await q.query(`UPDATE account_sessions SET last_seen_at = now() WHERE token_hash = $1`, [hash]);
      await q.query(`UPDATE accounts SET last_seen_at = now() WHERE id = $1`, [row.account_id]);
    }
    return { accountId: row.account_id };
  },

  async deleteSession(q: Queryable, token: string) {
    await q.query(`DELETE FROM account_sessions WHERE token_hash = $1`, [tokenHash(token)]);
  },

  async accountInfo(q: Queryable, accountId: string): Promise<AccountInfo | null> {
    const a = await q.query(`SELECT id, created_at FROM accounts WHERE id = $1`, [accountId]);
    if (!a.rows[0]) return null;
    const ids = await q.query(
      `SELECT provider, created_at FROM account_identities WHERE account_id = $1 ORDER BY created_at, provider`,
      [accountId],
    );
    return {
      id: a.rows[0].id,
      createdAt: (a.rows[0].created_at as Date).toISOString(),
      identities: ids.rows.map((r) => ({ provider: r.provider, createdAt: (r.created_at as Date).toISOString() })),
    };
  },

  /** 定期清理：超過 10 分鐘的登入流程、過期或閒置過久的 session */
  async cleanup(q: Queryable): Promise<{ flows: number; sessions: number }> {
    const f = await q.query(`DELETE FROM account_login_flows WHERE created_at <= now() - $1 * interval '1 millisecond'`, [
      LOGIN_FLOW_TTL_MS,
    ]);
    const s = await q.query(
      `DELETE FROM account_sessions WHERE expires_at <= now() OR last_seen_at <= now() - $1 * interval '1 millisecond'`,
      [ACCOUNT_SESSION_IDLE_MS],
    );
    return { flows: f.rowCount ?? 0, sessions: s.rowCount ?? 0 };
  },
};
