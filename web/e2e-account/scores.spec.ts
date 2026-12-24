/**
 * 跟彈成績與段落熟練度的同步（docs/account-sync-design.md §7.1、§7.5）：真的後端 + PostgreSQL + stub provider，一律無視窗。
 * - 兩台裝置：A 練完的，B 開著的 /practice 不用重新整理就看得到（吉他等待與節奏、鋼琴節奏）
 * - 網頁更新前就在這台的成績：問過才上傳；其他資料與新的成績不等回答
 * - 登出：保留的不再送；清除的三份都清掉
 */
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import type pg from 'pg';
import { answerAdoption, live, newDevice, open, poke, saveSheet, serverItems, settled, signIn, signOut, type Device } from './syncHelpers';

const DATABASE_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const RUN = randomBytes(4).toString('hex');
const subjects: string[] = [];
const newSubject = () => {
  const s = `e2e-${RUN}-scores-${subjects.length}`;
  subjects.push(s);
  return s;
};

test.skip(!DATABASE_URL, '沒有 TEST_DATABASE_URL / DATABASE_URL');
test.setTimeout(90_000);

let db: pg.Client;

test.beforeAll(async () => {
  if (!DATABASE_URL) return;
  const { default: pgm } = await import('pg');
  db = new pgm.Client({ connectionString: DATABASE_URL });
  await db.connect();
});

test.afterAll(async () => {
  if (!db) return;
  try {
    await db.query(`DELETE FROM accounts WHERE id IN (SELECT account_id FROM account_identities WHERE provider = 'stub' AND subject = ANY($1))`, [subjects]);
  } finally {
    await db.end();
  }
});

const KEYS = ['yt2midi.pianoRhythmScores', 'yt2midi.stringWaitScores', 'yt2midi.sectionMastery'];
const rhythm = (id: string, title: string, part: object = {}) => ({
  id, title, songKey: `song-${id}`, hand: 'both', rate: 1, level: 'standard', at: Date.now(), judged: 4, onTime: 3, early: 1, late: 0, missed: 0, wrong: 0, meanOffsetMs: 5, ...part,
});
const GUITAR = { instrument: 'guitar', method: 'melody' };

/** 練完一次：跟練習畫面呼叫的是同一個函式 */
const saveRhythm = (page: Page, score: object) =>
  page.evaluate(async (r) => {
    (await (window as any).__imp('/src/transcribe/rhythmScores.ts')).saveRhythmScore(r);
  }, score);
const saveWait = (page: Page, id: string, title: string) =>
  page.evaluate(
    async ([id, title]) => {
      (await (window as any).__imp('/src/transcribe/waitScores.ts')).saveWaitScore({
        id, title, songKey: `song-${id}`, instrument: 'guitar', method: 'chords', at: Date.now(), accuracy: 0.8, correct: 8, wrong: 2, steps: 4, cleanSteps: 3, startStep: 0, totalSteps: 4, elapsedMs: 5000,
      });
    },
    [id, title],
  );
const saveMastery = (page: Page, list: (number[] | null)[]) =>
  page.evaluate(async (l) => {
    (await (window as any).__imp('/src/transcribe/sectionMastery.ts')).saveMastery('song|both|wait', 'sig', l);
  }, list);
const localMastery = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('yt2midi.sectionMastery') ?? '{}')['song|both|wait']?.s ?? null);

const ids = async (subject: string, c: string) => live(await serverItems(db, subject, c)).map((i) => i.item_id);

test('A 練完，B 開著的練習紀錄頁就看得到：吉他（等待、節奏）、鋼琴節奏；段落熟練度兩邊合併', async ({ browser }) => {
  const subject = newSubject();
  const A = await newDevice(browser);
  const B = await newDevice(browser);
  try {
    await A.page.goto('/chords');
    await signIn(A.page, subject);
    await settled(A.page);
    await signIn(B.page, subject);
    await open(B.page, '/practice', 'guitar');
    await settled(B.page);
    await expect(B.page.getByTestId('string-wait-empty')).toBeVisible();
    await expect(B.page.locator('.string-log')).toContainText('私人同步到你的帳號');

    await saveWait(A.page, 'w1', '吉他等待曲');
    await saveRhythm(A.page, rhythm('g1', '吉他節奏曲', GUITAR));
    await saveRhythm(A.page, rhythm('p1', '鋼琴節奏曲'));
    await saveMastery(A.page, [[0.5], null]);
    await expect.poll(async () => (await ids(subject, 'rhythmScore')).sort()).toEqual(['g1', 'p1']);
    await settled(A.page);

    await poke(B.page);
    await expect(B.page.getByTestId('string-wait-row')).toContainText('吉他等待曲');
    await expect(B.page.getByTestId('string-log-row')).toHaveCount(1);
    await expect(B.page.getByTestId('string-log-row')).toContainText('吉他節奏曲');
    await settled(B.page);

    await open(B.page, '/practice', 'piano');
    const piano = B.page.getByTestId('piano-rhythm-log');
    await expect(piano.getByTestId('string-log-row')).toHaveCount(1);
    await expect(piano).toContainText('鋼琴節奏曲');
    await expect(piano).toContainText('75%（標準）');

    // B 接著練另一段 → A 兩段都有
    expect(await localMastery(B.page)).toEqual([[0.5], null]);
    await settled(B.page);
    await saveMastery(B.page, [[0.5], [0.9]]);
    await expect.poll(async () => live(await serverItems(db, subject, 'sectionMastery'))[0]?.data?.s).toEqual([[0.5], [0.9]]);
    await poke(A.page);
    await expect.poll(() => localMastery(A.page)).toEqual([[0.5], [0.9]]);
  } finally {
    await A.context.close();
    await B.context.close();
  }
});

