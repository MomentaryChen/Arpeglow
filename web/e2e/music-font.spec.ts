/**
 * 譜的音樂字型（web/src/transcribe/musicFont.ts）：VexFlow 把符頭、譜號畫成字，字型要先到才能畫。
 * - 沒有譜的頁面不下載字型
 * - 還在下載：顯示載入中，不先畫出方塊
 * - 載不到：和載不到程式檔一樣顯示說明與「重新載入」，不留一張亂碼的譜
 */
import { expect, mockPianoApi, startAsPiano, test } from './piano-helpers';

/** 字型檔本身；開發伺服器另外有一個 bravura.woff2?import&url 的模組（只是網址），不能攔到 */
const FONT = /\/bravura\.woff2$/;

test('字型還在下載：不畫譜；到了才畫，而且量到的是音樂字型的寬度', async ({ page }) => {
  let requests = 0;
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route(FONT, async (route) => {
    requests++;
    await held;
    await route.continue();
  });
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.goto('/midi');
  // 開發伺服器第一次載入要現編，比較久
  await expect(page.getByTestId('continue-song')).toContainText('歡樂頌', { timeout: 20_000 });
  expect(requests).toBe(0);

  await page.getByTestId('continue-song').click();
  await expect.poll(() => requests, { timeout: 20_000 }).toBe(1);
  await expect(page.locator('.staff-loading')).toBeVisible();
  await expect(page.locator('.vf-stavenote')).toHaveCount(0);

  release();
  await expect(page.locator('.staff-svg .vf-stavenote').first()).toBeAttached();
  // 實心符頭在 Bravura 是 1.18 個線距寬（字級 30pt = 4 個線距 = 40）；用別的字型畫的話不會是這個數字
  const width = await page.locator('.staff-svg .vf-notehead text').first().evaluate((el: SVGTextElement) => el.getComputedTextLength());
  expect(width).toBeCloseTo(11.8, 0);
});

test('字型載不到：顯示說明和重新載入；恢復後重新載入就畫得出來', async ({ page, consoleGuard }) => {
  consoleGuard.allow(/Failed to load resource|Failed to fetch dynamically imported module|error occurred in/);
  await page.route(FONT, (route) => route.abort());
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.goto('/drills?d=notes&l=treble');
  const notice = page.getByRole('alert').filter({ hasText: '網站有新版本' });
  await expect(notice).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.note-staff')).toHaveCount(0);

  await page.unroute(FONT);
  await notice.getByRole('button', { name: '重新載入' }).click();
  await page.getByTestId('drill-start').click();
  await expect(page.locator('.note-staff .vf-notehead text')).toBeAttached();
});
