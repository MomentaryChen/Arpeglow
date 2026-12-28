/**
 * 找譜（/chords/find）。一律無視窗；/api 全部用 page.route 擋掉，不會真的打 YouTube。
 * - 同意前不搜尋；同意後帶 instrument=guitar 搜尋。
 * - 標記、順序、「只看有免費譜的」篩選。
 * - 影片詳細：譜連結（種類、網站、付費、短網址提醒），點了先做安全檢查。
 * - 匯入說明裡的和弦 → 預覽 → 存進我的和弦譜 → 跟彈頁；NO_CHORDS。
 * - 360px 手機版面。
 * 設定 SHEET_SEARCH_SHOTS=<資料夾> 會順便存截圖。
 */
import { expect, test, type Page, type Route } from '@playwright/test';

const SHOTS = process.env.SHEET_SEARCH_SHOTS;

const THUMB =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#3a2a10"/></svg>');

const CONFIG = {
  siteName: 'Arpeglow',
  operatorName: null,
  contactEmail: null,
  contactGithub: null,
  governingLaw: null,
  legalEffectiveDate: null,
  consentVersion: '1',
  eventsRetentionDays: 400,
  searchCacheHours: 24,
  takedownResponseDays: 3,
};

const base = (id: string, title: string, extra: Record<string, unknown>) => ({
  id,
  title,
  channelTitle: `${id} 吉他教室`,
  channelId: `ch-${id}`,
  publishedAt: '2026-05-01T00:00:00Z',
  thumbnail: THUMB,
  duration: '5:12',
  viewCount: 12000,
  likeCount: 300,
  links: [],
  hasMidiLink: false,
  hasDownloadLink: false,
  mentionsMidi: false,
  relevant: true,
  ...extra,
});

/** 伺服器已經排好的順序：免費（1–3）→ 付費 → 沒有附譜 */
const ITEMS = [
  base('free2', '晴天 吉他彈唱教學（附和弦譜）', {
    sheetTier: 2,
    descriptionChords: false,
    sheets: [
      { url: 'https://bit.ly/abc123', host: 'bit.ly', label: '譜在這', kind: 'unknown', tier: null, paid: false },
      { url: 'https://tabs.ultimate-guitar.com/tab/sunny-chords', host: 'tabs.ultimate-guitar.com', label: 'Chords', kind: 'chords', tier: 2, paid: false },
    ],
  }),
  // 說明裡有和弦；hasMidiLink 故意設 true：確認找譜頁不會因此出現找曲子的標記
  base('desc1', '晴天 簡單版 吉他教學', { sheetTier: 1, descriptionChords: true, sheets: [], hasMidiLink: true, mentionsMidi: true }),
  base('tab3', '晴天 指彈 TAB', {
    sheetTier: 3,
    descriptionChords: false,
    sheets: [{ url: 'https://www.songsterr.com/a/wsa/sunny-tab', host: 'www.songsterr.com', label: 'TAB', kind: 'tab', tier: 3, paid: false }],
  }),
  base('paid4', '晴天 完整編曲', {
    sheetTier: 4,
    descriptionChords: false,
    sheets: [{ url: 'https://www.patreon.com/posts/sunny', host: 'www.patreon.com', label: '完整譜', kind: 'site', tier: 4, paid: true }],
  }),
  base('none0', '晴天 cover', { sheetTier: null, descriptionChords: false, sheets: [] }),
];

const CHORDS = {
  videoId: 'desc1',
  title: '晴天 簡單版 吉他教學',
  channel: 'desc1 吉他教室',
  text: 'C           G\n故事的小黃花\nAm          F\n從出生那年就飄著\n',
  capo: 2,
  key: 'C',
};

interface Calls {
  search: URL[];
  chords: URL[];
}

