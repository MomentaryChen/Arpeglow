import type pg from 'pg';
import type { Db } from './db.js';
import { AppError } from './errors.js';

/**
 * 跟彈練習的分數紀錄（server/migrations/003_practice.sql、004_practice_misses.sql、006_accounts.sql）
 *
 * - 不需要登入：擁有者是匿名訪客 ID（前端放在 X-Visitor-Id header）。訪客 ID 就是唯一的憑證，
 *   所以每個讀寫都要比對 visitor_id，不是自己的一律當作不存在（404），不透露別人的資料是否存在
 * - 選用登入（docs/account-sync-design.md §6）：
 *   - 登入時：看得到 account_id = 這個帳號的練習人；新的練習人直接記上 account_id；上限以帳號計
 *   - 沒登入：看得到 visitor_id = 這個訪客、而且 account_id IS NULL 的練習人（跟以前一樣）。
 *     登出後這台瀏覽器看不到帳號的練習人（共用電腦需要這樣）
 *   - POST /api/account/claim 把這個訪客的匿名練習人掛到帳號上（claim）
 *   - 保存期限與 /api/privacy/delete 只處理匿名的練習人；帳號的練習人隨刪除帳號一起刪
 * - 練習人（player）由前端產生 UUID，暱稱選填；存第一筆分數時自動建立
 * - 暱稱只回給擁有者本人，沒有排行榜
 */

export const HANDS = ['both', 'right', 'left'] as const;
export type Hand = (typeof HANDS)[number];

/** 一個訪客（沒登入時）或一個帳號（登入時）最多幾個練習人 */
export const MAX_PLAYERS = 20;
/** 一個練習人的一首曲子最多保留幾筆（超過刪最舊的） */
export const MAX_SESSIONS_PER_SONG = 500;
export const MAX_NICKNAME_LEN = 30;
export const MAX_TITLE_LEN = 200;
/** 一次練習最多記幾個錯音 */
export const MAX_MISSES = 400;
/** 最後一次練習後保留幾天 */
export const RETENTION_DAYS = 365;

export interface PlayerRow {
  id: string;
  nickname: string | null;
  createdAt: string;
  lastPracticedAt: string;
  sessions: number;
}

export interface SessionInput {
  id: string;
  playerId: string;
  songKey: string;
  songTitle?: string;
  hand: Hand;
  startStep: number;
  steps: number;
  totalSteps: number;
  cleanSteps: number;
  correct: number;
  wrong: number;
  elapsedMs: number;
  /** 按錯的音高（MIDI）。沒帶當空陣列 */
  misses?: number[];
}

export interface SessionRow {
  id: string;
  hand: Hand;
  startStep: number;
  steps: number;
  totalSteps: number;
  cleanSteps: number;
  correct: number;
  wrong: number;
  /** 0–1；沒有按鍵時 null（不會發生：steps > 0 至少彈對一個音） */
  accuracy: number | null;
  elapsedMs: number;
  /** 按錯的音高（MIDI），依按下順序 */
  misses: number[];
  /** 從頭彈到尾（只有完整的一次才拿來比最佳成績、畫趨勢） */
  full: boolean;
  createdAt: string;
}

export interface SummaryRow {
  playerId: string;
  songKey: string;
  songTitle: string | null;
  sessions: number;
  fullRuns: number;
  /** 完整彈完的最佳正確率（任一隻手）；沒有完整的一次時 null */
  bestAccuracy: number | null;
  lastAt: string;
}

/** 暱稱：去頭尾空白、壓掉控制字元、限制長度；空字串 = 沒有暱稱 */
export function cleanNickname(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_NICKNAME_LEN).trim();
  return s || null;
}

export function cleanTitle(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, MAX_TITLE_LEN).trim();
  return s || null;
}

