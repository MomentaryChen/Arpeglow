/**
 * 冒煙測試：確認 Playwright 設定可用（開發伺服器起得來、首頁畫得出來）。
 * 功能的端對端測試之後再加。
 */
import { expect, test } from '@playwright/test';

test('首頁載入：有網站標題與主標題', async ({ page }) => {
  // 不需要後端：/api 一律回 503，網站設定拿不到時前端會用內建的預設值
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.goto('/');
  await expect(page).toHaveTitle(/Arpeglow/);
  await expect(page.getByRole('heading', { level: 1, name: /打開琴，\s*跟著彈/ })).toBeVisible();
  await expect(page.getByRole('link', { name: '開始練習', exact: true })).toBeVisible();
});