async function mockApi(page: Page, opts: { consented?: boolean; chords?: (route: Route) => Promise<void> } = {}): Promise<Calls> {
  const calls: Calls = { search: [], chords: [] };
  // 先擋掉全部，再加特定的（後加的優先）
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.route('**/api/config', (route) => route.fulfill({ json: CONFIG }));
  await page.route('**/api/track', (route) => route.fulfill({ status: 204, body: '' }));
  await page.route('**/api/search?**', (route) => {
    const url = new URL(route.request().url());
    calls.search.push(url);
    return route.fulfill({
      json: { query: url.searchParams.get('q'), items: ITEMS, nextPageToken: null, cached: false, cacheSource: null, instrument: 'guitar' },
    });
  });
  await page.route('**/api/videos/*/chords?**', async (route) => {
    calls.chords.push(new URL(route.request().url()));
    if (opts.chords) return opts.chords(route);
    return route.fulfill({ json: CHORDS });
  });
  await page.route('**/api/link-check?**', (route) => {
    const u = new URL(route.request().url()).searchParams.get('u')!;
    const shortened = u.includes('bit.ly');
    const finalUrl = shortened ? 'https://example.com/sunny-chords' : u;
    return route.fulfill({
      json: {
        url: u,
        host: new URL(u).host,
        finalUrl,
        finalHost: new URL(finalUrl).host,
        shortener: shortened,
        expanded: shortened,
        hops: [],
        verdict: 'ok',
        blocked: false,
        warnings: [],
      },
    });
  });
  // 不載入真的 YouTube 播放器
  await page.route(/youtube(-nocookie)?\.com|ytimg\.com/, (route) => route.fulfill({ status: 204, body: '' }));
  await page.addInitScript((consented) => {
    try {
      if (!localStorage.getItem('yt2midi.instrument')) localStorage.setItem('yt2midi.instrument', 'guitar');
      if (consented) localStorage.setItem('yt2midi.consent', '1');
    } catch {}
  }, opts.consented ?? true);
  return calls;
}

async function expectNoMidi(page: Page) {
  await expect(page.locator('body')).not.toContainText('MIDI');
  expect(await page.title()).not.toContain('MIDI');
}

const cards = (page: Page) => page.getByTestId('fs-card');

test('同意前不搜尋；同意後用吉他搜尋', async ({ page }) => {
  const calls = await mockApi(page, { consented: false });
  await page.goto('/chords/find?q=%E6%99%B4%E5%A4%A9');
  await expect(page.getByRole('region', { name: '使用前請先同意' })).toBeVisible();
  await expect(page.getByText('即將搜尋：晴天')).toBeVisible();
  await expect(cards(page)).toHaveCount(0);
  expect(calls.search).toHaveLength(0);
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.visitorId'))).toBeNull();

  await page.getByRole('button', { name: '我同意，開始搜尋' }).click();
  await expect(cards(page)).toHaveCount(3);
  expect(calls.search).toHaveLength(1);
  expect(calls.search[0].searchParams.get('q')).toBe('晴天');
  expect(calls.search[0].searchParams.get('instrument')).toBe('guitar');
});

test('搜尋：標記、順序、只看有免費譜的', async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto('/chords/find');
  await expect(page.getByRole('heading', { level: 1, name: '找吉他譜' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: '主要功能' }).getByRole('link', { name: '找譜' })).toHaveClass(/active/);
  const box = page.getByRole('searchbox', { name: '搜尋吉他譜的歌名' });
  await expect(box).toHaveAttribute('placeholder', '歌名，例如 晴天');
  await expect(page.getByText('常見歌名可以加上歌手，例如「再見 張震嶽」')).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/find-desktop-start.png`, fullPage: true });

  await box.fill('晴天');
  await box.press('Enter');
  await expect(page).toHaveURL(/\/chords\/find\?q=%E6%99%B4%E5%A4%A9$/);
  await expect(page.getByRole('heading', { name: '「晴天」的吉他譜' })).toBeVisible();

  // 預設只看有免費譜的（有符合的）：免費和弦譜、說明裡有和弦、免費 TAB
  const toggle = page.getByRole('switch', { name: /只看有免費譜的/ });
  await expect(toggle).toBeChecked();
  await expect(cards(page)).toHaveCount(3);
  await expect(cards(page).nth(0)).toContainText('免費和弦譜');
  await expect(cards(page).nth(1)).toContainText('說明裡有和弦，可直接匯入');
  await expect(cards(page).nth(2)).toContainText('免費 TAB');
  await expect(page.getByText('其中 3 部有免費譜')).toBeVisible();
  await expect(page.getByText('搜尋結果來自 YouTube')).toBeVisible();
  await expectNoMidi(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/find-desktop-results.png`, fullPage: true });

  await toggle.uncheck();
  await expect(cards(page)).toHaveCount(5);
  expect(await cards(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-tier')))).toEqual(['2', '1', '3', '4', 'none']);
  await expect(cards(page).nth(3)).toContainText('付費');
  await expect(cards(page).nth(4)).toContainText('沒有附譜');
  expect(calls.search).toHaveLength(1);
  expect(calls.chords).toHaveLength(0);
});

