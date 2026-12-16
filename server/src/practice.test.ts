import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Db } from './db.js';
import { AppError } from './errors.js';
import {
  cleanMisses,
  cleanNickname,
  cleanTitle,
  MAX_MISSES,
  MAX_NICKNAME_LEN,
  PracticeStore,
  sessionProblem,
  storedMisses,
  type SessionInput,
} from './practice.js';

const base: SessionInput = {
  id: 'a',
  playerId: 'b',
  songKey: 'c',
  hand: 'both',
  startStep: 0,
  steps: 10,
  totalSteps: 20,
  cleanSteps: 10,
  correct: 12,
  wrong: 0,
  elapsedMs: 1000,
};

describe('cleanNickname', () => {
  test('去空白、控制字元，空字串 → null', () => {
    assert.equal(cleanNickname('  媽媽 '), '媽媽');
    assert.equal(cleanNickname('a\u0000b\nc'), 'abc');
    assert.equal(cleanNickname('   '), null);
    assert.equal(cleanNickname(undefined), null);
    assert.equal(cleanNickname(3), null);
  });
  test('限制長度', () => {
    assert.equal(cleanNickname('x'.repeat(100))?.length, MAX_NICKNAME_LEN);
  });
});

test('cleanTitle：控制字元換成空白', () => {
  assert.equal(cleanTitle('a\tb'), 'a b');
  assert.equal(cleanTitle(''), null);
});

describe('sessionProblem', () => {
  test('正常', () => assert.equal(sessionProblem(base), null));
  test('組數超過總組數', () => assert.ok(sessionProblem({ ...base, startStep: 11 })));
  test('一次彈對超過彈完的組數', () => assert.ok(sessionProblem({ ...base, cleanSteps: 11 })));
  test('彈對的音少於組數', () => assert.ok(sessionProblem({ ...base, correct: 9 })));
});

describe('cleanMisses', () => {
  test('沒帶是空陣列；不是 0–127 整數的元素丟掉', () => {
    assert.deepEqual(cleanMisses(undefined), []);
    assert.deepEqual(cleanMisses([]), []);
    assert.deepEqual(cleanMisses([60, 1.5, -1, 128, '60', null, true, 61, 0, 127]), [60, 61, 0, 127]);
  });
  test('不是陣列，或超過 400 個，整筆拒絕', () => {
    for (const v of ['nope', 60, null, { length: 1 }, Array.from({ length: MAX_MISSES + 1 }, () => 60)]) {
      assert.equal(typeof cleanMisses(v), 'string', JSON.stringify(v));
    }
    const full = cleanMisses(Array.from({ length: MAX_MISSES }, () => 60));
    assert.ok(Array.isArray(full));
    assert.equal(full.length, MAX_MISSES);
  });
});

describe('storedMisses', () => {
  test('陣列、JSON 字串都讀得回來；壞值當成沒有，最多 400 個', () => {
    assert.deepEqual(storedMisses([60, 1.5, 200, 61]), [60, 61]);
    assert.deepEqual(storedMisses('[64, -3, 65]'), [64, 65]);
    assert.deepEqual(storedMisses('not json'), []);
    assert.deepEqual(storedMisses(null), []);
    assert.equal(storedMisses(Array.from({ length: 500 }, () => 72)).length, MAX_MISSES);
  });
});

