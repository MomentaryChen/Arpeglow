/**
 * 後台的多國語言（docs/i18n.md）：每個分頁、對話框、操作結果與登入流程
 * 1. 假語言：沒有寫死的字
 * 2. 英文：真的是英文，手機與桌面都不會把整頁撐寬
 */
import { expect, test, type Page } from '@playwright/test';
import { CONTENT, FLOWS, TABS, mockAdmin, openTab, walkLogin } from './admin-states';
import { openPseudo, unmarkedText } from './i18n-helpers';

/** 不翻譯的：假資料裡的內容（都以 zq 開頭）、代碼、設定的 key、ISO 日期、單位 */
const ALLOW = [
  new RegExp(`^#?\\w* ?\\(?${CONTENT}`, 'i'),
  /^zq@example\.com$/,
  /^https:\/\/zq\./,
  /^(google|UTC|MIDI|IP|id|CLOSE|Arpeglow|M7lc1UVf-VE)$/,
  /^\d+(\.\d+)? (B|KB|kB|MB)$/,
  /^(Chrome · Windows|Windows Chrome\/1)$/,
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, // 帳號代號
  /^https:\/\/www\.youtube\.com\/watch\?v=…$/,
];
/** code：設定的 key、項目 id、金鑰。稽核紀錄的原始代碼也照原樣顯示 */
const SKIP = ['code', '.adm-avatar', '.adm-audit td .adm-muted', '.adm-audit .adm-detail'];

const clean = (page: Page) => async (name: string) =>
  expect.soft(await unmarkedText(page, { allow: ALLOW, skip: SKIP }), name).toEqual([]);

test.describe('沒有寫死的字（假語言）', () => {
  test.beforeEach(({ page }) => openPseudo(page));

  for (const tab of TABS) {
    test(tab, async ({ page }) => {
      const s = await mockAdmin(page);
      await openTab(page, tab);
      await clean(page)('平常');
      await FLOWS[tab](page, clean(page));
      s.empty = true;
      await openTab(page, tab);
      await clean(page)('空的');
    });
  }

  test('登入、初始化、兩步驟驗證', async ({ page }) => {
    const s = await mockAdmin(page);
    await walkLogin(page, s, clean(page));
  });

  test('登出與登入過期的說明、統計與配額的錯誤', async ({ page }) => {
    const s = await mockAdmin(page, { fail: { 'GET stats': { status: 503, body: { error: 'DATABASE_UNAVAILABLE' } }, 'GET cache': { status: 500, body: { error: 'INTERNAL' } } } });
    await openTab(page, 'overview');
    await expect(page.getByRole('alert')).toHaveCount(2);
    await clean(page)('錯誤');
    await page.locator('.adm-side-foot button').click();
    await page.locator('.adm-modal .adm-btn').last().click();
    await expect(page.locator('.adm-info')).toBeVisible();
    await clean(page)('已登出');
    s.fail = {};
    await openTab(page, 'users');
    s.fail = { 'GET': { status: 401, body: { error: 'UNAUTHORIZED' } } };
    await page.locator('.adm-page-head .adm-btn').click();
    await expect(page.locator('.adm-login .adm-info')).toBeVisible();
    await clean(page)('登入過期');
  });
});