test('影片詳細：譜連結、短網址提醒、先做安全檢查；返回鍵關閉', async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto('/chords/find?q=%E6%99%B4%E5%A4%A9');
  await cards(page).nth(0).click();
  const dialog = page.getByRole('dialog', { name: '影片詳細資訊' });
  await expect(dialog).toBeVisible();
  const links = dialog.getByTestId('fs-sheet-link');
  await expect(links).toHaveCount(2);
  // 免費和弦譜排在看不出來的短網址前面
  await expect(links.nth(0)).toContainText('和弦譜 · tabs.ultimate-guitar.com');
  await expect(links.nth(1)).toContainText('連結 · bit.ly');
  await expect(links.nth(1)).toContainText('看不出會連到哪裡');
  await expectNoMidi(page);
  if (SHOTS) {
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/find-desktop-detail.png` });
  }

  await links.nth(1).getByRole('button', { name: /譜在這/ }).click();
  const gate = page.getByRole('dialog', { name: '即將離開本站' });
  await expect(gate).toContainText('example.com');
  const go = gate.getByRole('link', { name: '前往' });
  await expect(go).toHaveAttribute('href', 'https://example.com/sunny-chords');
  await expect(go).toHaveAttribute('target', '_blank');
  await gate.getByRole('button', { name: '取消' }).click();
  await expect(gate).toHaveCount(0);

  // 付費的連結標「付費」
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/q=%E6%99%B4%E5%A4%A9/);
  await page.getByRole('switch', { name: /只看有免費譜的/ }).uncheck();
  await cards(page).nth(3).click();
  await expect(dialog.getByTestId('fs-sheet-link')).toContainText('付費');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(calls.search).toHaveLength(1);
});

test('匯入說明裡的和弦 → 預覽 → 存起來開始練', async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto('/chords/find?q=%E6%99%B4%E5%A4%A9');
  await cards(page).nth(1).click();
  const dialog = page.getByRole('dialog', { name: '影片詳細資訊' });
  await expect(dialog.getByText('說明裡有和弦', { exact: false }).first()).toBeVisible();
  expect(calls.chords).toHaveLength(0);

  await dialog.getByRole('button', { name: '匯入練習' }).click();
  const pv = page.getByTestId('fs-import-preview');
  await expect(pv).toBeVisible();
  expect(calls.chords).toHaveLength(1);
  expect(calls.chords[0].pathname).toBe('/api/videos/desc1/chords');
  expect(calls.chords[0].searchParams.get('instrument')).toBe('guitar');
  await expect(pv.getByRole('heading', { name: '匯入〈晴天 簡單版 吉他教學〉' })).toBeVisible();
  await expect(pv.getByTestId('chord-summary')).toContainText('用到 4 個和弦');
  await expect(pv.getByText('移調夾')).toBeVisible();
  await expect(pv).toContainText('來源：desc1 吉他教室 YouTube');
  await expect(pv).toContainText('只存在這台裝置');
  await expect(pv.getByTestId('fs-chord-check')).toHaveCount(0);
  await expect(pv).toContainText('只使用你有權使用的譜');
  await expectNoMidi(page);
  if (SHOTS) {
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/find-desktop-import.png` });
  }

  // 關掉再開：不會再問一次伺服器
  await pv.getByRole('button', { name: '取消' }).click();
  await dialog.getByRole('button', { name: '匯入練習' }).click();
  await expect(pv).toBeVisible();
  expect(calls.chords).toHaveLength(1);

  await pv.getByRole('button', { name: '存到我的和弦譜並開始練' }).click();
  await expect(page).toHaveURL(/\/chords\/play\?id=/);
  await expect(page.getByRole('heading', { level: 1, name: '晴天 簡單版 吉他教學' })).toBeVisible();
  await expect(page.getByTestId('cp-current')).toHaveText('C');

  // 我的和弦譜裡有這一份
  await page.goto('/chords');
  await expect(page.getByTestId('sheet-item').getByTitle('開啟 晴天 簡單版 吉他教學')).toBeVisible();
});

