/**
 * 吉他、烏克麗麗的「練習」頁（/chords）：依樂器排版，不是同一個版面換名字。一律無視窗，不需要後端。
 * - 吉他：和弦跟彈、TAB 指彈兩張一樣大的卡片並排（窄螢幕上下排）
 * - 烏克麗麗：和弦跟彈是大卡片，TAB 指彈是下面的小卡片
 * - 接著練：和弦跟彈的紀錄與 TAB 最近開過的檔案照時間混在一起（卡片本身在 song-cards.spec.ts）
 */
import { devices, expect, test, type Page } from '@playwright/test';

async function setup(page: Page, instrument: 'guitar' | 'ukulele') {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.addInitScript((inst) => localStorage.setItem('yt2midi.instrument', inst), instrument);
}

const card = (page: Page, which: 'chords' | 'tab') => page.getByTestId(`practice-path-${which}`);
const nav = (page: Page) => page.getByRole('navigation', { name: '主要功能' });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** 照 practiceRecords.ts、tabFiles.ts 的資料庫格式放幾筆紀錄（跟 App 一樣的版本與 object store） */
async function seedRecent(page: Page) {
  await page.goto('/intro');
  await page.evaluate(async () => {
    const open = (name: string, store: string) =>
      new Promise<IDBDatabase>((resolve, reject) => {
        const r = indexedDB.open(name, 1);
        r.onupgradeneeded = () => {
          if (!r.result.objectStoreNames.contains(store)) r.result.createObjectStore(store, { keyPath: 'id' });
        };
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
    const put = async (name: string, store: string, rows: unknown[]) => {
      const db = await open(name, store);
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(store, 'readwrite');
        for (const row of rows) tx.objectStore(store).put(row);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    };
    const now = Date.now();
    const session = { durationSec: 30, tempo: 80, mic: false, changes: 4, onTime: 0, early: 0, late: 0, missed: 0 };
    await put('arpeglow-chord-practice', 'sessions', [
      { ...session, id: 's1', demoId: 'twinkle', title: '小星星', instrument: 'guitar', startedAt: now - 3 * 60_000 },
      { ...session, id: 's2', demoId: 'twinkle', title: '小星星', instrument: 'guitar', startedAt: now - 60 * 60_000 },
      { ...session, id: 's3', demoId: 'other', title: '烏克麗麗的歌', instrument: 'ukulele', startedAt: now - 60_000 },
    ]);
    await put('arpeglow-tab-files', 'files', [
      { id: 'tab1', name: '練習曲.gp', kind: 'tab', size: 4, bytes: new ArrayBuffer(4), track: null, addedAt: now - 10 * 60_000, openedAt: now - 2 * 60_000 },
    ]);
  });
}

test('吉他：和弦跟彈與 TAB 指彈兩張一樣大的卡片並排，標題是「練習」', async ({ page }) => {
  await setup(page, 'guitar');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/chords');
  await expect(page.getByRole('heading', { level: 1, name: '練習', exact: true })).toBeVisible();
  await expect(nav(page).getByRole('link', { name: '練習', exact: true })).toHaveClass(/active/);
  const a = (await card(page, 'chords').boundingBox())!;
  const b = (await card(page, 'tab').boundingBox())!;
  expect(Math.abs(a.width - b.width)).toBeLessThan(2);
  expect(Math.abs(a.y - b.y)).toBeLessThan(2);
  expect(b.x).toBeGreaterThan(a.x + a.width - 1);
  await expect(card(page, 'chords').getByRole('link', { name: '開始練示範曲' })).toHaveAttribute('href', '/chords/play?demo=twinkle');
  const actions = page.getByRole('navigation', { name: '練習', exact: true });
  await expect(actions.getByRole('link', { name: '貼上和弦譜' })).toHaveAttribute('href', '/chords/edit');
  await expect(actions.getByRole('link', { name: '開 TAB 檔' })).toHaveAttribute('href', '/tab');
  await expect(actions.getByRole('link', { name: '找譜' })).toHaveAttribute('href', '/chords/find');
  await expect(card(page, 'tab').getByRole('link', { name: '先玩示範曲' })).toHaveAttribute('href', '/tab?demo=1');
  await expect(card(page, 'tab').getByRole('link', { name: '開自己的譜' })).toHaveAttribute('href', '/tab');
  // 沒有紀錄時不擺兩列空的
  await expect(page.getByTestId('shelf-pile')).toHaveCount(0);
});

test('烏克麗麗：和弦跟彈是主要的大卡片，TAB 指彈是下面的小卡片', async ({ page }) => {
  await setup(page, 'ukulele');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/chords');
  await expect(page.getByRole('heading', { level: 1, name: '練習', exact: true })).toBeVisible();
  await expect(card(page, 'chords')).toContainText('邊彈邊唱');
  const a = (await card(page, 'chords').boundingBox())!;
  const b = (await card(page, 'tab').boundingBox())!;
  // 不並排：TAB 在和弦下面，而且矮很多
  expect(b.y).toBeGreaterThan(a.y + a.height - 1);
  expect(b.width).toBeLessThan(a.width * 0.6);
  await expect(card(page, 'tab').getByRole('link', { name: '先玩示範曲' })).toHaveAttribute('href', '/tab?demo=1');
  await expect(card(page, 'tab').getByRole('link', { name: '開自己的譜' })).toHaveAttribute('href', '/tab');
});

test('接著練：和弦跟彈與 TAB 檔照時間混在一起，只列這把琴的和弦紀錄', async ({ page }) => {
  await setup(page, 'guitar');
  await seedRecent(page);
  await page.goto('/chords');
  const recent = page.getByTestId('shelf-pile');
  await expect(recent).toBeVisible();
  const items = recent.getByRole('listitem');
  // 兩首練過的，加上入門課程的下一課
  await expect(items).toHaveCount(3);
  // TAB 檔 2 分鐘前開過，比 3 分鐘前練的〈小星星〉新；同一首只列一次；烏克麗麗的紀錄不列
  await expect(items.nth(0)).toContainText('TAB');
  await expect(items.nth(0)).toContainText('練習曲');
  await expect(items.nth(0).getByRole('link')).toHaveAttribute('href', '/tab?file=tab1');
  const star = items.filter({ hasText: '小星星' });
  await expect(star).toHaveCount(1);
  await expect(star.locator('a')).toHaveAttribute('href', '/chords/play?demo=twinkle');
  await expect(recent).not.toContainText('烏克麗麗的歌');
});

test.describe('手機 360px', () => {
  const { defaultBrowserType: _browser, ...pixel7 } = devices['Pixel 7'];
  test.use({ ...pixel7, viewport: { width: 360, height: 780 } });

  for (const inst of ['guitar', 'ukulele'] as const) {
    test(`${inst}：卡片上下排，兩列卡片不會撐寬，導覽列一行`, async ({ page }) => {
      await setup(page, inst);
      await seedRecent(page);
      await page.goto('/chords');
      await expect(page.getByTestId('shelf-pile')).toBeVisible();
      const a = (await card(page, 'chords').boundingBox())!;
      const b = (await card(page, 'tab').boundingBox())!;
      expect(b.y).toBeGreaterThan(a.y + a.height - 1);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      const spread = await page.evaluate(() => {
        const tops = [...document.querySelectorAll('.topbar-inner > :not(.nav)')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.getBoundingClientRect().top);
        return Math.max(...tops) - Math.min(...tops);
      });
      expect(spread).toBeLessThan(20);
      // 第二行是各頁的連結，全部排在同一行
      const linkTops = await page.getByRole('navigation', { name: '主要功能' }).getByRole('link').evaluateAll((l) => l.filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.getBoundingClientRect().top));
      expect(new Set(linkTops).size).toBe(1);
    });
  }
});
