/**
 * 雲端同步端對端（G8，docs/account-sync-design.md §7、§12）：真的後端 + PostgreSQL + stub provider，一律無視窗。
 * 兩台裝置（兩個 browser context）用同一個隨機 stub subject 登入，資料在兩台之間來回；伺服器端用 SQL 檢查。
 * 測試依序執行、共用兩台裝置；結束時刪掉這次建立的帳號與練習人。
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import type pg from 'pg';
import { midiFixture } from '../e2e/piano-helpers';
import {
  accountIdOf,
  addPractice,
  deleteSheet,
  live,
  localPractice,
  localSheets,
  localSongs,
  localTabs,
  newDevice,
  open,
  poke,
  saveSheet,
  serverItems,
  settled,
  answerAdoption,
  signIn,
  signOut,
  storedPending,
  syncStatus,
  type Device,
} from './syncHelpers';

const DATABASE_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const RUN = randomBytes(4).toString('hex');
const SUBJECT = `e2e-${RUN}-sync`;
const subjects = [SUBJECT];
const visitorIds: string[] = [];

test.skip(!DATABASE_URL, '沒有 TEST_DATABASE_URL / DATABASE_URL');
test.describe.configure({ mode: 'serial' });
test.setTimeout(90_000);

let db: pg.Client;
let A: Device;
let B: Device;

const SONG = midiFixture();
const TAB_XML = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0"><work><work-title>同步測試 ${RUN}</work-title></work>
<part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list>
<part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time>
<clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>6</staff-lines></staff-details></attributes>
<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type><notations><technical><string>3</string><fret>5</fret></technical></notations></note>
</measure></part></score-partwise>`;
const TAB_NAME = `sync-${RUN}.musicxml`;
const tabBytes = Buffer.from(TAB_XML);

test.beforeAll(async ({ browser }) => {
  if (!DATABASE_URL) return;
  const { default: pgm } = await import('pg');
  db = new pgm.Client({ connectionString: DATABASE_URL });
  await db.connect();
  A = await newDevice(browser);
  B = await newDevice(browser);
});

test.afterAll(async () => {
  await A?.context.close();
  await B?.context.close();
  if (!db) return;
  try {
    await db.query(
      `DELETE FROM accounts WHERE id IN (SELECT account_id FROM account_identities WHERE provider IN ('stub', 'stub2') AND subject = ANY($1))`,
      [subjects],
    );
    // 認領失敗時練習人還是匿名的：用訪客 ID 清
    if (visitorIds.length) await db.query(`DELETE FROM practice_players WHERE visitor_id = ANY($1::uuid[])`, [visitorIds]);
  } finally {
    await db.end();
  }
});

/** 這台裝置的訪客 ID（跟彈練習的擁有者），直接寫進 localStorage */
async function setVisitor(page: Page): Promise<string> {
  const id = randomUUID();
  visitorIds.push(id);
  await page.evaluate((v) => localStorage.setItem('yt2midi.visitorId', v), id);
  return id;
}

const sheetsOnServer = async () => live(await serverItems(db, SUBJECT, 'chordSheet'));