test('匯入：存起來先編輯', async ({ page }) => {
  await mockApi(page);
  await page.goto('/chords/find?q=%E6%99%B4%E5%A4%A9');
  await cards(page).nth(1).click();
  await page.getByRole('button', { name: '匯入練習' }).click();
  await page.getByTestId('fs-import-preview').getByRole('button', { name: '存起來，先編輯' }).click();
  await expect(page).toHaveURL(/\/chords\/edit\?id=/);
  await expect(page.locator('textarea').first()).toHaveValue(/\{c: 來源：desc1 吉他教室 YouTube\}/);
});

test('匯入預覽：和弦可能不對時說有幾個，可以直接到編輯頁檢查', async ({ page }) => {
  const line = (chords: string) => chords.split(' ').map((c) => `[${c}]啦啦`).join('');
  const text = [line('C G Am F'), line('C G Am F'), line('C G Am F'), line('C G A F'), line('C Xyz F C')].join('\n');
  await mockApi(page, { chords: (route) => route.fulfill({ json: { ...CHORDS, text } }) });
  await page.goto('/chords/find?q=%E6%99%B4%E5%A4%A9');
  await cards(page).nth(1).click();
  await page.getByRole('button', { name: '匯入練習' }).click();
  const note = page.getByTestId('fs-chord-check');
  await expect(note).toContainText('有 2 個和弦可能不對');
  if (SHOTS) {
    for (const theme of ['light', 'dark'])
      for (const instrument of ['guitar', 'ukulele'])
        for (const [width, height] of [[1280, 800], [820, 1180], [375, 812], [844, 390]]) {
          await page.setViewportSize({ width, height });
          await page.evaluate(([t, i]) => {
            document.documentElement.dataset.theme = t;
            document.querySelector<HTMLElement>('.app')!.dataset.instrument = i;
          }, [theme, instrument]);
          await page.waitForTimeout(250);
          await page.screenshot({ path: `${SHOTS}/4-import-${instrument}-${theme}-${width}.png` });
        }
  }
  await page.getByTestId('fs-import-preview').getByRole('button', { name: '存起來，先編輯' }).click();
  await expect(page).toHaveURL(/\/chords\/edit\?id=/);
  await expect(page.getByTestId('sheet-check-checks')).toContainText('「A」可能是「Am」');
});

test('匯入：說明裡其實沒有和弦（NO_CHORDS）、配額用完', async ({ page }) => {
  let n = 0;
  await mockApi(page, {
    chords: (route) =>
      ++n === 1
        ? route.fulfill({ status: 404, json: { error: 'NO_CHORDS' } })
        : route.fulfill({ status: 429, json: { error: 'QUOTA_EXCEEDED', message: '今天的搜尋額度已用完', retryAfterSec: 3600 } }),
  });
  await page.goto('/chords/find?q=%E6%99%B4%E5%A4%A9');
  await cards(page).nth(1).click();
  const dialog = page.getByRole('dialog', { name: '影片詳細資訊' });
  await dialog.getByRole('button', { name: '匯入練習' }).click();
  await expect(dialog.getByRole('alert')).toContainText('沒有找到可以匯入的和弦');
  await expect(page.getByTestId('fs-import-preview')).toHaveCount(0);

  await dialog.getByRole('button', { name: '匯入練習' }).click();
  await expect(dialog.getByRole('alert')).toContainText('今天的搜尋額度已用完（約 60 分鐘後）');
});

test('搜尋失敗：顯示錯誤', async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/search?**', (route) =>
    route.fulfill({ status: 429, json: { error: 'QUOTA_EXCEEDED', message: '今天的搜尋額度已用完', retryAfterSec: 600 } }),
  );
  await page.goto('/chords/find?q=%E6%99%B4%E5%A4%A9');
  await expect(page.locator('.error')).toContainText('今天的搜尋額度已用完（約 10 分鐘後）');
  await expect(cards(page)).toHaveCount(0);
});

