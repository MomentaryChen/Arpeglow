/**
 * 入門課程：曲庫（/midi）與練習頁（/chords）的課程目錄、每種樂器開一課、練完標成完成、試玩不算。一律無視窗。
 * 設定 COURSE_SHOTS=<資料夾> 會順便存截圖。
 */
import type { Page } from '@playwright/test';
import { fakeMic, setMic } from './chord-mic';
import { player } from './chord-page';
import { connectMockPiano, expect, learnButton, mockPianoApi, sendMock, songTitle, startAsPiano, test } from './piano-helpers';

const SHOTS = process.env.COURSE_SHOTS;
const KEY = 'yt2midi.courseProgress';
const lesson = (page: Page, id: string) => page.locator(`[data-lesson="${id}"]`);
const result = (page: Page) => page.getByTestId('lesson-result');
const progress = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}') as Record<string, { score: number; mode: string }>, KEY);
/** 「今天練了多久」記到的輪數（practiceDays.ts） */
const runsToday = (page: Page, instrument: string) =>
  page.evaluate(
    (i) => Object.values(JSON.parse(localStorage.getItem('yt2midi.practiceDays') ?? '{}') as Record<string, Record<string, { runs: number }>>).reduce((n, d) => n + (d[i]?.runs ?? 0), 0),
    instrument,
  );
const noSidewaysScroll = async (page: Page) => expect(await page.evaluate(() => (scrollTo(500, scrollY), scrollX))).toBe(0);

async function asStrings(page: Page, instrument: 'guitar' | 'ukulele', seed: Record<string, string> = {}) {
  await mockPianoApi(page);
  await page.addInitScript(
    ({ inst, extra }) => {
      if (sessionStorage.getItem('e2e.seeded')) return;
      sessionStorage.setItem('e2e.seeded', '1');
      localStorage.setItem('yt2midi.instrument', inst);
      for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, v);
    },
    { inst: instrument, extra: seed },
  );
}

/** 第一課：Mi Re Do、Mi Re Do、Do×4 Re×4、Mi Re Do，兩遍 */
const BUNS = [64, 62, 60, 64, 62, 60, 60, 60, 60, 60, 62, 62, 62, 62, 64, 62, 60];

test('鋼琴：曲庫開第一課，用接上的琴彈完，標成完成，成績直接到下一課', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page, { input: 'midi' });
  await page.goto('/midi?midimock');
  await expect(page.getByTestId('course-count')).toHaveText('完成 0／10 課');
  await expect(lesson(page, 'piano-hot-cross-buns')).toHaveAttribute('data-state', 'next');
  await lesson(page, 'piano-hot-cross-buns').getByRole('link').click();
  await expect(songTitle(page)).toHaveText('熱十字麵包 Hot Cross Buns');
  await expect(page.getByTestId('song-page')).toContainText('入門課程第 1 課：右手三個音');
  await connectMockPiano(page);
  await learnButton(page).click();
  await expect(page.getByTestId('practice-stage')).toBeVisible();
  for (const pitch of [...BUNS, ...BUNS]) {
    await sendMock(page, [0x90, pitch, 90]);
    await sendMock(page, [0x80, pitch, 0]);
  }
  await expect(result(page)).toHaveAttribute('data-passed', 'true');
  await expect(result(page)).toContainText('入門課程第 1 課完成');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/piano-result.png` });
  expect((await progress(page))['piano-hot-cross-buns']).toMatchObject({ score: 1, mode: 'wait' });
  // 上課的時間也算進今天的練習
  await expect.poll(() => runsToday(page, 'piano')).toBe(1);

  await result(page).getByRole('link', { name: /^下一課：瑪莉有隻小綿羊/ }).click();
  await expect(songTitle(page)).toContainText('瑪莉有隻小綿羊');
  await page.getByRole('button', { name: '回曲庫' }).click();
  await expect(lesson(page, 'piano-hot-cross-buns')).toHaveAttribute('data-state', 'done');
  await expect(lesson(page, 'piano-mary')).toHaveAttribute('data-state', 'next');
  await expect(page.getByTestId('course-count')).toHaveText('完成 1／10 課');
});

test('鋼琴：電腦鍵盤彈完是試玩，不算完成；後面的課不鎖，?lesson= 直接打開', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page, { input: 'screen' });
  await page.goto('/midi?lesson=piano-hot-cross-buns');
  await expect(songTitle(page)).toHaveText('熱十字麵包 Hot Cross Buns');
  await learnButton(page).click();
  await expect(page.getByTestId('practice-stage')).toBeVisible();
  const keys: Record<number, string> = { 60: 'a', 62: 's', 64: 'd' };
  for (const pitch of [...BUNS, ...BUNS]) await page.keyboard.press(keys[pitch]);
  await expect(result(page)).toHaveAttribute('data-miss', 'trial');
  expect(await progress(page)).toEqual({});

  await page.goto('/midi?lesson=piano-minuet-g');
  await expect(songTitle(page)).toContainText('小步舞曲');
  // 不認得的課：照平常打開曲庫
  await page.goto('/midi?lesson=nope');
  await expect(page.getByTestId('continue-song')).toContainText('歡樂頌');
});

for (const [instrument, id, next] of [
  ['guitar', 'guitar-tab-frere-jacques', '布拉姆斯搖籃曲'],
  ['ukulele', 'ukulele-tab-lightly-row', '友誼萬歲'],
] as const) {
  test(`${instrument}：TAB 旋律課在指板上彈完，練習頁標成完成`, async ({ page }) => {
    await asStrings(page, instrument, { 'yt2midi.showFretboard': '1' });
    await page.goto(`/tab?lesson=${id}`);
    await expect(page.locator('.midi-info')).toContainText('入門課程第 6 課');
    await expect(page).toHaveURL(new RegExp(`lesson=${id}$`));
    await page.getByTestId('prepare-start').click();
    const target = page.locator('.fretboard-cell.target').first();
    await expect(target).toBeVisible();
    // 一直點亮著的格子，直到成績出來
    await expect(async () => {
      for (let i = 0; i < 60 && (await result(page).count()) === 0; i++) await target.click({ timeout: 500 }).catch(() => {});
      expect(await result(page).count()).toBe(1);
    }).toPass({ timeout: 25_000 });
    await expect(result(page)).toHaveAttribute('data-passed', 'true');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${instrument}-tab-result.png` });
    expect(Object.keys(await progress(page))).toEqual([id]);
    await expect.poll(() => runsToday(page, instrument)).toBe(1);
    await result(page).getByRole('link', { name: /^下一課/ }).click();
    await expect(page.locator('.midi-info .count')).toContainText(next);
    await page.goto('/chords');
    await expect(lesson(page, id)).toHaveAttribute('data-state', 'done');
  });
}