/** 數字之間的關係（JSON Schema 只能各自檢查範圍）；回傳錯誤訊息或 null */
export function sessionProblem(s: SessionInput): string | null {
  if (s.startStep + s.steps > s.totalSteps) return '組數超過曲子的總組數';
  if (s.cleanSteps > s.steps) return '一次彈對的組數超過彈完的組數';
  if (s.correct < s.steps) return '彈對的音少於彈完的組數';
  return null;
}

function isMissPitch(x: unknown): x is number {
  return typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 127;
}

/**
 * 建立練習紀錄時的錯音。
 * 沒帶欄位 → []；不是陣列、或超過 400 個 → 錯誤訊息；不是 0–127 整數的元素丟掉。
 */
export function cleanMisses(v: unknown): number[] | string {
  if (v === undefined) return [];
  if (!Array.isArray(v)) return '錯音必須是陣列';
  if (v.length > MAX_MISSES) return `錯音最多 ${MAX_MISSES} 個`;
  return v.filter(isMissPitch);
}

/** 從資料庫讀回的錯音。壞掉的值當成沒有，不讓整筆紀錄讀取失敗 */
export function storedMisses(v: unknown): number[] {
  let raw = v;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  return raw.filter(isMissPitch).slice(0, MAX_MISSES);
}

const ISO = (d: Date | string) => (d instanceof Date ? d.toISOString() : d);

/**
 * 練習資料的擁有者：一定有訪客 ID（X-Visitor-Id）；登入時另有帳號 ID。
 * accountId 有值時以帳號判斷擁有權，否則以「這個訪客的匿名練習人」判斷。
 */
export interface PracticeOwner {
  visitorId: string;
  accountId: string | null;
}

/**
 * 「這個練習人屬於 owner」的 SQL 條件（欄位前綴 alias，例如 'pl.'）與參數。
 * 參數從 $start 開始編號。
 */
export function ownerClause(o: PracticeOwner, start: number, alias = ''): { sql: string; params: string[] } {
  return o.accountId
    ? { sql: `${alias}account_id = $${start}`, params: [o.accountId] }
    : { sql: `${alias}visitor_id = $${start} AND ${alias}account_id IS NULL`, params: [o.visitorId] };
}

export class PracticeStore {
  constructor(private db: Db) {}

  async listPlayers(owner: PracticeOwner): Promise<PlayerRow[]> {
    const w = ownerClause(owner, 1, 'pl.');
    return this.db.exec(async (p) => {
      const r = await p.query(
        `SELECT pl.id, pl.nickname, pl.created_at, pl.last_practiced_at,
                (SELECT count(*) FROM practice_sessions s WHERE s.player_id = pl.id)::int AS sessions
           FROM practice_players pl
          WHERE ${w.sql}
          ORDER BY pl.created_at`,
        w.params,
      );
      return r.rows.map((x) => ({
        id: x.id,
        nickname: x.nickname,
        createdAt: ISO(x.created_at),
        lastPracticedAt: ISO(x.last_practiced_at),
        sessions: x.sessions,
      }));
    });
  }

  /**
   * 建立練習人或改暱稱。id 已經屬於別人（別的訪客、別的帳號，或登入狀態不同） → null（路由回 404）。
   */
  async savePlayer(owner: PracticeOwner, id: string, nickname: string | null): Promise<{ id: string; nickname: string | null } | null> {
    return this.db.tx(async (c) => {
      if (!(await ensurePlayer(c, owner, id, nickname))) return null;
      await c.query(`UPDATE practice_players SET nickname = $2 WHERE id = $1`, [id, nickname]);
      return { id, nickname };
    });
  }

  /** 刪除練習人（連同所有分數）；不是自己的 → false */
  async deletePlayer(owner: PracticeOwner, id: string): Promise<boolean> {
    const w = ownerClause(owner, 2);
    return this.db.exec(async (p) => {
      const r = await p.query(`DELETE FROM practice_players WHERE id = $1 AND ${w.sql}`, [id, ...w.params]);
      return (r.rowCount ?? 0) > 0;
    });
  }