test('登入：A 先建立匿名的鋼琴練習人，登入後被認領；B 也登入', async () => {
  await A.page.goto('/chords');
  const visitor = await setVisitor(A.page);
  const playerId = randomUUID();
  const res = await A.page.evaluate(
    async ([id, v]) =>
      (await fetch(`/api/practice/players/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-Visitor-Id': v },
        body: JSON.stringify({ nickname: '同步測試' }),
      })).status,
    [playerId, visitor],
  );
  expect(res).toBeLessThan(300);

  await signIn(A.page, SUBJECT);
  await settled(A.page);
  const accountId = await accountIdOf(db, SUBJECT);
  expect(accountId).toBeTruthy();
  await expect.poll(async () => (await db.query(`SELECT account_id FROM practice_players WHERE id = $1`, [playerId])).rows[0]?.account_id).toBe(accountId);

  await B.page.goto('/chords');
  const bVisitor = await setVisitor(B.page);
  await signIn(B.page, SUBJECT);
  await settled(B.page);
  // B 是另一個訪客 ID，但登入同一個帳號：看得到 A 的練習人
  const players = await B.page.evaluate(
    async (v) => (await (await fetch('/api/practice/players', { headers: { 'X-Visitor-Id': v } })).json()) as { players: Array<{ id: string }> },
    bVisitor,
  );
  expect(players.players.map((p) => p.id)).toContain(playerId);
});

test('和弦譜：A 新增 → B 看到；B 修改 → A 看到；A 刪除 → B 也刪掉', async () => {
  const id = await saveSheet(A.page, { title: `同步 ${RUN}`, text: '[C]一閃一閃 [G]亮晶晶' });
  await expect.poll(async () => (await sheetsOnServer()).map((i) => i.item_id)).toContain(id);

  await poke(B.page);
  await expect(B.page.getByTestId('sheet-item').filter({ hasText: `同步 ${RUN}` })).toBeVisible();
  await settled(B.page);

  await saveSheet(B.page, { id, title: `同步 ${RUN}`, text: '[Am]滿天都是 [F]小星星' });
  await expect.poll(async () => (await sheetsOnServer()).find((i) => i.item_id === id)?.data?.text).toBe('[Am]滿天都是 [F]小星星');
  await poke(A.page);
  await expect.poll(async () => (await localSheets(A.page)).find((s) => s.id === id)?.text).toBe('[Am]滿天都是 [F]小星星');
  await settled(A.page);

  await deleteSheet(A.page, id);
  await expect.poll(async () => (await serverItems(db, SUBJECT, 'chordSheet')).find((i) => i.item_id === id)?.deleted).toBe(true);
  await poke(B.page);
  await expect(B.page.getByTestId('sheet-item').filter({ hasText: `同步 ${RUN}` })).toHaveCount(0);
  await expect.poll(async () => (await localSheets(B.page)).map((s) => s.id)).not.toContain(id);
  await settled(B.page);
});

test('同時修改：A、B 改同一份 → 多一份「（衝突副本）」，兩邊的內容都還在', async () => {
  const title = `衝突 ${RUN}`;
  const id = await saveSheet(A.page, { title, text: '原本' });
  await expect.poll(async () => (await sheetsOnServer()).map((i) => i.item_id)).toContain(id);
  await poke(B.page);
  await expect.poll(async () => (await localSheets(B.page)).map((s) => s.id)).toContain(id);
  await settled(B.page);

  // B 暫時連不上；A 先改、送上去；B 改同一份（送不出去，留在佇列）
  await B.page.route('**/api/sync/**', (route) => route.abort('internetdisconnected'));
  await saveSheet(A.page, { id, title, text: 'A 改的' });
  await expect.poll(async () => (await sheetsOnServer()).find((i) => i.item_id === id)?.data?.text).toBe('A 改的');
  await saveSheet(B.page, { id, title, text: 'B 改的' });
  await expect.poll(async () => (await syncStatus(B.page)).phase, { timeout: 15_000 }).toBe('error');
  expect(await storedPending(B.page)).toBeGreaterThan(0);

  await B.page.unrouteAll({ behavior: 'wait' });
  await poke(B.page);
  await settled(B.page);

  const server = (await sheetsOnServer()).filter((i) => String(i.data?.title).startsWith(title));
  expect(server.map((i) => i.data?.text).sort()).toEqual(['A 改的', 'B 改的']);
  expect(server.filter((i) => String(i.data?.title).includes('（衝突副本）'))).toHaveLength(1);
  expect(server.find((i) => i.item_id === id)?.data?.text).toBe('A 改的');

  await poke(A.page);
  for (const page of [A.page, B.page]) {
    await expect.poll(async () => (await localSheets(page)).filter((s) => s.title.startsWith(title)).map((s) => s.text).sort()).toEqual(['A 改的', 'B 改的']);
  }
  await settled(A.page);
});

test('我的曲子：A 開一個 MIDI 檔 → B 拿到同樣的 MIDI 內容', async () => {
  await open(A.page, '/midi', 'piano');
  await A.page.getByTestId('midi-file').setInputFiles({ name: `song-${RUN}.mid`, mimeType: 'audio/midi', buffer: SONG });
  await expect.poll(async () => live(await serverItems(db, SUBJECT, 'song')).filter((i) => i.has_blob).length, { timeout: 20_000 }).toBe(1);
  const [song] = live(await serverItems(db, SUBJECT, 'song'));
  expect(song.data?.name).toBe(`song-${RUN}.mid`);
  await settled(A.page);

  await open(B.page, '/midi', 'piano');
  await settled(B.page);
  await expect.poll(async () => (await localSongs(B.page)).find((s) => s.key === song.item_id)?.bytes ?? null).toBe(SONG.toString('base64'));
  await expect(B.page.getByRole('region', { name: /^全部/ })).toContainText(`song-${RUN}`);
});

test('TAB 檔：A 開檔 → B 列出（雲端），打開時才下載內容', async () => {
  await open(A.page, '/tab', 'guitar');
  await A.page.getByTestId('tab-file-input').setInputFiles({ name: TAB_NAME, mimeType: 'application/vnd.recordare.musicxml+xml', buffer: tabBytes });
  await expect.poll(async () => live(await serverItems(db, SUBJECT, 'tabFile')).filter((i) => i.has_blob).length, { timeout: 20_000 }).toBe(1);
  await settled(A.page);

  const blobGets = () => B.requests.filter((r) => r.startsWith('GET /api/sync/blobs/tabFile/')).length;
  await open(B.page, '/tab', 'guitar');
  await settled(B.page);
  const recent = B.page.locator('.tab-recent-open').filter({ hasText: TAB_NAME });
  await expect(recent).toContainText('雲端');
  expect(blobGets()).toBe(0);
  expect((await localTabs(B.page)).find((t) => t.name === TAB_NAME)).toMatchObject({ cloud: true, size: 0 });

  await recent.click();
  await expect.poll(async () => (await localTabs(B.page)).find((t) => t.name === TAB_NAME)).toMatchObject({ cloud: false, size: tabBytes.length });
  expect(blobGets()).toBe(1);
});

test('和弦練習紀錄：A 存一次 → B 看得到', async () => {
  const id = await addPractice(A.page, `練習 ${RUN}`);
  await expect.poll(async () => live(await serverItems(db, SUBJECT, 'chordPractice')).map((i) => i.item_id)).toContain(id);
  await poke(B.page);
  await expect.poll(async () => (await localPractice(B.page)).map((p) => p.id)).toContain(id);
  await settled(B.page);
  await settled(A.page);
});

test('連不上：佇列重新整理後還在，恢復後送出', async () => {
  await A.page.route('**/api/sync/**', (route) => route.abort('internetdisconnected'));
  const id = await saveSheet(A.page, { title: `離線 ${RUN}`, text: '[C]離線時存的' });
  await expect.poll(async () => (await syncStatus(A.page)).phase, { timeout: 15_000 }).toBe('error');
  expect(await storedPending(A.page)).toBeGreaterThan(0);

  await A.page.reload();
  await expect.poll(async () => (await syncStatus(A.page)).phase, { timeout: 15_000 }).toBe('error');
  expect(await storedPending(A.page)).toBeGreaterThan(0);
  expect((await sheetsOnServer()).map((i) => i.item_id)).not.toContain(id);

  await A.page.unrouteAll({ behavior: 'wait' });
  await poke(A.page);
  await settled(A.page);
  expect(await storedPending(A.page)).toBe(0);
  expect((await sheetsOnServer()).map((i) => i.item_id)).toContain(id);
});

test('匯出：NDJSON 含帳號、同步項目（blob 是 base64）、練習人', async () => {
  const res = await A.page.request.get('/api/account/export');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-disposition']).toMatch(/attachment; filename="arpeglow-export-/);
  const lines = (await res.text())
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Record<string, unknown>);
  expect(lines[0].type).toBe('account');
  const items = lines.filter((l) => l.type === 'syncItem');
  const expected = live(await serverItems(db, SUBJECT));
  expect(items.map((i) => `${i.collection}/${i.id}`).sort()).toEqual(expected.map((i) => `${i.collection}/${i.item_id}`).sort());
  const song = items.find((i) => i.collection === 'song')!;
  expect(song.blob).toBe(SONG.toString('base64'));
  const tab = items.find((i) => i.collection === 'tabFile')!;
  expect(Buffer.from(String(tab.blob), 'base64').equals(tabBytes)).toBe(true);
  expect(items.find((i) => i.collection === 'chordSheet')!.blob).toBeNull();
  expect(lines.filter((l) => l.type === 'practicePlayer')).toHaveLength(1);
});

/** 兩台本機資料的摘要：和弦譜、練習紀錄、曲子、TAB 檔的 id（排序過） */
async function localIds(page: Page) {
  const [sheets, practice, songs, tabs] = await Promise.all([localSheets(page), localPractice(page), localSongs(page), localTabs(page)]);
  return {
    chordSheet: sheets.map((s) => s.id).sort(),
    chordPractice: practice.map((s) => s.id).sort(),
    song: songs.map((s) => s.key).sort(),
    tabFile: tabs.map((s) => s.id).sort(),
  };
}

async function serverIds() {
  const items = live(await serverItems(db, SUBJECT));
  const of = (c: string) => items.filter((i) => i.collection === c).map((i) => i.item_id).sort();
  return { chordSheet: of('chordSheet'), chordPractice: of('chordPractice'), song: of('song'), tabFile: of('tabFile') };
}

test('登出保留再登入：不會重複；登出清除：裝置清空，再登入全部拉回來', async () => {
  await open(A.page, '/chords', 'guitar');
  await settled(A.page);
  const before = await serverIds();
  const versionBefore = Math.max(...(await serverItems(db, SUBJECT)).map((i) => i.version));
  expect(await localIds(A.page)).toEqual(before);

  // A：登出並保留 → 資料還在 → 同一個帳號再登入（adoption）：內容一樣的不會變成衝突副本或重複
  await signOut(A.page, false);
  expect(await localIds(A.page)).toEqual(before);
  await signIn(A.page, SUBJECT);
  // 保留下來的資料變回匿名：再登入時先問要不要併進帳號（§7.5）
  await answerAdoption(A.page, true);
  await settled(A.page);
  expect(await serverIds()).toEqual(before);
  expect(await localIds(A.page)).toEqual(before);
  expect((await sheetsOnServer()).filter((i) => String(i.data?.title).includes('（衝突副本）'))).toHaveLength(1);
  // adoption 只拉、不重寫一樣的內容
  expect(Math.max(...(await serverItems(db, SUBJECT)).map((i) => i.version))).toBe(versionBefore);

  // B：登出並清除 → 四個儲存都空了 → 再登入全部拉回來（TAB 檔只列 meta，內容在雲端）
  await open(B.page, '/chords', 'guitar');
  await settled(B.page);
  await signOut(B.page, true);
  expect(await localIds(B.page)).toEqual({ chordSheet: [], chordPractice: [], song: [], tabFile: [] });
  expect(await storedPending(B.page)).toBe(0);
  await signIn(B.page, SUBJECT);
  await settled(B.page);
  expect(await localIds(B.page)).toEqual(before);
  expect((await localTabs(B.page)).every((t) => t.cloud)).toBe(true);
  expect(await serverIds()).toEqual(before);
});

test('刪除帳號：伺服器上的同步項目、練習人、session 全部刪掉', async () => {
  const accountId = await accountIdOf(db, SUBJECT);
  expect(accountId).toBeTruthy();
  expect(live(await serverItems(db, SUBJECT)).length).toBeGreaterThan(0);

  await A.page.goto('/account');
  await A.page.getByRole('button', { name: '刪除帳號…' }).click();
  const dialog = A.page.getByRole('dialog', { name: '刪除帳號' });
  await dialog.getByRole('textbox').fill('刪除');
  await dialog.getByRole('button', { name: '永久刪除帳號' }).click();
  await expect(A.page).toHaveURL(/\/$/);

  const count = async (sql: string) => Number((await db.query(sql, [accountId])).rows[0].n);
  expect(await count(`SELECT count(*) AS n FROM accounts WHERE id = $1`)).toBe(0);
  expect(await count(`SELECT count(*) AS n FROM sync_items WHERE account_id = $1`)).toBe(0);
  expect(await count(`SELECT count(*) AS n FROM practice_players WHERE account_id = $1`)).toBe(0);
  expect(await count(`SELECT count(*) AS n FROM account_sessions WHERE account_id = $1`)).toBe(0);
  expect(await count(`SELECT count(*) AS n FROM account_identities WHERE account_id = $1`)).toBe(0);
  // 認領過的練習人跟著帳號刪掉（不是變回匿名）
  expect(Number((await db.query(`SELECT count(*) AS n FROM practice_players WHERE visitor_id = ANY($1::uuid[])`, [visitorIds])).rows[0].n)).toBe(0);

  // B 的 session 也失效了：下一次同步拿到 401，變成沒登入
  await B.page.reload();
  await expect(B.page.getByRole('button', { name: '登入', exact: true })).toBeVisible();
});

test('功能關閉（沒有 provider）：除了 /api/config 不發任何 /api/sync、/api/account 請求', async ({ browser }) => {
  const C = await newDevice(browser);
  try {
    // 同一個伺服器，只把 /api/config 的 providers 改成空的（伺服器端的開關另有單元測試）
    await C.page.route('**/api/config', async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      await route.fulfill({ response: res, json: { ...body, account: { providers: [] } } });
    });
    await C.page.goto('/chords');
    await expect(C.page.getByRole('heading', { level: 1, name: '練習' })).toBeVisible();
    await expect(C.page.getByTestId('continue-song')).toBeVisible();
    await expect(C.page.getByRole('button', { name: '登入', exact: true })).toHaveCount(0);
    await saveSheet(C.page, { title: `關閉 ${RUN}`, text: '[C]不會上傳' });
    await addPractice(C.page, `關閉 ${RUN}`);
    // 本機修改後 2 秒才會同步（debounce）：多等一點再確認一個請求都沒有
    await C.page.waitForTimeout(3_000);
    await C.page.reload();
    await C.page.waitForTimeout(1_000);
    expect(C.requests).toEqual([]);
    expect((await syncStatus(C.page)).active).toBe(false);
  } finally {
    await C.context.close();
  }
});
