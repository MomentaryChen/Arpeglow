/**
 * 瀑布的「簡潔特效」開關：預設全特效，勾了改簡潔、重新整理後記得；吉他模式（TAB 捲軸）不顯示。
 */
import { expect, test, type Page } from '@playwright/test';
import { denseMidi } from './denseMidi';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
});

test('簡潔特效：預設關，勾選後瀑布改簡潔並記在瀏覽器', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('yt2midi.previewViews', '["fall"]'));
  await page.goto('/midi');
  await page.getByTestId('continue-song').click();
  const settings = async () => {
    await page.getByRole('button', { name: '練習設定' }).click();
    await page.getByRole('tab', { name: '畫面' }).click();
  };
  const fall = page.locator('.fall');
  await expect(fall).toBeVisible({ timeout: 20_000 });
  await settings();
  const toggle = page.getByRole('checkbox', { name: /簡潔特效/ });
  await expect(toggle).not.toBeChecked();
  await expect(fall).toHaveAttribute('data-quality', 'full');

  if (process.env.WATERFALL_SHOTS) {
    for (const width of [1280, 360]) {
      await page.setViewportSize({ width, height: 900 });
      await page.getByRole('dialog', { name: '練習設定' }).screenshot({ path: `${process.env.WATERFALL_SHOTS}/toggle-${width}.png` });
    }
    await page.setViewportSize({ width: 1280, height: 720 });
  }
  await toggle.check();
  await expect(fall).toHaveAttribute('data-quality', 'simple');
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.fallEffects'))).toBe('simple');

  await page.reload();
  await page.getByTestId('continue-song').click();
  await expect(page.locator('.fall')).toHaveAttribute('data-quality', 'simple', { timeout: 20_000 });
  await settings();
  await expect(page.getByRole('checkbox', { name: /簡潔特效/ })).toBeChecked();

  // 取消勾選：記成 full（之後不再自動降級）
  await page.getByRole('checkbox', { name: /簡潔特效/ }).uncheck();
  await expect(page.locator('.fall')).toHaveAttribute('data-quality', 'full');
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.fallEffects'))).toBe('full');
});

test('吉他模式用 TAB 捲軸，不顯示簡潔特效開關', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('yt2midi.instrument', 'guitar'));
  await page.goto('/tab?demo=1');
  await expect(page.locator('.tab-lane')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('checkbox', { name: /簡潔特效/ })).toHaveCount(0);
});

async function openDense(page: import('@playwright/test').Page) {
  await page.addInitScript(() => localStorage.setItem('yt2midi.previewViews', '["fall"]'));
  await page.goto('/midi');
  await page.getByTestId('midi-file').setInputFiles({ name: 'dense.mid', mimeType: 'audio/midi', buffer: denseMidi() });
  await expect(page.getByText(/12,800 個音符/)).toBeVisible();
}

test('停著拖進度條不會被當成掉格', async ({ page }) => {
  await openDense(page);
  const seek = page.locator('.seekbar');
  for (let i = 0; i < 40; i++) {
    await seek.fill(String(20 + (i % 10) * 3));
    await page.waitForTimeout(80);
  }
  await expect(page.locator('.fall')).toHaveAttribute('data-quality', 'full');
});

/**
 * 讓每一格固定多花 ms 毫秒（在 requestAnimationFrame 的 callback 前面忙等）。
 * 不用 CPU 降速：降速後一格多慢要看機器，快的機器降 6 倍中位數還在預算內，測試就看機器臉色
 */
async function slowFrames(page: Page, ms: number) {
  await page.evaluate((v) => ((window as unknown as { __frameCostMs: number }).__frameCostMs = v), ms);
}

test('畫面太慢（每格固定多 40 ms）時自動改簡潔特效，只記在這次、不寫進 localStorage', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    const w = window as unknown as { __frameCostMs: number };
    w.__frameCostMs = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) =>
      raf((t) => {
        const end = performance.now() + w.__frameCostMs;
        while (performance.now() < end) {
          /* 忙等，模擬畫一格很慢 */
        }
        cb(t);
      });
  });
  await openDense(page);
  await page.locator('.seekbar').fill('100');
  await slowFrames(page, 40);
  await page.getByRole('button', { name: '播放' }).click();
  await expect(page.locator('.fall')).toHaveAttribute('data-quality', 'simple', { timeout: 20_000 });
  await slowFrames(page, 0);
  await page.getByRole('button', { name: '暫停' }).click();
  await page.getByRole('button', { name: '練習設定' }).click();
  await page.getByRole('tab', { name: '畫面' }).click();
  await expect(page.getByRole('checkbox', { name: /簡潔特效/ })).toBeChecked();
  await expect(page.getByRole('dialog', { name: '練習設定' })).toContainText('自動');
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.fallEffects'))).toBeNull();
});
