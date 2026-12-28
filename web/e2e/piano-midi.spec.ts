/**
 * 鋼琴模式的練習頁（/midi）：開 MIDI 檔、試聽、各種檢視。一律無視窗；/api 用 page.route 擋掉。
 * - 進來先放示範曲；用按鈕（檔案選擇）或拖放開檔，存進「我的曲子」，重新整理後在曲庫「接著練」的最上面。
 * - 播放 / 暫停、拖進度條、播放速度、移調、哪隻手（這一頁沒有「選軌」，只顯示軌數；分手就是選左右手）。
 * - 瀑布（canvas）、五線譜（VexFlow 的 svg）、卷簾、全譜都畫得出來。
 * console.error / pageerror 一律判失敗（piano-helpers.ts 的 consoleGuard）。
 */
import {
  closeSettings,
  continueSong,
  dropFile,
  expect,
  midiFixture,
  mockPianoApi,
  openSettings,
  startAsPiano,
  test,
  TWO_HANDS,
} from './piano-helpers';
import type { Page } from '@playwright/test';

const songName = (page: Page) => page.getByTestId('song-title');
const library = (page: Page) => page.getByTestId('piano-library');
const playButton = (page: Page) => page.getByRole('region', { name: '試聽' }).getByRole('button', { name: /^(播放|暫停)$/ });
const seekbar = (page: Page) => page.getByRole('slider', { name: '播放位置' });

async function openPractice(page: Page) {
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.goto('/midi');
  await expect(page.getByRole('heading', { level: 1, name: '練習' })).toBeVisible();
  // 曲庫是空的：先放示範曲
  await expect(page.getByTestId('continue-song')).toContainText('歡樂頌');
}

/** 按曲庫的「開 MIDI 檔」選檔 */
async function openViaButton(page: Page) {
  const chooser = page.waitForEvent('filechooser');
  await library(page).getByRole('button', { name: /開 MIDI 檔/ }).click();
  await (await chooser).setFiles({ name: TWO_HANDS.name, mimeType: 'audio/midi', buffer: midiFixture() });
  await expect(songName(page)).toHaveText(TWO_HANDS.title);
}

test('進來先放示範曲；用按鈕開 MIDI 檔，存進我的曲子，重新整理後在「接著練」最上面', async ({ page }) => {
  await openPractice(page);
  // 檔案只在瀏覽器裡
  await expect(library(page).getByText('曲子只在這個瀏覽器裡讀取與儲存，不會上傳')).toBeVisible();

  await openViaButton(page);
  await expect(page.getByTestId('song-page')).toContainText(`${TWO_HANDS.notes} 個音符`);
  await expect(page.getByTestId('song-page')).toContainText('2 軌');
  // 開好檔，就到這首的歌曲頁：學（等待）／考（節奏）
  await expect(page.getByRole('group', { name: '開始練習' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^學（等待）/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^考（節奏）/ })).toBeVisible();

  // 存進我的曲子：重新整理後「接著練」最上面是這一首，不是示範曲
  await page.reload();
  await expect(page.getByTestId('continue-song')).toContainText(TWO_HANDS.title);
});

test('拖放開檔；拖進不是 MIDI 的檔案顯示錯誤，原本的曲子不受影響', async ({ page }) => {
  await openPractice(page);
  await dropFile(page, '[data-testid=piano-library]', { name: TWO_HANDS.name, mimeType: 'audio/midi', buffer: midiFixture() });
  await expect(songName(page)).toHaveText(TWO_HANDS.title);
  await expect(page.getByTestId('song-page')).toContainText(`${TWO_HANDS.notes} 個音符`);

  await page.goBack();
  await dropFile(page, '[data-testid=piano-library]', { name: 'broken.mid', mimeType: 'audio/midi', buffer: Buffer.from('not a midi file') });
  await expect(library(page)).toContainText('無法讀取這個檔案');
  await expect(page.getByTestId('continue-song')).toContainText(TWO_HANDS.title);
});

