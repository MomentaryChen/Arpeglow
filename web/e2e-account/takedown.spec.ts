/**
 * 下架通知（docs/account-sync-design.md §10.1）：管理者依帳號代號移除使用者同步的和弦譜 → 使用者在帳號選單看到提示、
 * 帳號頁看到是哪一個項目與原因、標成已讀。stub provider + 真的後端與 PostgreSQL，一律無視窗。
 *
 * 管理者的登入需要 TOTP：這裡直接在資料庫建一個測試用管理者與 session，把 cookie 放進管理者的瀏覽器 context
 * （登入流程本身不在這裡測）。資料庫是共用的：結束時只刪自己建立的帳號、管理者與稽核紀錄。
 */
import { createHash, randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const DATABASE_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const RUN = randomBytes(4).toString('hex');
const ADMIN = `e2e-${RUN}-g9`;
const subjects: string[] = [];

test.skip(!DATABASE_URL, '沒有 TEST_DATABASE_URL / DATABASE_URL');

async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  // pg 是 server 的相依套件（pnpm workspaces 裝在根目錄）
  const { default: pg } = await import('pg');
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    return (await client.query(text, params)).rows as T[];
  } finally {
    await client.end();
  }
}

test.afterAll(async () => {
  if (!DATABASE_URL) return;
  if (subjects.length) {
    await sql(`DELETE FROM accounts WHERE id IN (SELECT account_id FROM account_identities WHERE provider IN ('stub', 'stub2') AND subject = ANY($1))`, [subjects]);
  }
  await sql(`DELETE FROM admin_audit WHERE actor = $1`, [ADMIN]);
  await sql(`DELETE FROM admin_users WHERE username = $1`, [ADMIN]);
});

async function useSubject(page: Page, name: string) {
  const subject = `e2e-${RUN}-${name}`;
  subjects.push(subject);
  await page.route('**/api/auth/stub/start?*', (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set('subject', subject);
    return route.continue({ url: url.toString() });
  });
}

test('管理者移除同步的和弦譜 → 使用者看到通知並標成已讀', async ({ browser, baseURL }) => {
  // ---------- 使用者：登入，並同步一份和弦譜（直接呼叫同步 API） ----------
  const userCtx = await browser.newContext();
  const page = await userCtx.newPage();
  await useSubject(page, 'notice');
  await page.goto('/account');
  await page.getByRole('button', { name: '使用 測試帳號 登入', exact: true }).click();
  await expect(page.getByTestId('acct-id')).toBeVisible();
  const accountId = (await page.getByTestId('acct-id').textContent())!.trim();
  await expect(page.getByText('沒有通知。')).toBeVisible();
  const put = await page.evaluate(async () => {
    const r = await fetch('/api/sync/items/chordSheet/e2e-takedown', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseVersion: 0, data: { title: '別人的譜', text: '[C]la', createdAt: 1, updatedAt: 1 } }),
    });
    return r.status;
  });
  expect(put).toBe(200);

  // ---------- 管理者：用帳號代號查、勾選、填原因、移除 ----------
  const token = randomBytes(32).toString('base64url');
  const [admin] = await sql<{ id: string }>(`INSERT INTO admin_users (username, password_hash, created_by) VALUES ($1, 'x', 'e2e') RETURNING id`, [ADMIN]);
  await sql(`INSERT INTO admin_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`, [
    createHash('sha256').update(token).digest('hex'),
    admin.id,
  ]);
  const adminCtx = await browser.newContext();
  await adminCtx.addCookies([{ name: 'yt2_admin_session', value: token, url: `${baseURL}/api/admin` }]);
  const ap = await adminCtx.newPage();
  await ap.goto('/admin#accounts');
  await ap.getByLabel('帳號代號').fill(accountId);
  await ap.getByRole('button', { name: '查詢' }).click();
  await expect(ap.getByRole('cell', { name: '別人的譜', exact: true })).toBeVisible();
  // 只有 metadata：內容不會出現在管理介面
  await expect(ap.getByText('[C]la')).toHaveCount(0);
  await ap.getByRole('checkbox', { name: '選取 別人的譜' }).check();
  await ap.getByLabel('原因（會顯示在使用者的通知裡）').fill('權利人 e2e 來信通知');
  await ap.getByRole('button', { name: /移除選取的 1 個項目並通知/ }).click();
  await ap.getByRole('dialog', { name: '移除項目' }).getByRole('button', { name: '移除並通知' }).click();
  await expect(ap.getByText(/已移除 1 個項目並通知使用者/)).toBeVisible();
  await adminCtx.close();

  // ---------- 使用者：重新載入 → 帳號按鈕上有提示 → 帳號頁看到通知 → 標成已讀 ----------
  await page.reload();
  await expect(page.getByRole('img', { name: '有未讀通知' })).toBeVisible();
  await page.getByRole('button', { name: '帳號', exact: true }).click();
  await page.getByRole('link', { name: '有 1 則未讀通知' }).click();
  const notices = page.getByTestId('acct-notices');
  await expect(notices).toContainText('已依權利人通知從雲端移除');
  await expect(notices).toContainText('和弦譜「別人的譜」');
  await expect(notices).toContainText('權利人 e2e 來信通知');
  await page.getByRole('button', { name: '我知道了' }).click();
  await expect(page.getByRole('img', { name: '有未讀通知' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '我知道了' })).toHaveCount(0);

  // 舊裝置想再傳上去：451 TAKEN_DOWN
  const again = await page.evaluate(async () => {
    const r = await fetch('/api/sync/items/chordSheet/e2e-takedown', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseVersion: 0, data: { title: '別人的譜', text: '[C]la', createdAt: 1, updatedAt: 1 } }),
    });
    return { status: r.status, error: (await r.json()).error };
  });
  expect(again).toEqual({ status: 451, error: 'TAKEN_DOWN' });
  await userCtx.close();
});
