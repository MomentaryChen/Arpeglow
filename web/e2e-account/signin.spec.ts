/**
 * 選用登入（G1）：stub provider + 真的後端與 PostgreSQL。一律無視窗。設定見 playwright.account.config.ts。
 * 資料庫是共用的：每個測試用隨機的 stub subject 登入，結束時只刪自己建立的帳號。
 */
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const DATABASE_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const RUN = randomBytes(4).toString('hex');
const subjects: string[] = [];

test.skip(!DATABASE_URL, '沒有 TEST_DATABASE_URL / DATABASE_URL');

test.afterAll(async () => {
  if (!DATABASE_URL || subjects.length === 0) return;
  // pg 是 server 的相依套件（pnpm workspaces 裝在根目錄），只在清理時載入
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

/** 按「使用 測試帳號 登入」時改用這個測試自己的 subject（signIn() 不帶 subject，預設是共用的 dev） */
async function useSubject(page: Page, name: string) {
  const subject = `e2e-${RUN}-${name}`;
  subjects.push(subject);
  await page.route('**/api/auth/stub/start?*', (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set('subject', subject);
    return route.continue({ url: url.toString() });
  });
  return subject;
}

async function signInWithStub(page: Page) {
  await page.getByRole('button', { name: '登入', exact: true }).click();
  await expect(page.getByText('登入是選用的，只用來在不同裝置之間同步你的資料')).toBeVisible();
  await page.getByRole('button', { name: '使用 測試帳號 登入' }).click();
  // 導回原本的頁面，#signin=ok 被拿掉並顯示提示
  const toast = page.getByRole('status');
  await expect(toast).toHaveText(/已登入/);
  // 提示在畫面底部（不是卡在導覽列裡：.topbar 有 backdrop-filter，fixed 要用 portal 放到 body）
  const box = (await toast.boundingBox())!;
  expect(box.y + box.height).toBeGreaterThan(page.viewportSize()!.height - 80);
  await expect(page.getByRole('button', { name: '帳號', exact: true })).toBeVisible();
}

const meStatus = (page: Page) => page.evaluate(() => fetch('/api/account/me').then((r) => r.status));

test('登入 → 帳號選單 → 登出並保留這台裝置上的資料', async ({ page }) => {
  await useSubject(page, 'keep');
  await page.goto('/intro');
  await page.evaluate(() => localStorage.setItem('yt2midi.instrument', 'piano'));
  await signInWithStub(page);
  await expect(page).toHaveURL(/\/intro$/);
  expect(await meStatus(page)).toBe(200);

  // 帳號頁：列出登入方式
  await page.getByRole('button', { name: '帳號', exact: true }).click();
  await page.getByRole('link', { name: '帳號與資料' }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByTestId('acct-identities')).toContainText('測試帳號');
  await expect(page.getByRole('link', { name: '匯出我的資料' })).toHaveAttribute('href', '/api/account/export');

  // 從選單登出，選「保留」
  await page.getByRole('button', { name: '帳號', exact: true }).click();
  await page.getByRole('button', { name: '登出…' }).first().click();
  const dialog = page.getByRole('dialog', { name: '登出' });
  await expect(dialog).toBeVisible();
  // 遮罩蓋住整個畫面
  const backdrop = (await page.locator('.modal-backdrop').boundingBox())!;
  const vp = page.viewportSize()!;
  expect(backdrop).toMatchObject({ x: 0, y: 0, height: vp.height });
  // 寬度少的只是捲軸
  expect(backdrop.width).toBeGreaterThan(vp.width - 30);
  await dialog.getByRole('button', { name: /登出，保留這台裝置上的資料/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: '登入', exact: true })).toBeVisible();
  await expect(page.getByText('你還沒有登入。')).toBeVisible();
  expect(await meStatus(page)).toBe(401);
  // 保留：裝置上的資料沒動
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.instrument'))).toBe('piano');
});

test('登出並清除這台裝置上的資料：清掉練習人', async ({ page }) => {
  await useSubject(page, 'clear');
  await page.goto('/intro');
  await signInWithStub(page);
  await page.evaluate(() => localStorage.setItem('yt2midi.practicePlayer', 'p-1'));
  await page.getByRole('button', { name: '帳號', exact: true }).click();
  await page.getByRole('button', { name: '登出…' }).click();
  await page.getByRole('dialog', { name: '登出' }).getByRole('button', { name: /登出並清除這台裝置上的資料/ }).click();
  await expect(page.getByRole('button', { name: '登入', exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.practicePlayer'))).toBeNull();
  expect(await meStatus(page)).toBe(401);
});

test('登入失敗導回來：顯示中文錯誤訊息，網址的 # 被拿掉', async ({ page }) => {
  await page.goto('/intro#signin=error&code=ACCESS_DENIED');
  await expect(page.getByRole('alert')).toHaveText(/已取消登入/);
  await expect(page).toHaveURL(/\/intro$/);
  await page.getByRole('button', { name: '關閉提示' }).click();
  await expect(page.getByRole('alert')).toBeHidden();
});

test('刪除帳號：要輸入「刪除」才能按，送出 {confirm:"DELETE"} 後清除裝置並回首頁', async ({ page }) => {
  await useSubject(page, 'delete');
  await page.goto('/intro');
  await signInWithStub(page);
  await page.goto('/account');
  // 刪除端點由 G4 實作；這裡攔下請求，只測前端的確認流程
  let body: unknown = null;
  await page.route('**/api/account/delete', async (route) => {
    body = route.request().postDataJSON();
    await route.fulfill({ status: 204 });
  });
  await page.evaluate(() => localStorage.setItem('yt2midi.practicePlayer', 'p-1'));
  await page.getByRole('button', { name: '刪除帳號…' }).click();
  const dialog = page.getByRole('dialog', { name: '刪除帳號' });
  const confirm = dialog.getByRole('button', { name: '永久刪除帳號' });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('textbox').fill('刪');
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('textbox').fill('刪除');
  await confirm.click();
  await expect(page).toHaveURL(/\/$/);
  expect(body).toEqual({ confirm: 'DELETE' });
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.practicePlayer'))).toBeNull();
});

for (const width of [360, 412]) {
  test.describe(`手機 ${width}px 寬`, () => {
    test.use({ viewport: { width, height: 800 }, isMobile: true, hasTouch: true });
    const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

    test('登入按鈕與帳號按鈕不會讓頁面橫向捲動', async ({ page }) => {
      await useSubject(page, `mobile${width}`);
      // 吉他、烏克麗麗的導覽列有「練習」「找譜」「調音器」「紀錄」，/tab 是它們的練習頁之一，所以兩頁都量
      for (const inst of ['piano', 'guitar', 'ukulele']) {
        for (const path of ['/intro', '/tab']) {
          await page.goto('/intro');
          await page.evaluate((i) => localStorage.setItem('yt2midi.instrument', i), inst);
          await page.goto(path);
          await expect(page.getByRole('button', { name: /^(登入|帳號)$/ })).toBeVisible();
          expect(await overflow(page), `${inst} ${path}`).toBeLessThanOrEqual(0);
          if (width >= 412) {
            // 帳號按鈕在手機上只有圖示：412px（Pixel 7）寬時導覽列不會因為它多一行。360px 寬時會多一行（已知限制）
            const headerHeight = () => page.locator('.topbar').evaluate((el) => el.getBoundingClientRect().height);
            const withMenu = await headerHeight();
            await page.locator('.acct-menu').evaluate((el) => ((el as HTMLElement).style.display = 'none'));
            expect(withMenu, `${inst} ${path} 導覽列變高`).toBe(await headerHeight());
          }
        }
      }
      await page.goto('/intro');
      await signInWithStub(page);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await page.getByRole('button', { name: '帳號', exact: true }).click();
      await expect(page.getByRole('link', { name: '帳號與資料' })).toBeInViewport();
    });
  });
}
