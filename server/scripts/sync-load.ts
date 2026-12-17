/**
 * 雲端同步的負載與記憶體檢查（docs/account-sync-design.md §7.6、§12「Load check」）。不加任何套件：只用 fetch 與 pg。
 *
 * 對一個正在跑的 app（正式 image，256 MB container、128 MB heap）與它專用的「丟掉也沒關係」的資料庫：
 *   1. 直接在資料庫建帳號與 session（正式環境不能用 stub provider）
 *   2. 好幾個帳號同時上傳接近上限的 blob（TAB 9.8 MB、曲子 1.95 MB），碰到 503 照 Retry-After 重試（跟用戶端一樣）
 *   3. 超過大小 413 PAYLOAD_TOO_LARGE、超過帳號容量 413 QUOTA_EXCEEDED
 *   4. 同時下載全部 blob 並比對雜湊
 *   5. 匯出接近 50 MB 的帳號（一個、再三個同時），一邊匯出一邊下載
 *   6. 一次丟 40 個下載、不重試：閘門 2 個 + 排隊 16 個，其餘應該立刻 503 SERVER_BUSY
 *   PHASE=storage-full：只測全站上限（app 要用很小的 SYNC_TOTAL_QUOTA_MB 重開）：blob 507 STORAGE_FULL、meta 照常 200
 *
 * 用法（在 repo 根目錄；絕對不要指向共用的開發資料庫或正式環境）：
 *   LOAD_URL=http://127.0.0.1:8899 LOAD_DB=postgres://…:5499/… LOAD_ORIGIN=http://127.0.0.1:8899 pnpm exec tsx server/scripts/sync-load.ts
 * 結束時刪掉自己建立的帳號（KEEP=1 保留，給 storage-full 用）。
 */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { songKey } from '@arpeglow/midi-core/songLibrary';
import { hashBytes } from '@arpeglow/midi-core/songKey';

const URL_BASE = process.env.LOAD_URL ?? 'http://127.0.0.1:8899';
const ORIGIN = process.env.LOAD_ORIGIN ?? URL_BASE;
const DB_URL = process.env.LOAD_DB;
const PHASE = process.env.PHASE ?? 'all';
const KB = 1024;
const MB = 1024 * KB;
if (!DB_URL) throw new Error('LOAD_DB is required (a throwaway database, never the shared dev DB)');

type Stat = { status: Record<string, number>; transport: Record<string, number>; ms: number[] };
const stats = new Map<string, Stat>();
function record(phase: string, key: string, ms: number, transport = false) {
  const s = stats.get(phase) ?? { status: {}, transport: {}, ms: [] };
  stats.set(phase, s);
  (transport ? s.transport : s.status)[key] = ((transport ? s.transport : s.status)[key] ?? 0) + 1;
  s.ms.push(ms);
}

interface Acct {
  id: string;
  cookie: string;
}

const db = new pg.Pool({ connectionString: DB_URL, max: 2 });

async function seedAccount(): Promise<Acct> {
  const id = randomUUID();
  const token = randomBytes(32).toString('base64url');
  await db.query(`INSERT INTO accounts (id) VALUES ($1)`, [id]);
  await db.query(`INSERT INTO account_identities (account_id, provider, subject) VALUES ($1, 'google', $2)`, [id, `load-${id}`]);
  await db.query(`INSERT INTO account_sessions (token_hash, account_id, client, expires_at) VALUES ($1, $2, 'web', now() + interval '1 day')`, [
    createHash('sha256').update(token).digest(),
    id,
  ]);
  return { id, cookie: `arpeglow_session=${token}` };
}

/** 一個請求；回傳狀態碼與 JSON（或 bytes）。連線層的錯誤記成 transport */
async function call(
  phase: string,
  a: Acct,
  method: string,
  path: string,
  body?: { json?: unknown; bytes?: Uint8Array },
  want: 'json' | 'bytes' | 'stream' = 'json',
): Promise<{ status: number; json?: any; bytes?: Uint8Array; retryAfter?: number; streamBytes?: number }> {
  const t = performance.now();
  const headers: Record<string, string> = { Cookie: a.cookie, Origin: ORIGIN };
  let payload: BodyInit | undefined;
  if (body?.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body.json);
  } else if (body?.bytes) {
    headers['Content-Type'] = 'application/octet-stream';
    payload = body.bytes as BodyInit;
  }
  try {
    const res = await fetch(URL_BASE + path, { method, headers, body: payload });
    let out: { status: number; json?: any; bytes?: Uint8Array; retryAfter?: number; streamBytes?: number } = { status: res.status };
    if (want === 'stream' && res.ok && res.body) {
      let n = 0;
      let lines = 0;
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        n += chunk.byteLength;
        for (const b of chunk) if (b === 10) lines++;
      }
      out = { ...out, streamBytes: n, json: { lines } };
    } else if (want === 'bytes' && res.ok) out.bytes = new Uint8Array(await res.arrayBuffer());
    else out.json = await res.json().catch(() => null);
    const ra = res.headers.get('retry-after');
    if (ra) out.retryAfter = Number(ra);
    record(phase, `${res.status}${out.json?.error ? ` ${out.json.error}` : ''}`, performance.now() - t);
    return out;
  } catch (e) {
    const code = (e as { cause?: { code?: string } }).cause?.code ?? (e as Error).name;
    record(phase, code, performance.now() - t, true);
    return { status: 0, json: { error: code } };
  }
}

