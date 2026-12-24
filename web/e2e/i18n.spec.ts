/**
 * 多國語言（docs/i18n.md）。一律無視窗。
 * 1. 調音器與每頁共用的外框：沒有寫死的字（假語言）
 * 2. 選語言：瀏覽器語言、?lang=、頁尾的選單；換語言不重新載入、不丟掉畫面上的狀態
 */
import { expect, test, type Page } from '@playwright/test';
import { openPseudo, unmarkedText } from './i18n-helpers';

async function noBackend(page: Page) {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
}
const instrument = (page: Page, id: string) => page.addInitScript((v) => localStorage.setItem('yt2midi.instrument', v), id);
const tone = (page: Page, hz: number, ms = 4000) =>
  page.evaluate(([f, d]) => (window as unknown as { tunerMock: { tone(hz: number, ms: number): void } }).tunerMock.tone(f, d), [hz, ms] as const);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('沒有寫死的字（假語言）', () => {
  test.beforeEach(async ({ page }) => {
    await noBackend(page);
    await openPseudo(page);
  });

  test('檢查本身抓得到：沒有記號的文字、標籤、canvas 都列出來，跳過的不列', async ({ page }) => {
    await page.goto('/tuner');
    await expect(page.locator('.tuner h1')).toHaveText('⟦調音器⟧');
    await page.evaluate(() => {
      document.querySelector('.tuner')!.insertAdjacentHTML(
        'beforeend',
        '<p class="bad" title="標籤">⟦有⟧沒有</p><p class="song">晴天</p><p>⟦外⟦內⟧外⟧ 12</p><p>A4</p><p hidden>看不到</p>',
      );
      document.createElement('canvas').getContext('2d')!.fillText('畫的字', 0, 0);
    });
    expect(await unmarkedText(page, { skip: ['.song'] })).toEqual(['p.bad: 沒有', 'p.bad[title]: 標籤', 'canvas: 畫的字']);
    expect(await unmarkedText(page, { root: '.tuner', skip: ['.song', '.bad'] })).toEqual([]);
  });

  test('調音器：每一種狀態', async ({ page }) => {
    await page.goto('/tuner?micmock');
    const tuner = page.locator('.tuner');
    const clean = async (state: string) => expect(await unmarkedText(page), state).toEqual([]);
    await expect(tuner.locator('h1')).toBeVisible();
    await clean('剛打開');

    await tuner.locator('.tuner-mic button').click();
    await expect(tuner.locator('.tuner-level')).toBeVisible();
    await clean('沒有聲音');
    for (const [name, hz, verdict] of [
      ['偏低', 81.5, 'is-low'],
      ['準', 110, 'is-in'],
      ['偏高', 111.5, 'is-high'],
    ] as const) {
      await tone(page, hz);
      await expect(page.getByTestId('tuner-display')).toHaveClass(new RegExp(verdict));
      await clean(name);
    }
    await tuner.locator('.tuner-string').nth(2).click();
    await clean('鎖定一根弦');
    await tuner.locator('.tuner-ref-btn').first().click();
    await expect(tuner.locator('.tuner-ref-btn.playing')).toBeVisible();
    await clean('播參考音');
    await tuner.locator('.tuner-choice').last().click();
    await expect(tuner.locator('.tuner-strings')).toHaveCount(0);
    await clean('半音階');
    await tone(page, 450);
    await expect(page.getByTestId('tuner-display')).toHaveClass(/is-high/, { timeout: 8000 });
    await clean('半音階偏高');
  });

  for (const error of ['NotAllowedError', 'SecurityError', 'NotFoundError', 'AbortError']) {
    test(`調音器開不了麥克風：${error}`, async ({ page }) => {
      await page.addInitScript((name) => {
        navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('x', name));
      }, error);
      await page.goto('/tuner');
      await page.locator('.tuner-mic button').click();
      await expect(page.locator('.tuner').getByRole('alert')).toBeVisible();
      expect(await unmarkedText(page)).toEqual([]);
    });
  }

  for (const id of ['piano', 'guitar', 'ukulele']) {
    test(`導覽列、頁尾、模式提示：${id}`, async ({ page }) => {
      await instrument(page, id);
      await page.goto(id === 'piano' ? '/chords' : '/midi');
      await expect(page.locator('.mode-gate')).toBeVisible();
      for (const root of ['.topbar', '.footer', '.mode-gate']) expect(await unmarkedText(page, { root }), root).toEqual([]);
    });
  }

  test('第一次來的樂器選擇、放不下時的樂器選單、登入按鈕', async ({ page }) => {
    await page.route('**/api/config', (route) =>
      route.fulfill({ json: { siteName: 'Arpeglow', consentVersion: '1', account: { providers: ['google'] } } }),
    );
    await page.setViewportSize({ width: 230, height: 700 });
    await page.goto('/');
    await expect(page.locator('.acct-btn')).toBeVisible();
    expect(await unmarkedText(page, { root: '.inst-pick' })).toEqual([]);
    await page.locator('.inst-btn').click();
    await expect(page.locator('.inst-pop')).toBeVisible();
    expect(await unmarkedText(page, { root: '.topbar' })).toEqual([]);
    expect(await unmarkedText(page, { root: '.footer' })).toEqual([]);
  });
});

