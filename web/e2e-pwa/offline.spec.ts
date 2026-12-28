/**
 * 裝到主畫面與離線使用：對正式 build 測（見 playwright.pwa.config.ts）。
 */
import { expect, test, type Page } from '@playwright/test';

/** 打開頁面，等 service worker 接手 */
async function openControlled(page: Page, path: string) {
  await page.goto(path);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

/** 所有快取裡的路徑 */
const cached = (page: Page) =>
  page.evaluate(async () => {
    const out: string[] = [];
    for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) out.push(new URL(r.url).pathname);
    return out;
  });

test('sw.js 與 manifest 的標頭；CSP 沒有擋下任何東西', async ({ page, request }) => {
  const sw = await request.get('/sw.js');
  expect(sw.headers()['content-type']).toContain('javascript');
  expect(sw.headers()['cache-control']).toBe('no-cache');
  const manifest = await request.get('/manifest.webmanifest');
  expect(manifest.headers()['content-type']).toContain('application/manifest+json');
  for (const icon of (await manifest.json()).icons as { src: string; type: string }[]) {
    expect((await request.get(icon.src)).headers()['content-type'], icon.src).toContain(icon.type);
  }

  const blocked: string[] = [];
  page.on('console', (m) => /Content Security Policy/i.test(m.text()) && blocked.push(m.text()));
  await openControlled(page, '/');
  // Chromium 自己解析 manifest 的結果：沒有錯誤
  const cdp = await page.context().newCDPSession(page);
  expect((await cdp.send('Page.getAppManifest')).errors).toEqual([]);
  expect(blocked).toEqual([]);
});

test('第一次打開調音器後，離線重新整理、換到首頁都能用；沒開過的頁面顯示說明', async ({ page, context }) => {
  await page.addInitScript(() => localStorage.setItem('yt2midi.instrument', 'guitar'));
  await openControlled(page, '/tuner');
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toBeVisible();
  const title = await heading.innerText();
  // 這一頁載入過的檔案全部存好才斷線：只等 TunerPage 的話，它用到的其他 chunk 可能還沒存完
  const loaded = await page.evaluate(() =>
    performance.getEntriesByType('resource').map((e) => new URL(e.name).pathname).filter((p) => p.startsWith('/assets/')),
  );
  expect(loaded.some((p) => p.includes('/TunerPage-'))).toBe(true);
  await expect.poll(() => cached(page), { timeout: 15_000 }).toEqual(expect.arrayContaining(['/', ...loaded]));

  // 沒用到的大檔案沒有被下載，/api 沒有被存
  const files = await cached(page);
  expect(files.filter((p) => /alphaTab|transcribe\.worker|^\/api|^\/models|^\/samples/.test(p))).toEqual([]);

  await context.setOffline(true);
  await page.reload();
  await expect(heading).toHaveText(title);

  // /tab 沒開過：說明，不是空白頁；導覽列還在，回得去
  await page.goto('/tab');
  await expect(page.getByRole('alert')).toContainText('目前離線');
  await page.getByRole('navigation', { name: '主要功能' }).getByRole('link', { name: '調音器' }).click();
  await expect(heading).toHaveText(title);

  // 連上網路後重新載入就好了
  await page.goto('/tab');
  await expect(page.getByRole('alert')).toContainText('目前離線');
  await context.setOffline(false);
  await page.getByRole('button', { name: '重新載入' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(heading).toBeVisible();
});

test('開過有譜的頁面後，離線重新整理還畫得出來：音樂字型也存了', async ({ page, context }) => {
  await page.addInitScript(() => localStorage.setItem('yt2midi.instrument', 'piano'));
  await openControlled(page, '/drills?d=notes&l=treble');
  const staff = page.locator('.note-staff .vf-notehead text');
  await page.getByTestId('drill-start').click();
  await expect(staff).toBeAttached();
  const loaded = await page.evaluate(() =>
    performance.getEntriesByType('resource').map((e) => new URL(e.name).pathname).filter((p) => p.startsWith('/assets/')),
  );
  expect(loaded.filter((p) => /\/bravura-.*\.woff2$/.test(p))).toHaveLength(1);
  await expect.poll(() => cached(page), { timeout: 15_000 }).toEqual(expect.arrayContaining(['/', ...loaded]));

  await context.setOffline(true);
  await page.reload();
  await page.getByTestId('drill-start').click();
  await expect(staff).toBeAttached();
  expect(await page.evaluate(() => [...document.fonts].filter((f) => f.family === 'Bravura').map((f) => f.status))).toEqual(['loaded']);
});

test('音色用過就存下來，離線拿得到；/api 離線時照樣失敗', async ({ page, context }) => {
  await openControlled(page, '/');
  const get = (url: string) => page.evaluate((u) => fetch(u).then((r) => r.status, () => 'failed'), url);
  expect(await get('/samples/piano/A4.mp3?v=test')).toBe(200);
  expect(await get('/api/health')).toBe(200);
  await expect.poll(() => cached(page)).toContain('/samples/piano/A4.mp3');
  await context.setOffline(true);
  expect(await get('/samples/piano/A4.mp3?v=test')).toBe(200);
  expect(await get('/api/health')).toBe('failed');
});