test.describe('英文', () => {
  test.beforeEach(({ page }) =>
    page.addInitScript(() => {
      if (location.protocol.startsWith('http')) sessionStorage.setItem('yt2midi.locale', 'en');
    }),
  );
  const TITLES = ['Overview', 'Reports', 'Featured videos', 'Blocklist', 'User takedowns', 'Cache', 'Settings', 'Audit log', 'Admins', 'My account'];

  const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  /** 手機寬度：畫面上沒有漢字，不會橫向捲動 */
  const check = (page: Page) => async (name: string) => {
    expect.soft(await page.locator('.adm-root').innerText(), name).not.toMatch(/\p{Script=Han}/u);
    expect.soft(await overflow(page), name).toBeLessThanOrEqual(0);
  };

  for (const [i, tab] of TABS.entries()) {
    test(`${tab}：標題與每個畫面都是英文，360 px 到桌面都不會橫向捲動`, async ({ page }) => {
      await mockAdmin(page);
      await page.setViewportSize({ width: 360, height: 800 });
      await openTab(page, tab);
      await expect(page).toHaveTitle('Admin — Arpeglow');
      await expect(page.locator('.adm-page-head h2')).toHaveText(TITLES[i]);
      await check(page)('平常');
      for (const width of [768, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        expect.soft(await overflow(page), `${width}px`).toBeLessThanOrEqual(0);
      }
      await page.setViewportSize({ width: 360, height: 800 });
      await FLOWS[tab](page, check(page));
    });
  }

  test('登入、初始化、兩步驟驗證', async ({ page }) => {
    const s = await mockAdmin(page);
    await page.setViewportSize({ width: 360, height: 800 });
    await walkLogin(page, s, check(page));
  });

  test('錯誤：伺服器有中文說明也顯示英文，數值來自 params', async ({ page }) => {
    const s = await mockAdmin(page, { signedIn: false });
    s.fail = { 'POST auth/login': { status: 401, body: { error: 'INVALID_CREDENTIALS', message: '帳號或密碼錯誤，或帳號暫時無法登入' } } };
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/admin');
    await page.getByLabel('Username').fill('zq');
    await page.getByLabel('Password').fill('zq');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('alert')).toHaveText('Wrong username or password, or this account cannot sign in right now');

    s.signedIn = true;
    const invalid = (message: string, extra: object = {}) => ({ status: 400, body: { error: 'INVALID_VALUE', message, ...extra } });
    s.fail = { 'PUT settings/': invalid('必須介於 1 到 30', { detail: 'SETTING_OUT_OF_RANGE', params: { min: 1, max: 30 } }) };
    await openTab(page, 'settings');
    const days = page.locator('.adm-setting', { has: page.getByLabel('Takedown review days') });
    await days.getByRole('spinbutton').fill('5');
    await days.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('alert')).toHaveText('Enter a number from 1 to 30');
    // 舊的伺服器不帶 detail：一般的那一句，不是中文
    s.fail = { 'PUT settings/': invalid('必須介於 1 到 30') };
    await days.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('alert')).toHaveText('That value is not valid');

    // 範本試算：哪個樂器、哪一組、第幾個字
    s.fail = {
      'POST search-templates/preview': invalid('吉他（中文）第 2 個補上的字的第 1 個別名不能是空白', {
        detail: 'TEMPLATE_BLANK',
        params: { part: 'alias', instrument: 'guitar', lang: 'zh', word: 2, alias: 1 },
      }),
    };
    await openTab(page, 'settings');
    await page.locator('.adm-templates-trial input').fill('zq');
    await page.locator('.adm-templates-trial button').click();
    await expect(page.getByRole('alert')).toHaveText('Guitar (CJK input), word 2 to add, alias 1: cannot be blank');

    // 封鎖清單：伺服器不帶 params，種類是前端補的
    s.fail = { 'POST blocklist': invalid('無法解析 url 的值') };
    await openTab(page, 'blocklist');
    await page.locator('select').selectOption('url');
    await page.getByPlaceholder('Full URL, https://…').fill('zq');
    await page.getByRole('button', { name: 'Block', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('That is not a valid link');

    // 下架：項目 id 很長也不會把手機畫面撐寬
    const items = Array.from({ length: 5 }, (_, i) => `song/${String(i).repeat(64)}`).join(', ');
    s.fail = { 'POST accounts/': { status: 404, body: { error: 'ITEM_NOT_FOUND', message: `找不到這些項目：${items}`, params: { items } } } };
    await openTab(page, 'accounts');
    await page.locator('.adm-inline-form input').fill('3f0c1111-2222-4333-8444-555566667777');
    await page.getByRole('button', { name: 'Look up' }).click();
    await page.locator('.adm-table input[type=checkbox]').first().check();
    await page.locator('textarea').fill('zq');
    await page.locator('.adm-section .adm-btn.danger').click();
    await page.locator('.adm-modal .adm-btn.danger').click();
    await expect(page.getByRole('alert')).toHaveText(`Not in this account’s cloud storage: ${items}`);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test('稽核動作、原因與通知種類都有名稱', async ({ page }) => {
    await mockAdmin(page);
    await openTab(page, 'audit');
    const row = (action: string) => page.locator('.adm-audit tbody tr', { has: page.getByText(action, { exact: true }) });
    await expect(row('account.takedown').locator('td').nth(2)).toContainText('Remove user’s items');
    await expect(page.locator('.adm-audit')).toContainText('Two-step verification');
    await expect(page.locator('.adm-audit')).toContainText('Wrong setup key');
    await openTab(page, 'accounts');
    await page.locator('.adm-inline-form input').fill('3f0c1111-2222-4333-8444-555566667777');
    await page.getByRole('button', { name: 'Look up' }).click();
    await expect(page.locator('li .adm-tag')).toHaveText(['Items removed', 'Takedown lifted', 'Account closed']);
  });
});

test('中文：有伺服器的說明就用伺服器的，設定的名稱用目錄裡的', async ({ page }) => {
  const s = await mockAdmin(page, { signedIn: false });
  s.fail = { 'POST auth/login': { status: 429, body: { error: 'RATE_LIMITED', message: '伺服器的說明', retryAfterSec: 90 } } };
  await page.goto('/admin');
  await page.getByLabel('帳號').fill('zq');
  await page.getByLabel('密碼').fill('zq');
  await page.getByRole('button', { name: '下一步' }).click();
  await expect(page.getByRole('alert')).toHaveText('伺服器的說明（約 2 分鐘後再試）');
  s.signedIn = true;
  await openTab(page, 'settings');
  await expect(page.getByLabel('網站名稱')).toBeVisible();
});
