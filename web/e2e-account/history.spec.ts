/**
 * 「最近看過」的同步與合併資料的對話框（G6，docs/account-sync-design.md §7.5、§8）：
 * stub provider + 真的後端與 PostgreSQL，一律無視窗。資料庫是共用的：每個測試用隨機的 stub subject，結束時只刪自己的帳號。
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

/** 按「使用 測試帳號 登入」時用這個 subject（同一個 subject = 同一個帳號） */
async function useSubject(page: Page, subject: string) {
  if (!subjects.includes(subject)) subjects.push(subject);
  await page.route('**/api/auth/stub/start?*', (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set('subject', subject);
    return route.continue({ url: url.toString() });
  });
}

async function signIn(page: Page) {
  await page.getByRole('button', { name: '登入', exact: true }).click();
  await page.getByRole('button', { name: '使用 測試帳號 登入', exact: true }).click();
  await expect(page.getByRole('button', { name: '帳號', exact: true })).toBeVisible();
}

interface Item {
  collection: string;
  id: string;
  deleted: boolean;
  data: { kind?: string; ref?: string; title?: string } | null;
}

/** 伺服器上這個帳號現在活著的項目 */
const serverItems = (page: Page, collection: string) =>
  page.evaluate(async (c) => {
    const r = await fetch('/api/sync/changes?since=0&limit=500');
    const body = (await r.json()) as { items: Item[] };
    const live = new Map<string, Item>();
    for (const it of body.items) if (it.collection === c) live.set(it.id, it);
    return [...live.values()].filter((it) => !it.deleted);
  }, collection);

/** 本機 arpeglow-history 的筆數 */
const localHistory = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const r = indexedDB.open('arpeglow-history', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('entries', { keyPath: 'id' });
        r.onsuccess = () => {
          const q = r.result.transaction('entries').objectStore('entries').count();
          q.onsuccess = () => {
            resolve(q.result);
            r.result.close();
          };
        };
      }),
  );

/** 和弦模式，開示範曲〈小星星〉：記進「最近看過」 */
async function openDemo(page: Page) {
  await page.goto('/intro');
  await page.evaluate(() => localStorage.setItem('yt2midi.instrument', 'guitar'));
  await page.goto('/chords/play?demo=twinkle');
  // 第一次開這頁時 Vite 開發伺服器要先編譯，等久一點
  await expect(page).toHaveTitle(/小星星/, { timeout: 30_000 });
  await expect.poll(() => localHistory(page)).toBe(1);
}

test('瀏覽紀錄：開過的示範曲記下來，合併進帳號後同步到另一個瀏覽器；清除也會刪掉雲端的', async ({ page, browser }) => {
  const subject = `e2e-${RUN}-history`;
  await useSubject(page, subject);
  await openDemo(page);

  // 登入：這台有資料，先問要不要合併，列出筆數
  await signIn(page);
  const dialog = page.getByRole('dialog', { name: '要把這台裝置上的資料併進帳號嗎？' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('adopt-counts')).toHaveText('瀏覽紀錄 1 筆');
  await dialog.getByRole('button', { name: /併進這個帳號/ }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await serverItems(page, 'history')).map((i) => `${i.data?.kind}:${i.data?.ref}`), { timeout: 20_000 }).toEqual(['demo:twinkle']);

  // 另一個瀏覽器（同一個帳號）：沒有本機資料，不問；首頁的「最近看過」拉下來了
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await useSubject(other, subject);
  await other.goto('/intro');
  await other.evaluate(() => localStorage.setItem('yt2midi.instrument', 'guitar'));
  await other.goto('/');
  await signIn(other);
  const recent = other.getByRole('region', { name: '最近看過' });
  await expect(recent).toBeVisible({ timeout: 20_000 });
  await expect(recent.getByRole('link', { name: /小星星/ })).toHaveAttribute('href', '/chords/play?demo=twinkle');
  await expect(other.getByRole('dialog')).toHaveCount(0);

  // 在另一台清除：雲端的也刪掉
  other.once('dialog', (d) => void d.accept());
  await recent.getByRole('button', { name: '清除瀏覽紀錄' }).click();
  await expect(recent).toBeHidden();
  await expect.poll(async () => (await serverItems(other, 'history')).length, { timeout: 20_000 }).toBe(0);
  await ctx.close();
});