  /**
   * 存一次練習。練習人不存在就順便建立（沒有暱稱）。同一個 id 重送不會重複（回 created: false）。
   * 練習人屬於別人 → null（路由回 404）。
   */
  async saveSession(owner: PracticeOwner, s: SessionInput): Promise<{ created: boolean } | null> {
    return this.db.tx(async (c) => {
      if (!(await ensurePlayer(c, owner, s.playerId, null))) return null;
      const misses = cleanMisses(s.misses);
      if (typeof misses === 'string') throw new AppError(400, 'INVALID_PRACTICE', misses);
      const r = await c.query(
        `INSERT INTO practice_sessions
           (id, player_id, song_key, song_title, hand, start_step, steps, total_steps, clean_steps, correct, wrong, elapsed_ms, misses)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [
          s.id,
          s.playerId,
          s.songKey,
          cleanTitle(s.songTitle),
          s.hand,
          s.startStep,
          s.steps,
          s.totalSteps,
          s.cleanSteps,
          s.correct,
          s.wrong,
          s.elapsedMs,
          JSON.stringify(misses),
        ],
      );
      const created = (r.rowCount ?? 0) > 0;
      if (created) {
        await c.query(`UPDATE practice_players SET last_practiced_at = now() WHERE id = $1`, [s.playerId]);
        await c.query(
          `DELETE FROM practice_sessions
            WHERE id IN (SELECT id FROM practice_sessions WHERE player_id = $1 AND song_key = $2
                          ORDER BY created_at DESC OFFSET $3)`,
          [s.playerId, s.songKey, MAX_SESSIONS_PER_SONG],
        );
      }
      return { created };
    });
  }

  /** 一個練習人一首曲子的紀錄（舊 → 新）；練習人不是自己的 → null */
  async listSessions(owner: PracticeOwner, playerId: string, songKey: string): Promise<SessionRow[] | null> {
    const w = ownerClause(owner, 2);
    return this.db.exec(async (p) => {
      const own = await p.query(`SELECT 1 FROM practice_players WHERE id = $1 AND ${w.sql}`, [playerId, ...w.params]);
      if (!own.rowCount) return null;
      const r = await p.query(
        `SELECT id, hand, start_step, steps, total_steps, clean_steps, correct, wrong, elapsed_ms, misses, created_at
           FROM practice_sessions
          WHERE player_id = $1 AND song_key = $2
          ORDER BY created_at, id`,
        [playerId, songKey],
      );
      return r.rows.map((x) => ({
        id: x.id,
        hand: x.hand,
        startStep: x.start_step,
        steps: x.steps,
        totalSteps: x.total_steps,
        cleanSteps: x.clean_steps,
        correct: x.correct,
        wrong: x.wrong,
        accuracy: x.correct + x.wrong ? x.correct / (x.correct + x.wrong) : null,
        elapsedMs: x.elapsed_ms,
        misses: storedMisses(x.misses),
        full: x.start_step === 0 && x.steps === x.total_steps,
        createdAt: ISO(x.created_at),
      }));
    });
  }

  /** 看得到的所有練習人、所有曲子的總覽（最近練的在前） */
  async summary(owner: PracticeOwner): Promise<SummaryRow[]> {
    const w = ownerClause(owner, 1, 'pl.');
    return this.db.exec(async (p) => {
      const r = await p.query(
        `SELECT s.player_id, s.song_key,
                (array_agg(s.song_title ORDER BY s.created_at DESC) FILTER (WHERE s.song_title IS NOT NULL))[1] AS song_title,
                count(*)::int AS sessions,
                count(*) FILTER (WHERE s.start_step = 0 AND s.steps = s.total_steps)::int AS full_runs,
                max(s.correct::float8 / NULLIF(s.correct + s.wrong, 0))
                  FILTER (WHERE s.start_step = 0 AND s.steps = s.total_steps) AS best_accuracy,
                max(s.created_at) AS last_at
           FROM practice_sessions s
           JOIN practice_players pl ON pl.id = s.player_id
          WHERE ${w.sql}
          GROUP BY s.player_id, s.song_key
          ORDER BY last_at DESC`,
        w.params,
      );
      return r.rows.map((x) => ({
        playerId: x.player_id,
        songKey: x.song_key,
        songTitle: x.song_title,
        sessions: x.sessions,
        fullRuns: x.full_runs,
        bestAccuracy: x.best_accuracy,
        lastAt: ISO(x.last_at),
      }));
    });
  }

  /**
   * 認領：把這個訪客的匿名練習人掛到帳號上（POST /api/account/claim）。
   * 可以重複呼叫；已經屬於帳號（不論哪一個）的練習人不動。回傳這次認領了幾個。
   */
  async claim(visitorId: string, accountId: string): Promise<number> {
    return this.db.exec(async (p) => {
      const r = await p.query(`UPDATE practice_players SET account_id = $1 WHERE visitor_id = $2 AND account_id IS NULL`, [
        accountId,
        visitorId,
      ]);
      return r.rowCount ?? 0;
    });
  }

  /**
   * 隱私：刪除這個訪客的匿名練習人與分數（隨 /api/privacy/delete）。
   * 帳號的練習人不動：那些要刪除帳號才會刪。
   */
  async deleteVisitor(visitorId: string): Promise<number> {
    return this.db.exec(async (p) => {
      const r = await p.query(`DELETE FROM practice_players WHERE visitor_id = $1 AND account_id IS NULL`, [visitorId]);
      return r.rowCount ?? 0;
    });
  }

  /** 清除超過 RETENTION_DAYS 沒練習的匿名練習人（分數跟著刪）；帳號的練習人保留到刪除帳號為止 */
  async purgeExpired(): Promise<number> {
    return this.db.exec(async (p) => {
      const r = await p.query(
        `DELETE FROM practice_players WHERE account_id IS NULL AND last_practiced_at < now() - make_interval(days => $1)`,
        [RETENTION_DAYS],
      );
      return r.rowCount ?? 0;
    });
  }

  /** 每天執行一次 purgeExpired */
  startRetention(intervalMs = 24 * 60 * 60_000) {
    const run = () => this.db.write(() => this.purgeExpired());
    run();
    setInterval(run, intervalMs).unref();
  }
}

/**
 * 確認練習人屬於 owner；不存在就建立（檢查數量上限）。登入時新的練習人直接記上 account_id。
 * 回傳 false：id 已被別人使用（別的訪客、別的帳號，或登入狀態不同，例如登出後的帳號練習人）。
 */
async function ensurePlayer(c: pg.PoolClient, owner: PracticeOwner, id: string, nickname: string | null): Promise<boolean> {
  // 同一個擁有者同時送兩個請求時（登入時可能來自不同裝置），鎖住擁有者避免數量上限被繞過
  await c.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [owner.accountId ? `account:${owner.accountId}` : owner.visitorId]);
  const cur = await c.query(`SELECT visitor_id, account_id FROM practice_players WHERE id = $1`, [id]);
  if (cur.rowCount) {
    const row = cur.rows[0];
    return owner.accountId ? row.account_id === owner.accountId : row.account_id === null && row.visitor_id === owner.visitorId;
  }
  const w = ownerClause(owner, 1);
  const n = await c.query(`SELECT count(*)::int AS n FROM practice_players WHERE ${w.sql}`, w.params);
  if (n.rows[0].n >= MAX_PLAYERS) throw new AppError(409, 'TOO_MANY_PLAYERS', `最多 ${MAX_PLAYERS} 個練習人`);
  await c.query(`INSERT INTO practice_players (id, visitor_id, account_id, nickname) VALUES ($1, $2, $3, $4)`, [
    id,
    owner.visitorId,
    owner.accountId,
    nickname,
  ]);
  return true;
}
