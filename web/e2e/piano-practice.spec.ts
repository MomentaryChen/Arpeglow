/**
 * 鋼琴跟彈練習：在 /midi 開 MIDI 檔按「🎯 跟彈練習」，用螢幕鍵盤（滑鼠）、電腦鍵盤或假的 Web MIDI 琴彈，
 * 練完顯示成績、存到伺服器（page.route 假的 /api/practice/*，存在記憶體裡），/practice 練習紀錄看得到。
 * （/practice 是練習紀錄頁；跟彈本身在 /midi。）一律無視窗；console.error / pageerror 一律判失敗。
 */
import { expect, test, midiFixture, mockPianoApi, startAsPiano, TWO_HANDS, type ApiCalls } from './piano-helpers';
import type { Page } from '@playwright/test';

/** 鋼琴鍵盤上的某個鍵（aria-label 是「MIDI 60」或「MIDI 60，電腦鍵盤 A」） */
const key = (page: Page, pitch: number) =>
  page.getByRole('group', { name: /鋼琴鍵盤/ }).getByRole('button', { name: new RegExp(`^MIDI ${pitch}(\\D|$)`) });
const bar = (page: Page) => page.getByRole('group', { name: '跟彈練習' });
const result = (page: Page) => page.locator('.practice-result');

/** 開練習頁、開測試曲，練右手（4 組，每組一個音：C4 D4 E4 G4） */
async function openSong(page: Page, path = '/midi') {
  await page.goto(path);
  await expect(page.locator('.song-stage .midi-info .count')).toContainText('歡樂頌');
  await page.getByRole('button', { name: '換一首' }).click();
  await page.locator('#midi-panel-file .dropzone input[type=file]').setInputFiles({ name: TWO_HANDS.name, mimeType: 'audio/midi', buffer: midiFixture() });
  await expect(page.locator('.song-stage .midi-info .count')).toHaveText(TWO_HANDS.title);
  await page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('右手').check();
}

async function startPractice(page: Page) {
  await page.getByRole('button', { name: '🎯 跟彈練習' }).click();
  await expect(bar(page)).toBeVisible();
  await expect(bar(page)).toContainText('1 / 4 組');
}

/** 等播放停在這一組（「等你彈：…」）再彈 */
async function waitFor(page: Page, name: string) {
  await expect(bar(page).locator('.practice-hint')).toContainText(`等你彈：${name}`, { timeout: 10_000 });
}

function expectSaved(calls: ApiCalls) {
  expect(calls.sessions).toHaveLength(1);
  const s = calls.sessions[0];
  expect(s).toMatchObject({ songTitle: TWO_HANDS.title, hand: 'right', startStep: 0, steps: 4, totalSteps: 4 });
  expect(s.songKey).toBeTruthy();
  return s;
}

test('用滑鼠點螢幕鍵盤跟彈右手：彈錯一個音，成績 80%，存起來，練習紀錄頁看得到', async ({ page }) => {
  const calls = await mockPianoApi(page);
  await startAsPiano(page);
  await openSong(page);
  await startPractice(page);

  await waitFor(page, 'C4');
  await key(page, 60).click();
  await waitFor(page, 'D4');
  // 按錯：曲子裡沒有的音
  await key(page, 61).click();
  await key(page, 62).click();
  await waitFor(page, 'E4');
  await key(page, 64).click();
  await waitFor(page, 'G4');
  await key(page, 67).click();

  // 彈完最後一組就出成績（不必等曲子播完）
  await expect(result(page)).toBeVisible();
  await expect(result(page)).toContainText('練習完成');
  // dt 要整個相同：存完之後下面的歷史會多一個「最佳正確率」
  const stat = (name: string) => result(page).locator('dl > div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${name}$`) }) }).locator('dd');
  await expect(stat('正確率')).toHaveText('80%');
  await expect(stat('一次就彈對')).toHaveText('3 / 4 組');
  await expect(stat('彈對的音')).toHaveText('4');
  await expect(stat('錯音')).toHaveText('1');
  // 彈錯的地方可以點來循環
  await expect(result(page).locator('.practice-misses')).toContainText('C♯4');

  // 存到伺服器，下面列出這首曲子的歷史
  await expect(result(page)).toContainText('✓ 已記錄到「我」');
  const s = expectSaved(calls);
  expect(s).toMatchObject({ correct: 4, wrong: 1, cleanSteps: 3, misses: [61] });
  await expect(result(page).locator('.song-history-table tbody tr')).toHaveCount(1);
  await expect(result(page).locator('.song-history-best')).toContainText('80%');

  // 練習紀錄頁
  await result(page).getByRole('link', { name: '所有練習紀錄 →' }).click();
  await expect(page).toHaveURL(/\/practice$/);
  await expect(page.getByRole('heading', { level: 1, name: '練習紀錄' })).toBeVisible();
  const row = page.locator('.practice-log-table tbody tr').first();
  await expect(row).toContainText(TWO_HANDS.title);
  await expect(row.locator('td').nth(1)).toHaveText('1'); // 練習次數
  await expect(row.locator('td').nth(2)).toHaveText('1'); // 完整彈完
  await expect(row.locator('td').nth(3)).toHaveText('80%');
  // 展開看這首的歷史
  await row.getByRole('button', { name: new RegExp(TWO_HANDS.title) }).click();
  await expect(page.locator('.practice-log-detail .song-history-table tbody tr')).toHaveCount(1);
  await expect(page.locator('.practice-log-detail')).toContainText('C♯4');
});

test('用電腦鍵盤跟彈（A S D G）：全對 100%；結束練習回到一般試聽', async ({ page }) => {
  const calls = await mockPianoApi(page);
  await startAsPiano(page);
  await openSong(page);
  // 鍵帽字：A = C4
  await expect(key(page, 60)).toHaveAccessibleName('MIDI 60，電腦鍵盤 A');
  await startPractice(page);

  for (const [letter, name] of [
    ['a', 'C4'],
    ['s', 'D4'],
    ['d', 'E4'],
    ['g', 'G4'],
  ]) {
    await waitFor(page, name);
    await page.keyboard.press(letter);
  }
  await expect(result(page).locator('dd').first()).toHaveText('100%');
  await expect(result(page)).toContainText('✓ 已記錄到「我」');
  expect(expectSaved(calls)).toMatchObject({ correct: 4, wrong: 0, cleanSteps: 4 });

  await bar(page).getByRole('button', { name: '結束練習' }).click();
  await expect(bar(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: '🎯 跟彈練習' })).toBeVisible();
});