/** 已經同步過的裝置，換成上一版網頁留下的狀態（沒有 introduced、cursors），本機有當時的成績 */
async function upgradedDevice(d: Device, subject: string) {
  await signIn(d.page, subject);
  await settled(d.page);
  await d.page.goto('/about');
  await settled(d.page);
  await d.page.evaluate(async () => {
    const st = await (await (window as any).__imp('/src/sync/idbState.ts')).syncState();
    const s = await st.load();
    delete s.introduced;
    delete s.cursors;
    await st.save(s);
  });
  await d.page.evaluate((r) => localStorage.setItem('yt2midi.pianoRhythmScores', JSON.stringify([r])), rhythm('old', '更新前練的'));
  d.requests.length = 0;
  await d.page.goto('/chords');
}

const dialog = (page: Page) => page.getByRole('dialog', { name: '要把這台裝置上的資料併進帳號嗎？' });
const scorePuts = (d: Device) => d.requests.filter((r) => r.startsWith('PUT /api/sync/items/rhythmScore/')).map((r) => r.split('/').pop());

for (const merge of [false, true]) {
  test(`更新前就在這台的成績：沒回答不上傳，其他資料照常同步；選${merge ? '併進' : '只留在這台'}`, async ({ browser }) => {
    const subject = newSubject();
    const d = await newDevice(browser);
    try {
      await upgradedDevice(d, subject);
      await expect(dialog(d.page)).toBeVisible();
      await expect(dialog(d.page).getByTestId('adopt-counts').locator('li')).toHaveText(['跟彈成績（節奏模式） 1 筆']);
      // 對話框開著：新的成績、和弦譜照常送，原有的不送
      await saveRhythm(d.page, rhythm('new', '更新後練的'));
      const sheet = await saveSheet(d.page, { title: `更新後 ${RUN}`, text: '[C]' });
      await expect.poll(() => ids(subject, 'rhythmScore')).toEqual(['new']);
      await expect.poll(() => ids(subject, 'chordSheet')).toEqual([sheet]);
      expect(scorePuts(d)).toEqual(['new']);

      // 沒回答就重新整理：再問一次
      await d.page.reload();
      await answerAdoption(d.page, merge);
      if (merge) await expect.poll(async () => (await ids(subject, 'rhythmScore')).sort()).toEqual(['new', 'old']);
      await settled(d.page);

      await d.page.reload();
      await settled(d.page);
      await expect(dialog(d.page)).toHaveCount(0);
      expect((await ids(subject, 'rhythmScore')).sort()).toEqual(merge ? ['new', 'old'] : ['new']);
      await open(d.page, '/practice', 'piano');
      await expect(d.page.getByTestId('piano-rhythm-log').getByTestId('string-log-row')).toHaveCount(2);
    } finally {
      await d.context.close();
    }
  });
}

test('登出保留：成績還在，之後練的不送；再登入會問；登出清除：三份都清掉', async ({ browser }) => {
  const subject = newSubject();
  const d = await newDevice(browser);
  try {
    await signIn(d.page, subject);
    await settled(d.page);
    await saveRhythm(d.page, rhythm('r1', '第一次', GUITAR));
    await expect.poll(() => ids(subject, 'rhythmScore')).toEqual(['r1']);
    await settled(d.page);
    await signOut(d.page, false);
    d.requests.length = 0;
    await saveRhythm(d.page, rhythm('r2', '登出後練的', GUITAR));
    // 本機修改後 2 秒才會同步（debounce）：多等一點再確認一個請求都沒有
    await d.page.waitForTimeout(3_000);
    expect(d.requests).toEqual([]);
    await open(d.page, '/practice', 'guitar');
    await expect(d.page.locator('.string-log')).toContainText('只存在這台裝置的瀏覽器，不會上傳');
    await expect(d.page.getByTestId('string-log-row')).toHaveCount(2);

    await signIn(d.page, subject);
    await expect(dialog(d.page).getByTestId('adopt-counts')).toContainText('跟彈成績（節奏模式） 2 筆');
    await answerAdoption(d.page, true);
    await expect.poll(async () => (await ids(subject, 'rhythmScore')).sort()).toEqual(['r1', 'r2']);
    await saveWait(d.page, 'w1', '等待曲');
    await saveMastery(d.page, [[1]]);
    await settled(d.page);
    await signOut(d.page, true);
    expect(await d.page.evaluate((ks) => ks.map((k) => localStorage.getItem(k)), KEYS)).toEqual([null, null, null]);
    expect((await ids(subject, 'rhythmScore')).sort()).toEqual(['r1', 'r2']);
  } finally {
    await d.context.close();
  }
});