/** 跟用戶端一樣：429 / 503 等 Retry-After 再送同一個 */
async function retrying(phase: string, fn: () => ReturnType<typeof call>) {
  for (let i = 0; i < 30; i++) {
    const r = await fn();
    if (r.status !== 503 && r.status !== 429) return r;
    await new Promise((res) => setTimeout(res, (r.retryAfter ?? 5) * 1000));
  }
  throw new Error(`${phase}: gave up after retries`);
}

async function pool<T>(n: number, jobs: Array<() => Promise<T>>): Promise<T[]> {
  const out: T[] = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < jobs.length) {
        const k = i++;
        out[k] = await jobs[k]();
      }
    }),
  );
  return out;
}

/** 內容不同的隨機 bytes（每個檔案都是新的 blob，不會被當成同一個） */
const blob = (size: number) => new Uint8Array(randomBytes(size));

interface Upload {
  acct: Acct;
  collection: 'song' | 'tabFile';
  id: string;
  bytes: Uint8Array;
}

function makeUpload(acct: Acct, collection: 'song' | 'tabFile', size: number): Upload {
  const bytes = blob(size);
  return { acct, collection, id: collection === 'song' ? songKey(bytes) : hashBytes(bytes), bytes };
}

const meta = (u: Upload) =>
  u.collection === 'song'
    ? { name: `${u.id}.mid`, source: 'file', noteCount: 1, duration: 1, addedAt: Date.now() }
    : { name: `${u.id}.gp`, kind: 'tab', track: null, addedAt: Date.now() };

async function upload(phase: string, u: Upload) {
  const m = await retrying(phase, () => call(phase, u.acct, 'PUT', `/api/sync/items/${u.collection}/${u.id}`, { json: { baseVersion: 0, data: meta(u) } }));
  if (m.status !== 200) return m;
  return retrying(phase, () => call(phase, u.acct, 'PUT', `/api/sync/blobs/${u.collection}/${u.id}`, { bytes: u.bytes }));
}

function summary(started: number) {
  console.log(`\n=== results (${((performance.now() - started) / 1000).toFixed(1)} s) ===`);
  for (const [phase, s] of stats) {
    const ms = [...s.ms].sort((a, b) => a - b);
    const p = (q: number) => Math.round(ms[Math.min(ms.length - 1, Math.floor(q * ms.length))] ?? 0);
    console.log(`${phase.padEnd(22)} n=${ms.length} status=${JSON.stringify(s.status)} transport=${JSON.stringify(s.transport)} p50=${p(0.5)}ms p95=${p(0.95)}ms max=${p(1)}ms`);
  }
}

async function cleanup(accts: Acct[]) {
  if (process.env.KEEP === '1') return;
  await db.query(`DELETE FROM accounts WHERE id = ANY($1::uuid[])`, [accts.map((a) => a.id)]);
}

