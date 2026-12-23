/**
 * 手機版（Pixel 7 的畫面大小、觸控）：鋼琴模式的找曲子與跟彈練習。一律無視窗；/api 用 page.route 擋掉。
 * 只在這個檔案用手機設定（test.use），不另外開一個 Playwright project，整套測試不會因此多跑一輪。
 */
import { devices, type Page } from '@playwright/test';
import { expect, learnButton, midiFixture, mockPianoApi, startAsPiano, test, TWO_HANDS, video } from './piano-helpers';

test.use({ ...devices['Pixel 7'] });

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('手機：搜尋、看結果、全螢幕的影片詳細，返回鍵回到清單', async ({ page }) => {
  await mockPianoApi(page, {
    search: () => ({
      items: [
        video('m1', 'Canon in D Piano MIDI', {
          hasMidiLink: true,
          links: [{ url: 'https://example.com/canon.mid', host: 'example.com', label: 'MIDI', kind: 'midi' }],
        }),
        video('m2', 'Canon in D Cover'),
      ],
    }),
  });
  await startAsPiano(page);
  await page.goto('/');
  // 首頁沒有搜尋框，點「找曲子」進去；手機不自動放游標，不會一進來就跳出鍵盤
  await page.getByRole('navigation', { name: '主要功能' }).getByRole('link', { name: '找曲子' }).tap();
  await expect(page.getByRole('heading', { level: 1, name: '找曲子' })).toBeVisible();
  await expect(page.getByRole('searchbox')).not.toBeFocused();
  // 首頁的橫向捲動另外測（下面「手機首頁不會橫向捲動」）

  const box = page.getByRole('searchbox', { name: '搜尋歌名' }).first();
  await box.tap();
  await box.fill('Canon in D');
  await box.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: '「Canon in D」的搜尋結果' })).toBeVisible();
  const cards = page.locator('.results > ul.list .card');
  await expect(cards).toHaveCount(1);
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await cards.first().tap();
  const dialog = page.getByRole('dialog', { name: '影片詳細資訊' });
  await expect(dialog).toBeVisible();
  // 手機是全螢幕面板：左上角「← 返回」
  await expect(dialog.getByRole('button', { name: '返回清單' })).toBeVisible();
  await expect(dialog.getByRole('complementary', { name: 'MIDI 與下載連結' }).locator('.dl-item')).toHaveCount(1);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  // 系統的返回鍵關掉面板，留在結果頁
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(cards).toHaveCount(1);
});

test('手機：開 MIDI 檔，第一次按「學」先選輸入，點螢幕鍵盤跟彈（試玩，不存紀錄）', async ({ page }) => {
  const calls = await mockPianoApi(page);
  await startAsPiano(page, { input: null });
  await page.goto('/midi');
  await expect(page.getByTestId('continue-song')).toContainText('歡樂頌');
  await page.getByTestId('midi-file').setInputFiles({ name: TWO_HANDS.name, mimeType: 'audio/midi', buffer: midiFixture() });
  await expect(page.getByTestId('song-title')).toHaveText(TWO_HANDS.title);
  await page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('右手').tap();
  // 五線譜有畫面
  await expect(page.locator('.staff-svg svg').first()).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await learnButton(page).tap();
  // 輸入選擇在手機上也不會撐出畫面
  const chooser = page.getByRole('region', { name: '用什麼彈' });
  await expect(chooser).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await chooser.getByRole('button', { name: '用螢幕鍵盤試玩' }).tap();
  const bar = page.getByTestId('practice-stage');
  await expect(bar).toContainText('1 / 4 組');
  const keys = page.getByRole('group', { name: /鋼琴鍵盤/ });
  for (const [pitch, name] of [
    [60, 'C4'],
    [62, 'D4'],
    [64, 'E4'],
    [67, 'G4'],
  ] as const) {
    await expect(page.locator('.practice-caption')).toContainText(`等你彈：${name}`, { timeout: 10_000 });
    const k = keys.getByRole('button', { name: new RegExp(`^MIDI ${pitch}(\\D|$)`) });
    // 鍵盤比螢幕寬，會左右捲動：先捲到看得到再點
    await k.scrollIntoViewIfNeeded();
    await k.tap();
  }
  const result = page.locator('.practice-result');
  await expect(result).toContainText('練習完成');
  await expect(result.locator('dd').first()).toHaveText('100%');
  await expect(result.locator('.practice-trial-note')).toBeVisible();
  await page.waitForTimeout(300);
  expect(calls.sessions).toHaveLength(0);
});

// 迴歸測試：手機寬度時 .hero::before 的光暈曾超出版面邊界，首頁可往右多捲 6px（#102 修正）
test('手機首頁不會橫向捲動', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: /打開琴，\s*跟著彈/ })).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});
