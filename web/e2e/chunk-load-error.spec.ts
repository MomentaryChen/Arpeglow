/**
 * 部署新版後舊分頁載不到頁面的 chunk：顯示「網站有新版本」和重新載入按鈕，不是白畫面。
 * 自動重新載入一個分頁最多一次；看過練習等頁面後不自動，只顯示按鈕。
 */
import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  // 不需要後端：/api 一律回 503，網站設定拿不到時前端會用內建的預設值
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
});

const INTRO = '**/src/components/Intro.tsx*';
const fallback = (page: Page) => page.getByRole('alert').filter({ hasText: '網站有新版本' });
const nav = (page: Page) => page.getByRole('navigation', { name: '主要功能' });

/** 數整頁載入的次數（站內換頁不算） */
function countLoads(page: Page) {
  let loads = 0;
  page.on('domcontentloaded', () => loads++);
  return () => loads;
}

test('頁面的 chunk 載不到：自動重新載入一次，還是失敗就顯示按鈕；換頁恢復，按鈕重新載入後正常', async ({ page }) => {
  const loads = countLoads(page);
  await page.route(INTRO, (route) => route.abort());
  await page.goto('/');
  await nav(page).getByRole('link', { name: '介紹' }).click();

  await expect.poll(loads).toBe(2);
  await expect(fallback(page)).toBeVisible();
  // 頁首、頁尾還在
  await expect(nav(page)).toBeVisible();
  await expect(page.getByRole('contentinfo')).toBeVisible();

  // 換頁就恢復
  await nav(page).getByRole('link', { name: '練習紀錄' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '練習紀錄' })).toBeVisible();
  await expect(fallback(page)).toHaveCount(0);

  await page.goBack();
  await expect(fallback(page)).toBeVisible();
  expect(loads()).toBe(2); // 沒有第二次自動重新載入

  await page.unroute(INTRO);
  await fallback(page).getByRole('button', { name: '重新載入' }).click();
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
  await expect(fallback(page)).toHaveCount(0);
});

test('看過練習頁之後 chunk 載不到：不自動重新載入，只顯示按鈕', async ({ page }) => {
  const loads = countLoads(page);
  await page.route(INTRO, (route) => route.abort());
  await page.goto('/midi');
  await expect(page.getByRole('main').getByRole('heading').first()).toBeVisible();
  await nav(page).getByRole('link', { name: '介紹' }).click();
  await expect(fallback(page)).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('yt2midi.chunkReload'))).toBeNull();
  expect(loads()).toBe(1);
});

test('管理後台的 chunk 載不到：也顯示說明，不是白畫面', async ({ page }) => {
  await page.route('**/src/admin/AdminApp.tsx*', (route) => route.abort());
  await page.goto('/admin');
  await expect(fallback(page).getByRole('button', { name: '重新載入' })).toBeVisible();
});