test('合併資料的對話框：選「只留在這台裝置」，原有的不上傳（重新整理後也不會、也不再問），之後新增的照常同步', async ({ page }) => {
  await useSubject(page, `e2e-${RUN}-local`);
  await openDemo(page);
  // 這台原本就有一份和弦譜
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const r = indexedDB.open('arpeglow-chord-sheets', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('sheets', { keyPath: 'id' });
        r.onsuccess = () => {
          const tx = r.result.transaction('sheets', 'readwrite');
          tx.objectStore('sheets').put({ id: 'g6-local-sheet', title: '原有的譜', text: 'C G Am F', createdAt: 1, updatedAt: 1 });
          tx.oncomplete = () => (r.result.close(), resolve());
          tx.onerror = () => reject(tx.error);
        };
      }),
  );

  // 重現 CI 上的競態：回答之後馬上換頁，第一次同步還沒做完；新頁面先記下「開了這份譜」，同步才開始。
  // 回答要在點下去的當下就記住，換頁後不能再問一次（以前會再跳對話框，同步停住，之後開的都送不出去）
  let slowSync = false;
  await page.route('**/api/sync/changes**', async (route) => {
    if (slowSync) await new Promise((r) => setTimeout(r, 3_000));
    await route.continue().catch(() => {});
  });
  let slowMe = false;
  await page.route('**/api/account/me', async (route) => {
    if (slowMe) {
      slowMe = false;
      await new Promise((r) => setTimeout(r, 2_000));
    }
    await route.continue().catch(() => {});
  });

  await signIn(page);
  const dialog = page.getByRole('dialog', { name: '要把這台裝置上的資料併進帳號嗎？' });
  await expect(dialog.getByTestId('adopt-counts')).toHaveText(/和弦譜 1 份\s*瀏覽紀錄 1 筆/);
  slowSync = true;
  await dialog.getByRole('button', { name: /只留在這台裝置/ }).click();
  await expect(dialog).toBeHidden();
  slowSync = false;
  slowMe = true;

  // 之後開的照常同步：開這份譜 → 「最近看過」多一筆和弦譜，推上去
  await page.goto('/chords/play?id=g6-local-sheet');
  await expect(page).toHaveTitle(/原有的譜/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(async () => (await serverItems(page, 'history')).map((i) => `${i.data?.kind}:${i.data?.ref}`), { timeout: 20_000 }).toEqual(['chordSheet:g6-local-sheet']);

  // 重新整理（完整同步）：不再問，原有的譜和示範曲的紀錄還是沒上傳。
  // 重新整理會再記一次這份譜（新的 id）：等它推上去，確定同步跑過了再檢查
  const before = (await serverItems(page, 'history'))[0].id;
  await page.reload();
  await expect(page).toHaveTitle(/原有的譜/);
  await expect.poll(async () => (await serverItems(page, 'history')).map((i) => i.id), { timeout: 20_000 }).not.toContain(before);
  await expect.poll(async () => (await serverItems(page, 'history')).length, { timeout: 20_000 }).toBe(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await serverItems(page, 'chordSheet')).toEqual([]);
  expect((await serverItems(page, 'history')).map((i) => i.data?.kind)).toEqual(['chordSheet']);
  // 本機的都還在
  expect(await localHistory(page)).toBe(2);
});

test('合併資料的對話框：這台沒有資料時不顯示', async ({ page }) => {
  await useSubject(page, `e2e-${RUN}-empty`);
  await page.goto('/intro');
  await signIn(page);
  await page.waitForTimeout(1000);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