test('播放 / 暫停、拖進度條、播放速度、移調', async ({ page }) => {
  await openPractice(page);
  await openViaButton(page);

  await expect(playButton(page)).toHaveAttribute('aria-label', '播放');
  await playButton(page).click();
  await expect(playButton(page)).toHaveAttribute('aria-label', '暫停');
  // 播放線往前走
  await expect.poll(async () => Number(await seekbar(page).inputValue())).toBeGreaterThan(0.2);
  await playButton(page).click();
  await expect(playButton(page)).toHaveAttribute('aria-label', '播放');
  const paused = Number(await seekbar(page).inputValue());
  // 暫停後不再前進
  await page.waitForTimeout(300);
  expect(Number(await seekbar(page).inputValue())).toBe(paused);

  // 拖進度條：跳到 10 秒
  await seekbar(page).fill('10');
  await expect(page.getByRole('region', { name: '試聽' })).toContainText('0:10 /');

  // 播放速度：原速 → ×0.75 → ×0.5（最慢，不能再慢），再加快回原速；記在瀏覽器裡
  const speed = page.getByRole('group', { name: '開始速度' });
  await expect(speed).toContainText('原速');
  await speed.getByRole('button', { name: '放慢' }).click();
  await expect(speed).toContainText('×0.75');
  await speed.getByRole('button', { name: '放慢' }).click();
  await expect(speed).toContainText('×0.5');
  await expect(speed.getByRole('button', { name: '放慢' })).toBeDisabled();
  await page.reload();
  await continueSong(page, TWO_HANDS.title);
  await expect(speed).toContainText('×0.5');
  await speed.getByRole('button', { name: '加快' }).click();
  await speed.getByRole('button', { name: '加快' }).click();
  await expect(speed).toContainText('原速');

  // 移調：只改音高
  const transpose = (await openSettings(page, '練法')).getByRole('group', { name: '移調' });
  await transpose.getByRole('button', { name: '升一個半音' }).click();
  await expect(transpose).toContainText('+1');
  await transpose.getByRole('button', { name: '降一個半音' }).click();
  await expect(transpose.locator('b')).toHaveText('0');
});

test('瀑布、五線譜、卷簾、全譜都畫得出來；可以選練哪隻手', async ({ page }) => {
  await openPractice(page);
  await openViaButton(page);
  // 預設是五線譜（VexFlow），加 88 鍵鍵盤
  await expect(page.locator('.staff-svg svg').first()).toBeVisible();
  await expect(page.getByRole('group', { name: /鋼琴鍵盤/ }).getByRole('button')).toHaveCount(88);
  await expect(page.locator('.fall canvas')).toHaveCount(0);

  // 瀑布、卷簾在設定裡打開；五線譜可以關掉
  const views = (await openSettings(page, '畫面')).getByRole('group', { name: '試聽時顯示' });
  await views.getByRole('button', { name: '瀑布' }).click();
  await views.getByRole('button', { name: '卷簾' }).click();
  await views.getByRole('button', { name: '五線譜' }).click();
  await closeSettings(page);
  const fall = page.locator('.fall canvas');
  await expect(fall).toBeVisible();
  const box = await fall.boundingBox();
  expect(box!.width).toBeGreaterThan(0);
  expect(box!.height).toBeGreaterThan(0);
  await expect(page.locator('.roll:not(.staff)').first()).toBeVisible();
  await expect(page.locator('.staff-svg svg')).toHaveCount(0);

  // 全譜：蓋住整頁的樂譜，Esc 關閉
  await page.getByRole('button', { name: '全譜' }).click();
  const score = page.getByRole('dialog', { name: '全譜' });
  await expect(score).toBeVisible();
  await expect(score.locator('.score-title')).toHaveText(TWO_HANDS.title);
  await expect(score.locator('.score-canvas svg').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(score).toHaveCount(0);

  // 練哪隻手：右手、左手、雙手（記在瀏覽器裡）
  const hands = page.getByRole('radiogroup', { name: '練習哪隻手' });
  await expect(hands.getByLabel('雙手')).toBeChecked();
  await hands.getByLabel('右手').check();
  await expect(hands.getByLabel('右手')).toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.practiceHand'))).toBe('right');
  // 鋼琴練習頁只練鋼琴：沒有換樂器的選項
  await expect(page.getByRole('radiogroup', { name: '練習樂器' })).toHaveCount(0);
});
