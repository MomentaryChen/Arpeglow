/**
 * 版面回歸測試。一律無視窗。
 * 1. 手機不會整頁橫向捲動：首頁 .hero::before 的光暈往左右各伸出 20px，手機上 .container 內距只有 14px，
 *    以前整頁會比畫面寬 6px（360px 寬：366；Pixel 7 的 412px：418）。要用手機模擬（isMobile）才重現得出來，
 *    桌機視窗縮窄不會。
 * 2. 「我的和弦譜」清單的譜名是 16px 粗體，而影片詳細面板（.sheet-bar）同 class 的標題維持 14px、600。
 */
import { devices, expect, test, type Page } from '@playwright/test';
import { chooseAudio, expectStep, fakeModel, openFix } from './transcribe-helpers';

const PAGES = ['/', '/find', '/midi', '/chords', '/tuner', '/tab', '/tab?demo=1', '/transcribe', '/intro'];

async function noBackend(page: Page) {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
}

/** 整頁比畫面寬多少 px（> 0 就是可以橫向捲動） */
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const width of [360, 412]) {
  test.describe(`手機 ${width}px 寬`, () => {
    // 只取手機模擬的設定；defaultBrowserType 不能寫在 describe 裡
    const { defaultBrowserType: _browser, ...pixel7 } = devices['Pixel 7'];
    test.use({ ...pixel7, viewport: { width, height: 800 } });

    for (const instrument of ['piano', 'guitar', 'ukulele']) {
      test(`${instrument} 模式：各頁不會橫向捲動`, async ({ page }) => {
        await noBackend(page);
        await page.addInitScript((inst) => localStorage.setItem('yt2midi.instrument', inst), instrument);
        for (const path of PAGES) {
          await page.goto(path);
          await expect(page.locator('main')).toBeVisible();
          await page.waitForLoadState('networkidle');
          expect(await overflow(page), `${path} 比畫面寬`).toBeLessThanOrEqual(0);
        }
      });

      test(`${instrument} 模式：轉譜的結果與修正不會橫向捲動`, async ({ page }) => {
        await noBackend(page);
        await fakeModel(page);
        await page.addInitScript((inst) => localStorage.setItem('yt2midi.instrument', inst), instrument);
        await page.goto('/transcribe');
        await chooseAudio(page);
        await expectStep(page, '結果');
        expect(await overflow(page), '結果比畫面寬').toBeLessThanOrEqual(0);
        for (const tab of ['轉譜設定', '速度', 'AI 校正'] as const) {
          if (tab === '轉譜設定') await openFix(page, tab);
          else await page.getByRole('tab', { name: tab }).click();
          expect(await overflow(page), `${tab}比畫面寬`).toBeLessThanOrEqual(0);
        }
      });
    }
  });
}

test('我的和弦譜：卡片上的譜名是譜的字體、粗體，影片詳細面板的標題不受影響', async ({ page }) => {
  await noBackend(page);
  await page.goto('/');
  await page.getByRole('button', { name: '吉他' }).click();
  await page.goto('/chords/edit');
  await page.getByRole('textbox', { name: '歌名' }).fill('晚風小站');
  await page.getByRole('textbox', { name: '和弦譜' }).fill('[C]晚風吹過[G]小小的窗');
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(page.getByText('已儲存在這台裝置上')).toBeVisible();
  await page.locator('.chord-crumb').getByRole('link', { name: '練習', exact: true }).click();

  const title = page.getByTestId('sheet-item').locator('.shelf-title strong');
  await expect(title).toHaveText('晚風小站');
  await expect(title).toHaveCSS('font-family', /Noto Serif TC|serif/);
  await expect(title).toHaveCSS('font-weight', '700');
  const textColor = await page.evaluate(() => getComputedStyle(document.body).color);
  await expect(title).toHaveCSS('color', textColor);

  // 和弦頁的樣式（chordLibrary.css）已載入；同一頁放一個影片詳細面板標題的結構，確認它仍是 styles.css 的 14px、600
  const panelTitle = await page.evaluate(() => {
    const bar = document.createElement('div');
    bar.className = 'sheet-bar';
    bar.innerHTML = '<span class="sheet-title">影片標題</span>';
    document.body.append(bar);
    const cs = getComputedStyle(bar.firstElementChild!);
    const out = { size: cs.fontSize, weight: cs.fontWeight };
    bar.remove();
    return out;
  });
  expect(panelTitle).toEqual({ size: '14px', weight: '600' });
});

for (const chosen of [true, false]) {
  test(`鋼琴首頁${chosen ? '' : '（第一次來）'}：「開始練習」在各種大小的第一個畫面裡，高的視窗譜多排幾行`, async ({ page }) => {
    await noBackend(page);
    if (chosen) await page.addInitScript(() => localStorage.setItem('yt2midi.instrument', 'piano'));
    for (const [width, height] of [
      [820, 1106],
      [768, 1024],
      [1024, 1366],
      [1440, 900],
      [1280, 600],
      [600, 960],
      [375, 812],
      [375, 667],
      [844, 390],
    ]) {
      const size = `${width}x${height}`;
      await page.setViewportSize({ width, height });
      await page.goto('/');
      const score = page.getByRole('img', { name: /歡樂頌/ });
      await expect(score).toBeVisible();
      expect(await page.evaluate(() => scrollY), size).toBe(0);
      await expect(page.getByRole('link', { name: '開始練習', exact: true }), size).toBeInViewport({ ratio: 1 });
      if (width === 820) {
        // 以前橫條下面空了 459px（第一次來是 339px）
        const barBottom = await page.locator('.desk-bar').evaluate((el) => el.getBoundingClientRect().bottom);
        expect(height - barBottom).toBeLessThan(120);
        // 譜沒有被橫條蓋到
        const [s, b] = [(await score.boundingBox())!, (await page.locator('.desk-bar').boundingBox())!];
        expect(s.y + s.height).toBeLessThanOrEqual(b.y + 10);
      }
    }
  });
}
