/**
 * 連結與取消連結登入方式（G7，docs/account-sync-design.md §5.5）：stub 與 stub2 兩個假 provider + 真的後端與 PostgreSQL。
 * 一律無視窗。資料庫是共用的：每個測試用隨機的 subject，結束時只刪自己建立的帳號。
 */
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const DATABASE_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const RUN = randomBytes(4).toString('hex');
const subjects: string[] = [];

test.skip(!DATABASE_URL, '沒有 TEST_DATABASE_URL / DATABASE_URL');

test.afterAll(async () => {
  if (!DATABASE_URL || subjects.length === 0) return;
  const { default: pg } = await import('pg');
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    await client.query(
      `DELETE FROM accounts WHERE id IN (SELECT account_id FROM account_identities WHERE provider IN ('stub', 'stub2') AND subject = ANY($1))`,
      [subjects],
    );
  } finally {
    await client.end();
  }
});

const subjectOf = (name: string) => {
  const s = `e2e-link-${RUN}-${name}`;
  subjects.push(s);
  return s;
};

/** 直接打 start 登入（不經過選單），回到 /account */
async function signInAs(page: Page, provider: 'stub' | 'stub2', subject: string) {
  await page.goto(`/api/auth/${provider}/start?${new URLSearchParams({ subject, returnTo: '/account' })}`);
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole('status')).toHaveText(/已登入/);
}

/** 帳號頁的「連結」是整頁導到 start?link=1；改成用這個測試的 subject */
async function linkSubject(page: Page, provider: 'stub' | 'stub2', subject: string) {
  await page.route(`**/api/auth/${provider}/start?*`, (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set('subject', subject);
    return route.continue({ url: url.toString() });
  });
}

const identities = (page: Page) => page.getByTestId('acct-identities');

test('連結另一個登入方式 → 取消連結 → 最後一個不能取消（LAST_IDENTITY）', async ({ page }) => {
  const a = subjectOf('a');
  const a2 = subjectOf('a2');
  await signInAs(page, 'stub', a);
  await expect(identities(page)).toContainText('測試帳號');
  // 只有一個登入方式：取消連結停用並說明原因
  await expect(page.getByRole('button', { name: '取消連結 測試帳號' })).toBeDisabled();
  await expect(page.getByText('這是目前唯一的登入方式，不能取消連結')).toBeVisible();

  // 連結 stub2：導回帳號頁，顯示提示，session 不變
  const accountId = await page.evaluate(() => fetch('/api/account/me').then((r) => r.json()).then((b) => b.account.id as string));
  await linkSubject(page, 'stub2', a2);
  await page.getByRole('link', { name: '連結 另一個測試帳號' }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole('status')).toHaveText(/已連結 另一個測試帳號/);
  await expect(identities(page).locator('li')).toHaveCount(2);
  await expect(page.getByRole('link', { name: '連結 另一個測試帳號' })).toHaveCount(0);
  const after = await page.evaluate(() => fetch('/api/account/me').then((r) => r.json()));
  expect(after.account.id).toBe(accountId);
  expect(after.account.identities.map((i: { provider: string }) => i.provider).sort()).toEqual(['stub', 'stub2']);

  // 取消連結 stub：要確認
  await page.getByRole('button', { name: '取消連結 測試帳號' }).click();
  const dialog = page.getByRole('dialog', { name: '取消連結 測試帳號' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(identities(page).locator('li', { hasText: '尚未連結' })).toHaveCount(0);
  await page.getByRole('button', { name: '取消連結 測試帳號' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '取消連結', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '已取消連結' })).toContainText('已取消連結 測試帳號。');
  // stub 變成「尚未連結」可以再連結；剩下的 stub2 不能取消
  await expect(page.getByRole('link', { name: '連結 測試帳號' })).toBeVisible();
  await expect(page.getByRole('button', { name: '取消連結 另一個測試帳號' })).toBeDisabled();
  // 仍然登入同一個帳號
  expect(await page.evaluate(() => fetch('/api/account/me').then((r) => r.json()).then((b) => b.account.id))).toBe(accountId);

  // 伺服器也拒絕取消最後一個
  const last = await page.evaluate(() =>
    fetch('/api/account/identities/stub2', { method: 'DELETE' }).then(async (r) => ({ status: r.status, body: await r.json() })),
  );
  expect(last).toEqual({ status: 409, body: expect.objectContaining({ error: 'LAST_IDENTITY' }) });
});

test('連結已經屬於另一個帳號的登入方式：IDENTITY_IN_USE，不合併', async ({ page, context }) => {
  const owner = subjectOf('owner');
  const me = subjectOf('me');
  // 先用 stub2 建立另一個帳號，然後清掉 cookie（像另一個人）
  await signInAs(page, 'stub2', owner);
  const ownerId = await page.evaluate(() => fetch('/api/account/me').then((r) => r.json()).then((b) => b.account.id as string));
  await context.clearCookies();

  await signInAs(page, 'stub', me);
  const myId = await page.evaluate(() => fetch('/api/account/me').then((r) => r.json()).then((b) => b.account.id as string));
  expect(myId).not.toBe(ownerId);
  await linkSubject(page, 'stub2', owner);
  await page.getByRole('link', { name: '連結 另一個測試帳號' }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole('alert')).toContainText('這個 另一個測試帳號 帳號已經連結到另一個帳號，無法連結');
  // 還是自己的帳號，只有原本的登入方式
  const after = await page.evaluate(() => fetch('/api/account/me').then((r) => r.json()));
  expect(after.account.id).toBe(myId);
  expect(after.account.identities.map((i: { provider: string }) => i.provider)).toEqual(['stub']);
  await expect(identities(page).locator('li')).toHaveCount(2); // stub（已連結）+ stub2（尚未連結）
  await expect(page.getByRole('link', { name: '連結 另一個測試帳號' })).toBeVisible();
});

test('沒登入時直接打 start?link=1：導回顯示「登入已經過期」', async ({ page }) => {
  await page.goto('/api/auth/stub2/start?link=1&returnTo=/account');
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole('alert')).toContainText('登入已經過期，請重新登入後再連結');
});