test('360px：不會橫向捲動，按鈕夠大', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await mockApi(page);
  await page.goto('/chords/find?q=%E6%99%B4%E5%A4%A9');
  await expect(cards(page)).toHaveCount(3);
  await expect(page.getByRole('navigation', { name: '主要功能' }).getByRole('link', { name: '找譜' })).toBeVisible();
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  // 手機的導覽列固定兩行（標誌與樂器切換、各頁連結），不會擠出第三行
  expect(await page.locator('.topbar').evaluate((e) => e.getBoundingClientRect().height)).toBeLessThan(110);
  for (const el of [
    page.getByRole('switch', { name: /只看有免費譜的/ }).locator('xpath=..'),
    page.getByRole('button', { name: '找譜' }),
    cards(page).nth(0),
  ]) {
    const b = await el.boundingBox();
    expect(b!.height, await el.evaluate((e) => e.outerHTML.slice(0, 80))).toBeGreaterThanOrEqual(44);
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/find-mobile-results.png`, fullPage: true });

  await cards(page).nth(1).click();
  await expect(page.getByRole('button', { name: '返回清單' })).toBeVisible();
  const imp = page.getByRole('button', { name: '匯入練習' });
  // 面板打開的動畫還在跑時，量到的會是 43.99997
  expect(Math.round((await imp.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await imp.click();
  const pv = page.getByTestId('fs-import-preview');
  await expect(pv).toBeVisible();
  for (const name of ['存到我的和弦譜並開始練', '存起來，先編輯', '取消']) {
    expect((await pv.getByRole('button', { name }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  if (SHOTS) {
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/find-mobile-import.png` });
  }
  await expectNoMidi(page);
});

test('深色主題：結果頁、影片詳細、匯入預覽', async ({ page }) => {
  await mockApi(page);
  await page.addInitScript(() => {
    try {
      localStorage.setItem('yt2midi.theme', 'dark');
    } catch {}
  });
  await page.goto('/chords/find?q=%E6%99%B4%E5%A4%A9');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('switch', { name: /只看有免費譜的/ }).uncheck();
  await expect(cards(page)).toHaveCount(5);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/find-dark-results.png`, fullPage: true });
  await cards(page).nth(0).click();
  if (SHOTS) {
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/find-dark-detail.png` });
  }
  await page.keyboard.press('Escape');
  await cards(page).nth(1).click();
  await page.getByRole('button', { name: '匯入練習' }).click();
  await expect(page.getByTestId('fs-import-preview')).toBeVisible();
  if (SHOTS) {
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/find-dark-import.png` });
  }
});

test('設定還沒載入：先顯示佔位卡片，不會閃出「沒有找到」', async ({ page }) => {
  await mockApi(page);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route('**/api/config', async (route) => {
    await gate;
    await route.fulfill({ json: CONFIG });
  });
  await page.goto('/chords/find?q=%E6%99%B4%E5%A4%A9');
  await expect(page.getByTestId('fs-skeleton')).toBeVisible();
  await expect(page.getByText('沒有找到相關影片')).toHaveCount(0);
  release();
  await expect(cards(page)).toHaveCount(3);
  await expect(page.getByText('沒有找到相關影片')).toHaveCount(0);
});

test('換成烏克麗麗：不自動重新搜尋，按了才用烏克麗麗搜', async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto('/chords/find?q=%E6%99%B4%E5%A4%A9');
  await expect(cards(page)).toHaveCount(3);
  await page.getByRole('menuitemradio', { name: /烏克麗麗/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: '找烏克麗麗譜' })).toBeVisible();
  await expect(page).toHaveURL(/\/chords\/find\?q=/);
  await expect(page.getByText('這些結果是用吉他搜尋的。')).toBeVisible();
  await expect(cards(page)).toHaveCount(3);
  expect(calls.search).toHaveLength(1);

  await page.getByRole('button', { name: '改用烏克麗麗重新搜尋' }).click();
  await expect(page.getByRole('heading', { name: '「晴天」的烏克麗麗譜' })).toBeVisible();
  expect(calls.search).toHaveLength(2);
  expect(calls.search[1].searchParams.get('instrument')).toBe('ukulele');
});
