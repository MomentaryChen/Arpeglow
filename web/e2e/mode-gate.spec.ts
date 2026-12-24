/**
 * 直接打開別的練習模式的頁面（分享的連結）：頁面照常顯示，上方提示「這是鋼琴模式的功能」，
 * 可以切換樂器（留在這一頁）或回自己的首頁；調音器不提示。
 */
import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  // 不需要後端：/api 一律回 503，網站設定拿不到時前端會用內建的預設值
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
});

/** 第一次載入時設定樂器（之後的切換要留在 localStorage 裡，不能每次載入都蓋掉） */
async function startAs(page: Page, instrument: string) {
  await page.addInitScript((id) => {
    if (!sessionStorage.getItem('e2e.seeded')) {
      localStorage.setItem('yt2midi.instrument', id);
      sessionStorage.setItem('e2e.seeded', '1');
    }
  }, instrument);
}

const gate = (page: Page) => page.getByRole('complementary', { name: '練習模式提示' });
const nav = (page: Page) => page.getByRole('navigation', { name: '主要功能' });

test('吉他模式打開 /midi：頁面照常顯示，提示「這是鋼琴模式的功能」，切換到鋼琴後留在這一頁', async ({ page }) => {
  await startAs(page, 'guitar');
  await page.goto('/midi');
  await expect(page).toHaveURL(/\/midi$/);
  await expect(gate(page)).toContainText('這是鋼琴模式的功能');
  await expect(gate(page)).toContainText('你現在是吉他模式');
  await expect(gate(page).getByRole('button', { name: '回吉他首頁' })).toBeVisible();

  await gate(page).getByRole('button', { name: '切換到鋼琴' }).click();
  await expect(page).toHaveURL(/\/midi$/);
  await expect(gate(page)).toHaveCount(0);
  await expect(page.locator('.app')).toHaveAttribute('data-mode', 'notes');
  await expect(nav(page).getByRole('link', { name: '練習', exact: true })).toHaveAttribute('href', '/midi');
  // 存起來了：重新整理還是鋼琴、沒有提示
  await page.reload();
  await expect(page.locator('.app')).toHaveAttribute('data-mode', 'notes');
  await expect(gate(page)).toHaveCount(0);
});

test('烏克麗麗模式打開 /midi：「回烏克麗麗首頁」回到和弦首頁，樂器不變', async ({ page }) => {
  await startAs(page, 'ukulele');
  await page.goto('/midi');
  await expect(gate(page)).toContainText('這是鋼琴模式的功能');
  await gate(page).getByRole('button', { name: '回烏克麗麗首頁' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.app')).toHaveAttribute('data-mode', 'chords');
  await expect(page.getByRole('heading', { level: 1, name: /烏克麗麗/ })).toBeVisible();
  await expect(gate(page)).toHaveCount(0);
});

test('吉他模式打開 /find（找曲子）：跟 /midi 一樣提示；切換到鋼琴後留在這一頁，從選單換回吉他就回首頁', async ({ page }) => {
  await startAs(page, 'guitar');
  await page.goto('/find');
  await expect(page.getByRole('heading', { level: 1, name: '找曲子' })).toBeVisible();
  await expect(gate(page)).toContainText('這是鋼琴模式的功能');
  await gate(page).getByRole('button', { name: '切換到鋼琴' }).click();
  await expect(page).toHaveURL(/\/find$/);
  await expect(gate(page)).toHaveCount(0);
  await expect(nav(page).getByRole('link', { name: '找曲子' })).toHaveAttribute('aria-current', 'page');
  await expect(page).toHaveTitle('找曲子 — Arpeglow');

  await page.getByRole('menuitemradio', { name: '吉他' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: /拿起吉他/ })).toBeVisible();
});

for (const id of ['guitar', 'ukulele']) {
  test(`${id} 模式打開 /transcribe：轉譜兩個模式都能用，不提示`, async ({ page }) => {
    await startAs(page, id);
    await page.goto('/transcribe');
    await expect(page.locator('.app')).toHaveAttribute('data-instrument', id);
    await expect(page.getByRole('heading', { level: 1, name: /音檔轉譜/ })).toBeVisible();
    await expect(gate(page)).toHaveCount(0);
  });
}

test('鋼琴模式打開 /chords/find：可以切換到吉他或烏克麗麗；選烏克麗麗後留在找譜頁', async ({ page }) => {
  await startAs(page, 'piano');
  await page.goto('/chords/find');
  await expect(gate(page)).toContainText('這是吉他、烏克麗麗模式的功能');
  await expect(gate(page)).toContainText('你現在是鋼琴模式');
  await expect(gate(page).getByRole('button', { name: '切換到吉他' })).toBeVisible();
  await expect(gate(page).getByRole('button', { name: '回鋼琴首頁' })).toBeVisible();
  await gate(page).getByRole('button', { name: '切換到烏克麗麗' }).click();
  await expect(page).toHaveURL(/\/chords\/find$/);
  await expect(gate(page)).toHaveCount(0);
  await expect(page.locator('.app')).toHaveAttribute('data-mode', 'chords');
  await expect(page.getByRole('heading', { level: 1, name: '找烏克麗麗譜' })).toBeVisible();
});

test('沒選過樂器打開分享的 /chords/play 連結：照常可以練，提示用「回首頁」', async ({ page }) => {
  await page.goto('/chords/play?demo=twinkle');
  await expect(page).toHaveURL(/\/chords\/play\?demo=twinkle$/);
  await expect(gate(page)).toContainText('這是吉他、烏克麗麗模式的功能');
  await expect(gate(page)).not.toContainText('你現在是鋼琴模式');
  await expect(gate(page).getByRole('button', { name: '回首頁' })).toBeVisible();
  await gate(page).getByRole('button', { name: '切換到吉他' }).click();
  await expect(page).toHaveURL(/\/chords\/play\?demo=twinkle$/);
  await expect(gate(page)).toHaveCount(0);
  await expect(page.locator('.app')).toHaveAttribute('data-mode', 'chords');
});

test('鋼琴模式打開 /tuner：不提示（調音器任何樂器都能用）', async ({ page }) => {
  await startAs(page, 'piano');
  await page.goto('/tuner');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(gate(page)).toHaveCount(0);
});

test('模式一致、或不屬於任何模式的頁面：不提示', async ({ page }) => {
  await startAs(page, 'guitar');
  for (const path of ['/chords', '/chords/edit', '/', '/intro', '/privacy']) {
    await page.goto(path);
    await expect(page.locator('.app')).toHaveAttribute('data-mode', 'chords');
    await expect(gate(page), path).toHaveCount(0);
  }
});
