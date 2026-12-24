/**
 * 光軌（吉他、烏克麗麗）：TAB 捲軸上方的弧，彈中的音會亮在上面；「顯示光軌」可以收起來，重新整理後記得。
 * 用吉他、烏克麗麗模式 TAB 指彈（/tab）的示範曲，不需要後端。一律無視窗。設定 LIGHT_TRAIL_SHOTS=資料夾 時順便存截圖。
 */
import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.LIGHT_TRAIL_SHOTS;

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
});

/** 網站的樂器（每次載入都設，這裡不測切換） */
async function asProfile(page: Page, id: 'piano' | 'guitar' | 'ukulele') {
  await page.addInitScript((inst) => localStorage.setItem('yt2midi.instrument', inst), id);
}

async function openPractice(page: Page, instrument: '吉他' | '烏克麗麗') {
  await asProfile(page, instrument === '吉他' ? 'guitar' : 'ukulele');
  await page.goto('/tab?demo=1');
  await expect(page.locator('.tab-lane')).toBeVisible({ timeout: 20_000 });
}

for (const [instrument, width] of [
  ['吉他', 1280],
  ['烏克麗麗', 1280],
  ['吉他', 360],
] as const) {
  test(`${instrument}：光軌在 TAB 上方，彈對的組會亮（${width}px）`, async ({ page }) => {
    await page.setViewportSize({ width, height: width > 400 ? 900 : 780 });
    await openPractice(page, instrument);
    const trail = page.locator('.light-trail');
    await expect(trail).toBeVisible();
    // 光軌緊接在 TAB 捲軸上面（同一次量，頁面上面的東西還在載入時位置會移動）
    const gap = await page.evaluate(() => {
      const b = document.querySelector('.light-trail')!.getBoundingClientRect();
      const l = document.querySelector('.tab-lane')!.getBoundingClientRect();
      return Math.abs(b.bottom - l.top);
    });
    expect(gap).toBeLessThan(2);
    const canvas = trail.getByRole('img');
    await expect(canvas).toHaveAttribute('aria-label', /彈中 0 組/);

    // 光軌的球從 TAB 捲軸的判定線飛上去：兩邊一樣寬、左緣對齊，判定線的 x 一樣（手機寬時判定線不在 18%）
    const geo = await page.evaluate(() => {
      const t = document.querySelector('.light-trail-fly')!.getBoundingClientRect();
      const l = document.querySelector('.tab-lane canvas')!.getBoundingClientRect();
      return { dl: Math.abs(t.left - l.left), dw: Math.abs(t.width - l.width) };
    });
    expect(geo.dl).toBeLessThan(1);
    expect(geo.dw).toBeLessThan(1);
    const laneHit = await page.locator('.tab-lane').getAttribute('data-hit-x');
    expect(Number(laneHit)).toBeGreaterThan(0);
    await expect(trail).toHaveAttribute('data-hit-x', laneHit!);

    // 跟彈：打開收起來的指板，在指板上彈亮的那格，彈完的組亮在光軌上
    await page.getByRole('button', { name: '顯示指板' }).click();
    await page.getByTestId(/^(prepare-start|tab-start)$/).click();
    const target = page.getByRole('group', { name: `${instrument}指板` }).locator('.fretboard-cell.target');
    for (let i = 0; i < 6; i++) {
      await expect(target.first()).toBeVisible();
      await target.first().click();
    }
    await expect(canvas).toHaveAttribute('aria-label', /彈中 [1-9]\d* 組、漏掉 0 組/);

    if (SHOTS) {
      await page.addStyleTag({ content: '.topbar { position: static !important; }' });
      await trail.scrollIntoViewIfNeeded();
      await page.waitForTimeout(900); // 等飛上去的球落地
      const tag = `${instrument === '吉他' ? 'guitar' : 'ukulele'}-${width}`;
      await page.screenshot({ path: `${SHOTS}/page-${tag}.png`, fullPage: true });
      await page.locator('.stage-views').screenshot({ path: `${SHOTS}/stage-${tag}.png` });
      await page.emulateMedia({ colorScheme: 'dark' });
      await page.waitForTimeout(200);
      await page.locator('.stage-views').screenshot({ path: `${SHOTS}/stage-${tag}-dark.png` });
    }
  });
}

test('「顯示光軌」關掉：只留一條開關，重新整理後還是關的', async ({ page }) => {
  await openPractice(page, '吉他');
  const trail = page.locator('.light-trail');
  const toggle = trail.getByRole('button', { name: '顯示光軌' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const tall = (await trail.boundingBox())!.height;
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(trail.getByRole('img')).toHaveCount(0);
  // 剩一條開關：高度剛好是 44 px 的按鈕
  const closed = (await trail.boundingBox())!.height;
  expect(closed).toBeLessThanOrEqual(44);
  expect(closed).toBeLessThan(tall);
  await page.reload();
  await expect(page.locator('.tab-lane')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.light-trail').getByRole('button', { name: '顯示光軌' })).toHaveAttribute('aria-pressed', 'false');
  await page.locator('.light-trail').getByRole('button', { name: '顯示光軌' }).click();
  await expect(page.locator('.light-trail').getByRole('img')).toBeVisible();
});

test('手機上正在彈時光軌是細細一條、沒有開關；收起來就整條不佔位置，暫停時可以再打開', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openPractice(page, '烏克麗麗');
  await page.getByTestId(/^(prepare-start|tab-start)$/).click();
  const trail = page.locator('.light-trail');
  const toggle = page.getByRole('button', { name: '顯示光軌' });
  const play = page.locator('.player-bar .play');
  await expect(trail.getByRole('img')).toBeVisible();
  await expect.poll(async () => (await trail.boundingBox())!.height).toBeLessThanOrEqual(40);
  await expect(toggle).toHaveCount(0);
  await play.click();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await play.click();
  await expect(trail).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.lightTrail'))).toBe('0');
  await play.click();
  await toggle.click();
  await expect(trail.getByRole('img')).toBeVisible();
});

test('鋼琴沒有光軌', async ({ page }) => {
  await asProfile(page, 'piano');
  await page.addInitScript(() => localStorage.setItem('yt2midi.previewViews', '["fall"]'));
  await page.goto('/midi');
  await page.getByTestId('continue-song').click();
  await expect(page.locator('.fall canvas')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.light-trail')).toHaveCount(0);
});