test('烏克麗麗：和弦課開麥克風彈完，標成完成；沒開麥克風不算', async ({ page }) => {
  test.setTimeout(90_000);
  const OFFSET = 0.15;
  await fakeMic(page, OFFSET);
  await asStrings(page, 'ukulele', { 'yt2midi.chordLatency': JSON.stringify({ ms: 170, spreadMs: 5, used: 8, at: 1 }) });
  await page.goto('/chords');
  await expect(page.getByTestId('course-count')).toHaveText('完成 0／7 課');
  await expect(lesson(page, 'ukulele-mary')).toContainText('C G7');
  await lesson(page, 'ukulele-mary').getByRole('link').click();
  await expect(page).toHaveURL(/\/chords\/play\?lesson=ukulele-mary$/);
  await expect(player(page)).toContainText('瑪莉有隻小綿羊');
  await expect(player(page)).toContainText('入門課程・');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ukulele-lesson.png`, fullPage: true });

  // 快一點，兩輪不用等太久
  for (let i = 0; i < 8; i++) await page.getByRole('button', { name: '快一點' }).click();
  await page.getByTestId('cp-play').click();
  await expect(result(page)).toHaveAttribute('data-miss', 'unjudged', { timeout: 20_000 });

  await page.getByTestId('cp-back-sheet').click();
  // 狀態列的「開始聽」先打開準備卡
  await page.getByRole('button', { name: '開始聽' }).click();
  await page.getByTestId('prepare-mic').click();
  await expect(player(page)).toHaveAttribute('data-mic', 'on');
  await setMic(page, { clicks: 0 });
  await page.getByTestId('cp-play').click();
  await expect(result(page)).toHaveAttribute('data-passed', 'true', { timeout: 20_000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ukulele-result.png` });
  expect((await progress(page))['ukulele-mary'].mode).toBe('chords');
  await expect.poll(() => runsToday(page, 'ukulele')).toBe(2);
  await expect(result(page).getByRole('link')).toHaveAttribute('href', '/chords/play?lesson=ukulele-jingle-bells');
  await page.goto('/chords');
  await expect(lesson(page, 'ukulele-mary')).toHaveAttribute('data-state', 'done');
  await expect(lesson(page, 'ukulele-jingle-bells')).toHaveAttribute('data-state', 'next');
});

test('吉他：刷和弦、TAB 旋律各有自己的下一課；課程建議的刷法不會改掉平常的設定', async ({ page }) => {
  await asStrings(page, 'guitar', { [KEY]: JSON.stringify({ 'guitar-drunken-sailor': { at: 1, score: 0.8, mode: 'chords' } }) });
  await page.goto('/chords');
  await expect(lesson(page, 'guitar-drunken-sailor')).toHaveAttribute('data-state', 'done');
  await expect(lesson(page, 'guitar-london-bridge')).toHaveAttribute('data-state', 'next');
  await expect(lesson(page, 'guitar-tab-frere-jacques')).toHaveAttribute('data-state', 'next');
  await lesson(page, 'guitar-red-river-valley').getByRole('link').click();
  await expect(player(page)).toContainText('紅河谷');
  await page.getByTestId('cp-settings-open').click();
  const strum = page.getByTestId('cp-settings').getByLabel('刷法');
  await expect(strum).toHaveValue('folk');
  await strum.selectOption('down');
  await expect(strum).toHaveValue('down');
  // 「最近看過」、「最近練習」用 ?demo=<課的 id> 連回來
  await page.goto('/chords/play?demo=guitar-silent-night');
  await expect(player(page)).toContainText('平安夜');
  await page.getByTestId('cp-settings-open').click();
  await expect(strum).toHaveValue('down');
});

test('首頁的入門課程連到練習頁那一段', async ({ page }) => {
  await asStrings(page, 'guitar');
  await page.goto('/');
  await page.getByRole('link', { name: '從第一課開始 →' }).click();
  await expect(page.getByTestId('course')).toBeInViewport();
});

for (const instrument of ['piano', 'guitar', 'ukulele'] as const)
  for (const width of [1280, 360])
    test(`${instrument} ${width}px：課程目錄放得下，每一課好點`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      if (instrument === 'piano') {
        await mockPianoApi(page);
        await startAsPiano(page);
      } else await asStrings(page, instrument);
      await page.goto(instrument === 'piano' ? '/midi' : '/chords');
      await expect(page.getByTestId('course')).toBeVisible();
      await noSidewaysScroll(page);
      for (const a of await page.locator('.course-list a').all()) expect((await a.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      if (SHOTS) await page.getByTestId('course').screenshot({ path: `${SHOTS}/${instrument}-${width}.png` });
    });
