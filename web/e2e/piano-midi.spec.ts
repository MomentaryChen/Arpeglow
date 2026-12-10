/**
 * 鋼琴模式的練習頁（/midi）：開 MIDI 檔、試聽、各種檢視。一律無視窗；/api 用 page.route 擋掉。
 * - 進來先放示範曲；用按鈕（檔案選擇）或拖放開檔，存進「我的曲子」，重新整理後自動開最近一首。
 * - 播放 / 暫停、拖進度條、播放速度、移調、哪隻手（這一頁沒有「選軌」，只顯示軌數；分手就是選左右手）。
 * - 瀑布（canvas）、五線譜（VexFlow 的 svg）、卷簾、全譜都畫得出來。
 * console.error / pageerror 一律判失敗（piano-helpers.ts 的 consoleGuard）。
 */
import { expect, test, dropFile, midiFixture, mockPianoApi, startAsPiano, TWO_HANDS } from './piano-helpers';
import type { Page } from '@playwright/test';

const stage = (page: Page) => page.locator('.song-stage');
const songName = (page: Page) => stage(page).locator('.midi-info .count');
const playButton = (page: Page) => page.locator('.player-bar').getByRole('button', { name: /^(播放|暫停)$/ });
const seekbar = (page: Page) => page.getByRole('slider', { name: '播放位置' });

async function openPractice(page: Page) {
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.goto('/midi');
  await expect(page.getByRole('heading', { level: 1, name: '練習' })).toBeVisible();
  // 曲庫是空的：先放示範曲
  await expect(songName(page)).toContainText('歡樂頌');
}

/** 打開「換一首」面板，按拖放區開檔案選擇視窗選檔 */
async function openViaButton(page: Page) {
  await page.getByRole('button', { name: '換一首' }).click();
  const zone = page.locator('#midi-panel-file .dropzone');
  await expect(zone).toBeVisible();
  const chooser = page.waitForEvent('filechooser');
  await zone.click();
  await (await chooser).setFiles({ name: TWO_HANDS.name, mimeType: 'audio/midi', buffer: midiFixture() });
  await expect(songName(page)).toHaveText(TWO_HANDS.title);
}

test('進來先放示範曲；用按鈕開 MIDI 檔，存進我的曲子，重新整理後自動開最近一首', async ({ page }) => {
  await openPractice(page);
  // 檔案只在瀏覽器裡
  await expect(page.getByText('檔案只在你的瀏覽器裡讀取與儲存，不會上傳到伺服器')).toBeVisible();

  await openViaButton(page);
  await expect(stage(page).locator('.midi-info')).toContainText(`${TWO_HANDS.notes} 個音符`);
  await expect(stage(page).locator('.midi-info')).toContainText('2 軌');
  // 開好檔就收合來源面板
  await expect(page.getByRole('button', { name: '換一首' })).toBeVisible();

  // 存進我的曲子：重新整理後自動開這一首，不是示範曲
  await page.reload();
  await expect(songName(page)).toHaveText(TWO_HANDS.title);
  await page.getByRole('button', { name: '換一首' }).click();
  await expect(page.locator('#midi-panel-file')).toContainText(TWO_HANDS.name.replace(/\.mid$/, ''));
});

test('拖放開檔；拖進不是 MIDI 的檔案顯示錯誤，原本的曲子不受影響', async ({ page }) => {
  await openPractice(page);
  await page.getByRole('button', { name: '換一首' }).click();
  await dropFile(page, '#midi-panel-file .dropzone', { name: TWO_HANDS.name, mimeType: 'audio/midi', buffer: midiFixture() });
  await expect(songName(page)).toHaveText(TWO_HANDS.title);
  await expect(stage(page).locator('.midi-info')).toContainText(`${TWO_HANDS.notes} 個音符`);

  await page.getByRole('button', { name: '換一首' }).click();
  await dropFile(page, '#midi-panel-file .dropzone', { name: 'broken.mid', mimeType: 'audio/midi', buffer: Buffer.from('not a midi file') });
  await expect(page.locator('#midi-panel-file .error')).toContainText('無法讀取這個檔案');
  await expect(songName(page)).toHaveText(TWO_HANDS.title);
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
  await expect(page.locator('.player-bar .time')).toContainText('0:10 /');

  // 播放速度：原速 → ×0.75 → ×0.5（最慢，不能再慢），再加快回原速；記在瀏覽器裡
  const speed = page.getByRole('group', { name: '播放速度' });
  await expect(speed).toContainText('原速');
  await speed.getByRole('button', { name: '放慢' }).click();
  await expect(speed).toContainText('×0.75');
  await speed.getByRole('button', { name: '放慢' }).click();
  await expect(speed).toContainText('×0.5');
  await expect(speed.getByRole('button', { name: '放慢' })).toBeDisabled();
  await page.reload();
  await expect(songName(page)).toHaveText(TWO_HANDS.title);
  await expect(speed).toContainText('×0.5');
  await speed.getByRole('button', { name: '加快' }).click();
  await speed.getByRole('button', { name: '加快' }).click();
  await expect(speed).toContainText('原速');

  // 移調：只改音高
  await page.getByRole('button', { name: '升一個半音' }).click();
  await expect(page.locator('.semi-value')).toHaveText('+1');
  await expect(page.getByText('只改音高', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '降一個半音' }).click();
  await expect(page.locator('.semi-value')).toHaveText('0');
});

test('瀑布、五線譜、卷簾、全譜都畫得出來；可以選練哪隻手', async ({ page }) => {
  await openPractice(page);
  await openViaButton(page);
  const views = page.getByRole('group', { name: '顯示方式（可以多選）' });

  // 預設是瀑布：canvas 有大小（瀑布的畫法另外有人在改，這裡只確認有畫面）
  await expect(views.getByLabel('瀑布')).toBeChecked();
  const fall = page.locator('.fall canvas');
  await expect(fall).toBeVisible();
  const box = await fall.boundingBox();
  expect(box!.width).toBeGreaterThan(0);
  expect(box!.height).toBeGreaterThan(0);
  // 88 鍵鍵盤
  await expect(page.getByRole('group', { name: /鋼琴鍵盤/ }).getByRole('button')).toHaveCount(88);

  // 五線譜（VexFlow，打開才載入）
  await views.getByLabel('五線譜').check();
  await expect(page.locator('.staff-svg svg').first()).toBeVisible();
  // 卷簾
  await views.getByLabel('卷簾').check();
  await expect(page.locator('.roll:not(.staff)').first()).toBeVisible();
  // 關掉瀑布：canvas 拿掉，鍵盤還在
  await views.getByLabel('瀑布').uncheck();
  await expect(page.locator('.fall canvas')).toHaveCount(0);
  await expect(page.getByRole('group', { name: /鋼琴鍵盤/ })).toBeVisible();

  // 全譜：蓋住整頁的樂譜，Esc 關閉
  await page.getByRole('button', { name: '🎼 全譜' }).click();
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
  // 鋼琴模式的練習頁預設用鋼琴
  await expect(page.getByRole('radiogroup', { name: '練習樂器' }).getByLabel('鋼琴')).toBeChecked();
});
