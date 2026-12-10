/**
 * 瀑布的「簡潔特效」開關：預設全特效，勾了改簡潔、重新整理後記得；吉他模式（TAB 捲軸）不顯示。
 */
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
});

test('簡潔特效：預設關，勾選後瀑布改簡潔並記在瀏覽器', async ({ page }) => {
  await page.goto('/midi');
  const fall = page.locator('.fall');
  await expect(fall).toBeVisible({ timeout: 20_000 });
  const toggle = page.getByRole('checkbox', { name: /簡潔特效/ });
  await expect(toggle).not.toBeChecked();
  await expect(fall).toHaveAttribute('data-quality', 'full');

  if (process.env.WATERFALL_SHOTS) {
    for (const width of [1280, 360]) {
      await page.setViewportSize({ width, height: 900 });
      await page.locator('.view-bar').screenshot({ path: `${process.env.WATERFALL_SHOTS}/toggle-${width}.png` });
    }
    await page.setViewportSize({ width: 1280, height: 720 });
  }
  await toggle.check();
  await expect(fall).toHaveAttribute('data-quality', 'simple');
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.fallEffects'))).toBe('simple');

  await page.reload();
  await expect(page.locator('.fall')).toHaveAttribute('data-quality', 'simple', { timeout: 20_000 });
  await expect(page.getByRole('checkbox', { name: /簡潔特效/ })).toBeChecked();

  // 取消勾選：記成 full（之後不再自動降級）
  await page.getByRole('checkbox', { name: /簡潔特效/ }).uncheck();
  await expect(page.locator('.fall')).toHaveAttribute('data-quality', 'full');
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.fallEffects'))).toBe('full');
});

test('吉他模式用 TAB 捲軸，不顯示簡潔特效開關', async ({ page }) => {
  await page.goto('/midi');
  const instruments = page.getByRole('radiogroup', { name: '練習樂器' });
  await expect(instruments).toBeVisible({ timeout: 20_000 });
  await instruments.getByRole('radio', { name: '吉他' }).check();
  await expect(page.locator('.tab-lane')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /簡潔特效/ })).toHaveCount(0);
});