/** 只實作練習分數會碰到的 SQL，用來確認寫入與讀回是同一筆錯音 */
function memoryPracticeDb() {
  type Player = { id: string; visitor_id: string; account_id: string | null };
  type Session = {
    id: string;
    player_id: string;
    song_key: string;
    hand: string;
    start_step: number;
    steps: number;
    total_steps: number;
    clean_steps: number;
    correct: number;
    wrong: number;
    elapsed_ms: number;
    misses: unknown;
    created_at: Date;
  };
  const players = new Map<string, Player>();
  const sessions: Session[] = [];
  const sqls: string[] = [];
  let clock = 0;
  const query = async (text: string, params: unknown[] = []) => {
    const sql = text.replace(/\s+/g, ' ').trim();
    sqls.push(sql);
    const done = (rows: unknown[], rowCount = rows.length) => ({ rows, rowCount });
    if (sql.includes('pg_advisory_xact_lock')) return done([]);
    if (sql.startsWith('SELECT visitor_id, account_id FROM practice_players')) {
      const p = players.get(String(params[0]));
      return done(p ? [p] : []);
    }
    // 這個 fake 只模擬沒登入（visitor_id = $1 AND account_id IS NULL）
    if (sql.includes('count(*)::int AS n FROM practice_players')) {
      return done([{ n: [...players.values()].filter((p) => p.visitor_id === params[0] && p.account_id === null).length }]);
    }
    if (sql.startsWith('INSERT INTO practice_players')) {
      players.set(String(params[0]), { id: String(params[0]), visitor_id: String(params[1]), account_id: (params[2] as string | null) ?? null });
      return done([], 1);
    }
    if (sql.startsWith('INSERT INTO practice_sessions')) {
      const id = String(params[0]);
      if (sessions.some((s) => s.id === id)) return done([], 0);
      sessions.push({
        id,
        player_id: String(params[1]),
        song_key: String(params[2]),
        hand: String(params[4]),
        start_step: params[5] as number,
        steps: params[6] as number,
        total_steps: params[7] as number,
        clean_steps: params[8] as number,
        correct: params[9] as number,
        wrong: params[10] as number,
        elapsed_ms: params[11] as number,
        misses: params[12],
        created_at: new Date(Date.UTC(2026, 0, 1, 0, 0, clock++)),
      });
      return done([], 1);
    }
    if (sql.startsWith('UPDATE practice_players SET last_practiced_at')) return done([], 1);
    if (sql.startsWith('DELETE FROM practice_sessions')) return done([], 0);
    if (sql.startsWith('SELECT 1 FROM practice_players')) {
      const p = players.get(String(params[0]));
      return done(p && p.visitor_id === params[1] && p.account_id === null ? [{ ok: 1 }] : []);
    }
    if (sql.includes('SELECT id, hand') && sql.includes('misses')) {
      const rows = sessions
        .filter((s) => s.player_id === params[0] && s.song_key === params[1])
        .sort((a, b) => a.created_at.getTime() - b.created_at.getTime() || a.id.localeCompare(b.id));
      return done(rows);
    }
    throw new Error(`unhandled SQL: ${sql}`);
  };
  const db = {
    exec: <T>(fn: (p: { query: typeof query }) => Promise<T>) => fn({ query }),
    tx: <T>(fn: (c: { query: typeof query }) => Promise<T>) => fn({ query }),
  } as unknown as Db;
  return { db, sqls };
}

const VISITOR = { visitorId: '123e4567-e89b-12d3-a456-426614174000', accountId: null };
const OTHER = { visitorId: '123e4567-e89b-12d3-a456-426614174099', accountId: null };

describe('PracticeStore 錯音', () => {
  test('寫入後讀回同一串音高；沒帶是 []；重送不覆蓋；別人的練習人看不到', async () => {
    const { db, sqls } = memoryPracticeDb();
    const store = new PracticeStore(db);
    const first: SessionInput = { ...base, id: 's1', playerId: 'p1', songKey: 'song', misses: [60, 1.5, -1, 128, 61, 60] as number[] };
    assert.deepEqual(await store.saveSession(VISITOR, first), { created: true });
    assert.deepEqual(await store.saveSession(VISITOR, { ...base, id: 's2', playerId: 'p1', songKey: 'song' }), { created: true });
    assert.deepEqual(await store.saveSession(VISITOR, { ...first, misses: [1] }), { created: false });

    const rows = await store.listSessions(VISITOR, 'p1', 'song');
    assert.deepEqual(
      rows?.map((r) => r.misses),
      [[60, 61, 60], []],
    );
    assert.equal(await store.listSessions(OTHER, 'p1', 'song'), null);
    assert.equal(await store.saveSession(OTHER, { ...base, id: 's3', playerId: 'p1', songKey: 'song', misses: [64] }), null);

    const insert = sqls.find((s) => s.startsWith('INSERT INTO practice_sessions'));
    assert.ok(insert?.includes('misses'));
    assert.ok(insert?.includes('ON CONFLICT (id) DO NOTHING'));
  });

  test('超過 400 個錯音不寫入', async () => {
    const { db } = memoryPracticeDb();
    const store = new PracticeStore(db);
    await assert.rejects(
      () => store.saveSession(VISITOR, { ...base, misses: Array.from({ length: MAX_MISSES + 1 }, () => 60) }),
      (e: unknown) => e instanceof AppError && e.code === 'INVALID_PRACTICE',
    );
    assert.deepEqual(await store.listSessions(VISITOR, base.playerId, base.songKey), []);
  });
});