async function main() {
  const started = performance.now();
  if (PHASE === 'storage-full') {
    const a = await seedAccount();
    const u = makeUpload(a, 'tabFile', 1 * MB);
    const m = await call('507 meta', a, 'PUT', `/api/sync/items/tabFile/${u.id}`, { json: { baseVersion: 0, data: meta(u) } });
    const b = await call('507 blob', a, 'PUT', `/api/sync/blobs/tabFile/${u.id}`, { bytes: u.bytes });
    console.log(`meta ${m.status}, blob ${b.status} ${b.json?.error ?? ''}`);
    summary(started);
    await cleanup([a]);
    await db.end();
    return;
  }

  const tabAccts = await Promise.all(Array.from({ length: 4 }, seedAccount));
  const songAccts = await Promise.all(Array.from({ length: 2 }, seedAccount));
  const all = [...tabAccts, ...songAccts];
  console.log(`seeded ${all.length} accounts`);
  try {
    // 1. 同時上傳：4 個帳號各 5 個 9.8 MB 的 TAB 檔（≈ 49 MB，接近 50 MB 的帳號容量），2 個帳號各 20 首 1.95 MB 的曲子
    const uploads: Upload[] = [
      ...tabAccts.flatMap((a) => Array.from({ length: 5 }, () => makeUpload(a, 'tabFile', Math.floor(9.8 * MB)))),
      ...songAccts.flatMap((a) => Array.from({ length: 20 }, () => makeUpload(a, 'song', Math.floor(1.95 * MB)))),
    ];
    console.log(`uploading ${uploads.length} blobs, ${(uploads.reduce((s, u) => s + u.bytes.length, 0) / MB).toFixed(0)} MB, 24 at a time`);
    await pool(24, uploads.map((u) => () => upload('upload', u)));

    // 2. 太大、超過容量
    const big = makeUpload(tabAccts[0], 'tabFile', 10 * MB + 1);
    await call('too large (tab)', big.acct, 'PUT', `/api/sync/items/tabFile/${big.id}`, { json: { baseVersion: 0, data: meta(big) } });
    await call('too large (tab)', big.acct, 'PUT', `/api/sync/blobs/tabFile/${big.id}`, { bytes: big.bytes });
    const bigSong = makeUpload(songAccts[0], 'song', 2 * MB + 1);
    await call('too large (song)', bigSong.acct, 'PUT', `/api/sync/items/song/${bigSong.id}`, { json: { baseVersion: 0, data: meta(bigSong) } });
    await call('too large (song)', bigSong.acct, 'PUT', `/api/sync/blobs/song/${bigSong.id}`, { bytes: bigSong.bytes });
    const over = makeUpload(tabAccts[1], 'tabFile', Math.floor(9.8 * MB));
    await call('over quota', over.acct, 'PUT', `/api/sync/items/tabFile/${over.id}`, { json: { baseVersion: 0, data: meta(over) } });
    await call('over quota', over.acct, 'PUT', `/api/sync/blobs/tabFile/${over.id}`, { bytes: over.bytes });

    // 3. 同時下載全部並比對內容
    let mismatched = 0;
    const ok = uploads.filter((u) => u !== big);
    await pool(
      24,
      ok.map((u) => async () => {
        const r = await retrying('download', () => call('download', u.acct, 'GET', `/api/sync/blobs/${u.collection}/${u.id}`, undefined, 'bytes'));
        if (r.status === 200 && !Buffer.from(r.bytes!).equals(Buffer.from(u.bytes))) mismatched++;
      }),
    );
    console.log(`downloads with wrong content: ${mismatched}`);

    // 4. 匯出接近 50 MB 的帳號：一個，再三個同時加上 20 個下載
    const exp = await call('export (1)', tabAccts[0], 'GET', '/api/account/export', undefined, 'stream');
    console.log(`export: ${((exp.streamBytes ?? 0) / MB).toFixed(1)} MB, ${exp.json?.lines} lines`);
    await Promise.all([
      ...tabAccts.slice(0, 3).map((a) => call('export (3 parallel)', a, 'GET', '/api/account/export', undefined, 'stream')),
      pool(
        8,
        ok.slice(0, 20).map((u) => () => retrying('download during export', () => call('download during export', u.acct, 'GET', `/api/sync/blobs/${u.collection}/${u.id}`, undefined, 'bytes'))),
      ),
    ]);

    // 5. 閘門：一次 40 個下載、不重試（2 個進行 + 16 個排隊，其餘立刻 503）
    const burst = tabAccts.flatMap((a) => uploads.filter((u) => u.acct === a)).slice(0, 20);
    await Promise.all([...burst, ...burst].map((u) => call('burst 40 (no retry)', u.acct, 'GET', `/api/sync/blobs/${u.collection}/${u.id}`, undefined, 'bytes')));

    const usage = await db.query(`SELECT id, sync_bytes FROM accounts WHERE id = ANY($1::uuid[]) ORDER BY sync_bytes DESC`, [all.map((a) => a.id)]);
    console.log(`account usage (MB): ${usage.rows.map((r) => (Number(r.sync_bytes) / MB).toFixed(1)).join(', ')}`);
  } finally {
    summary(started);
    await cleanup(all);
    await db.end();
  }
}

main().catch(async (e) => {
  console.error(e);
  process.exitCode = 1;
});