test.describe('瀏覽器是英文', () => {
  test.use({ locale: 'en-GB' });

  test('第一次來就是英文，不先閃中文；選中文後重新整理還是中文', async ({ page }) => {
    await noBackend(page);
    // 記下畫面出現過的標題
    await page.addInitScript(() => {
      const seen = ((window as any).seen = new Set<string>());
      new MutationObserver(() => {
        const h = document.querySelector('h1')?.textContent;
        if (h) seen.add(h);
      }).observe(document, { childList: true, subtree: true, characterData: true });
    });
    await page.goto('/tuner');
    await expect(page.getByRole('heading', { level: 1, name: 'Tuner' })).toBeVisible();
    await expect(page).toHaveTitle('Tuner — Arpeglow');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(await page.evaluate(() => [...(window as any).seen])).toEqual(['Tuner']);
    expect(await page.evaluate(() => localStorage.getItem('yt2midi.locale'))).toBeNull();

    await page.getByRole('combobox', { name: 'Language' }).selectOption({ label: '繁體中文' });
    await expect(page.getByRole('heading', { level: 1, name: '調音器' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: '調音器' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-TW');
  });

  for (const id of ['piano', 'guitar', 'ukulele']) {
    test(`${id}：英文比較長，手機上不會橫向捲動，樂器三格放得下`, async ({ page }) => {
      await noBackend(page);
      await instrument(page, id);
      await page.setViewportSize({ width: 360, height: 780 });
      await page.goto('/tuner');
      await expect(page.locator('.tuner')).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await expect(page.locator('.inst-seg')).toBeVisible();
      for (const width of [768, 1024, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        expect(await overflow(page), `${width}px`).toBeLessThanOrEqual(0);
        await expect(page.locator('.inst-seg'), `${width}px`).toBeVisible();
      }
    });
  }

  test('伺服器的錯誤代碼與譜的檢查結果顯示英文', async ({ page }) => {
    await noBackend(page);
    await page.addInitScript(() => localStorage.setItem('yt2midi.consent', '1'));
    await instrument(page, 'guitar');
    await page.route('**/api/config', (route) => route.fulfill({ json: { siteName: 'Arpeglow', consentVersion: '1' } }));
    await page.route('**/api/search?*', (route) => route.fulfill({ status: 429, json: { error: 'RATE_LIMITED', message: '搜尋太頻繁，請稍等一下再試' } }));
    await page.goto('/chords/find?q=test');
    await expect(page.getByText('Too many requests. Please try again later.')).toBeVisible();

    await page.goto('/chords/edit');
    await page.locator('textarea').first().fill('[C]la [G]la [Am]la [F]la');
    await expect(page.getByTestId('sheet-check-hints')).toContainText('No tempo given');
  });
});

test('中文的瀏覽器不下載其他語言；從頁尾換語言不重新載入，調音器的狀態都在', async ({ page }) => {
  await noBackend(page);
  await instrument(page, 'guitar');
  const catalogs: string[] = [];
  page.on('request', (r) => /messages\.en\.ts|catalogs\.ts/.test(r.url()) && catalogs.push(r.url()));
  await page.goto('/tuner?micmock');
  await page.getByRole('button', { name: '開啟麥克風' }).click();
  await page.getByRole('button', { name: /5 弦 A2/ }).click();
  expect(catalogs).toEqual([]);

  await page.evaluate(() => ((window as any).sameDocument = true));
  await page.getByRole('combobox', { name: '語言' }).selectOption('en');
  await expect(page.getByRole('heading', { level: 1, name: 'Tuner' })).toBeVisible();
  await expect(page).toHaveTitle('Tuner — Arpeglow');
  await expect(page.getByRole('button', { name: 'String 5, A2 (locked)' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Turn off microphone' })).toBeVisible();
  expect(await page.evaluate(() => (window as any).sameDocument)).toBe(true);

  // 離開調音器：標題是英文的網站標題，不是換語言前的
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Features' }).click();
  await expect(page).toHaveTitle('Arpeglow — guitar chords and strumming');
});

test('?lang= 蓋過瀏覽器與以前選的，記下來並從網址拿掉；不認得的不理', async ({ page }) => {
  await noBackend(page);
  await page.goto('/tuner?micmock&lang=en#x');
  await expect(page.getByRole('heading', { level: 1, name: 'Tuner' })).toBeVisible();
  expect(new URL(page.url()).search + new URL(page.url()).hash).toBe('?micmock=#x');
  await page.goto('/tuner?lang=xx');
  await expect(page.getByRole('heading', { level: 1, name: 'Tuner' })).toBeVisible();
});