test('還沒同意隱私權政策：練完不存，按「同意並記錄」才存；練習紀錄頁也先請你同意', async ({ page }) => {
  const calls = await mockPianoApi(page);
  await startAsPiano(page, { consented: false });

  await page.goto('/practice');
  await expect(page.getByRole('heading', { level: 1, name: '練習紀錄' })).toBeVisible();
  await expect(page.getByRole('button', { name: '同意並開始記錄' })).toBeVisible();

  await openSong(page);
  await startPractice(page);
  for (const [pitch, name] of [
    [60, 'C4'],
    [62, 'D4'],
    [64, 'E4'],
    [67, 'G4'],
  ] as const) {
    await waitFor(page, name);
    await key(page, pitch).click();
  }
  await expect(result(page)).toContainText('練習完成');
  await expect(result(page)).toContainText('請先同意');
  expect(calls.sessions).toHaveLength(0);
  // 同意前不在裝置上產生 ID
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.visitorId'))).toBeNull();

  await result(page).getByRole('button', { name: '同意並記錄' }).click();
  await expect(result(page)).toContainText('✓ 已記錄到「我」');
  expectSaved(calls);

  await page.goto('/practice');
  await expect(page.locator('.practice-log-table')).toContainText(TWO_HANDS.title);
});

test('Web MIDI（開發用的假琴 ?midimock）：連接後從琴彈進來也能跟彈', async ({ page }) => {
  const calls = await mockPianoApi(page);
  await startAsPiano(page);
  await openSong(page, '/midi?midimock');

  // 「彈奏 / 錄音」分頁連接鋼琴
  await page.getByRole('button', { name: '換一首' }).click();
  await page.getByRole('tab', { name: /彈奏 \/ 錄音/ }).click();
  await page.getByRole('button', { name: '連接鋼琴 / 電子琴' }).click();
  const device = page.getByRole('region', { name: '連接鋼琴' });
  await device.getByLabel('從琴彈進來（輸入）').selectOption({ label: '模擬鋼琴（開發用）' });
  await expect(page.locator('.midi-status-chip.on')).toContainText('已連接：模擬鋼琴（開發用）');
  await page.getByRole('button', { name: '收合' }).click();

  await startPractice(page);
  const send = (data: number[]) => page.evaluate((d) => (window as unknown as { midiMock: { send(d: number[]): void } }).midiMock.send(d), data);
  for (const [pitch, name] of [
    [60, 'C4'],
    [62, 'D4'],
    [64, 'E4'],
    [67, 'G4'],
  ] as const) {
    await waitFor(page, name);
    await send([0x90, pitch, 100]);
    await send([0x80, pitch, 0]);
  }
  await expect(result(page).locator('dd').first()).toHaveText('100%');
  await expect(result(page)).toContainText('✓ 已記錄到「我」');
  expectSaved(calls);
});
