/**
 * 找曲子／找譜的共同入口（三種樂器）。一律無視窗；/api 全部用 page.route 擋掉，不會真的打 YouTube。
 * - 導覽列：鋼琴「找曲子」、吉他與烏克麗麗「找譜」，都在第二個位置；360px（含登入後）一行放得下。
 * - 網址 ?q=：鋼琴 /?q=、找譜 /chords/find?q=（&in= 指定樂器）。
 * - 換樂器再找：按了才用那個樂器搜尋一次（每按一次只多一次搜尋）；上一頁 / 下一頁、關掉影片、從選單換樂器都不會再搜尋。
 *   不切換網站的樂器模式，另外提供「切換到 X 模式」。
 * - 每張卡片一個回到練習的主要動作：外部連結先做安全檢查，之後顯示「下載後到練習開啟」。
 * - 練習頁的「還沒有曲子？」「還沒有譜？」連到搜尋。
 */
import { devices, expect, test, type Page } from '@playwright/test';

const THUMB =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#20304a"/></svg>');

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

const base = (id: string, title: string, extra: Record<string, unknown> = {}) => ({
  id,
  title,
  channelTitle: `${id} channel`,
  channelId: `ch-${id}`,
  publishedAt: '2026-05-01T00:00:00Z',
  thumbnail: THUMB,
  duration: '4:00',
  viewCount: 1000,
  likeCount: 10,
  links: [],
  hasMidiLink: false,
  hasDownloadLink: false,
  mentionsMidi: false,
  relevant: true,
  ...extra,
});

/** 鋼琴（不帶 instrument）的結果：附 MIDI 連結 */
const PIANO = [
  base('pmidi', '晴天 Piano Tutorial (MIDI)', {
    hasMidiLink: true,
    links: [{ url: 'https://example.com/sunny.mid', host: 'example.com', label: 'MIDI 下載', kind: 'midi' }],
  }),
];

/** 吉他、烏克麗麗的結果：一部附和弦譜連結、一部附 TAB 連結（標題帶樂器，分得出是哪次搜尋） */
const sheets = (inst: string) => [
  base(`${inst}-chords`, `晴天 ${inst} 彈唱（附和弦譜）`, {
    sheetTier: 2,
    descriptionChords: false,
    sheets: [{ url: 'https://chords.example.com/sunny', host: 'chords.example.com', label: 'Chords', kind: 'chords', tier: 2, paid: false }],
  }),
  base(`${inst}-tab`, `晴天 ${inst} 指彈 TAB`, {
    sheetTier: 3,
    descriptionChords: false,
    sheets: [{ url: 'https://tab.example.com/sunny', host: 'tab.example.com', label: 'TAB', kind: 'tab', tier: 3, paid: false }],
  }),
];

interface Calls {
  search: URL[];
}

async function mockApi(page: Page, opts: { signedIn?: boolean; empty?: boolean } = {}): Promise<Calls> {
  const calls: Calls = { search: [] };
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.route('**/api/config', (route) =>
    route.fulfill({ json: opts.signedIn ? { ...CONFIG, account: { providers: ['google'] } } : CONFIG }),
  );
  if (opts.signedIn) {
    await page.route('**/api/account/me', (route) =>
      route.fulfill({ json: { account: { id: 'acc-e2e', identities: [{ provider: 'google' }] }, notices: { unread: 0 } } }),
    );
  }
  await page.route('**/api/track', (route) => route.fulfill({ status: 204, body: '' }));
  await page.route('**/api/dashboard', (route) =>
    route.fulfill({ json: { generatedAt: '2026-12-01T00:00:00Z', featured: [], trending: [], recent: [], searchedMidi: [] } }),
  );
  await page.route('**/api/search?**', (route) => {
    const url = new URL(route.request().url());
    calls.search.push(url);
    const inst = url.searchParams.get('instrument');
    const items = opts.empty ? [] : inst ? sheets(inst) : PIANO;
    return route.fulfill({
      json: { query: url.searchParams.get('q'), items, nextPageToken: null, cached: false, cacheSource: null, ...(inst ? { instrument: inst } : {}) },
    });
  });
  await page.route('**/api/link-check?**', (route) => {
    const u = new URL(route.request().url()).searchParams.get('u')!;
    const host = new URL(u).host;
    return route.fulfill({
      json: { url: u, host, finalUrl: u, finalHost: host, shortener: false, expanded: false, hops: [], verdict: 'ok', blocked: false, warnings: [] },
    });
  });
  // 不載入真的 YouTube 播放器，也不真的打開外部網站
  await page.route(/^https:\/\/([^/]+\.)?(youtube(-nocookie)?\.com|ytimg\.com|example\.com)\//, (route) => route.fulfill({ status: 204, body: '' }));
  return calls;
}

/** 第一次載入時設定樂器與同意（之後頁面裡的切換要留著） */
async function startAs(page: Page, instrument: string, consented = true) {
  await page.addInitScript(
    ({ inst, consent }) => {
      try {
        if (sessionStorage.getItem('e2e.seeded')) return;
        sessionStorage.setItem('e2e.seeded', '1');
        localStorage.setItem('yt2midi.instrument', inst);
        if (consent) localStorage.setItem('yt2midi.consent', '1');
      } catch {}
    },
    { inst: instrument, consent: consented },
  );
}

const nav = (page: Page) => page.getByRole('navigation', { name: '主要功能' });
const switchRow = (page: Page) => page.getByRole('group', { name: '換樂器再找' });
const gate = (page: Page) => page.getByRole('complementary', { name: '練習模式提示' });
const pianoCards = (page: Page) => page.locator('.results > ul.list .card');
const sheetCards = (page: Page) => page.getByTestId('fs-card');
const Q = '晴天';
const QS = encodeURIComponent(Q);

for (const [inst, label] of [
  ['piano', '找曲子'],
  ['guitar', '找譜'],
  ['ukulele', '找譜'],
] as const) {
  test(`${inst}：導覽列第二個是「${label}」`, async ({ page }) => {
    await mockApi(page);
    await startAs(page, inst);
    await page.goto('/');
    await expect(nav(page).getByRole('link').nth(0)).toHaveText('練習');
    await expect(nav(page).getByRole('link').nth(1)).toHaveText(label);
    await expect(nav(page).getByText('取得曲子')).toHaveCount(0);
  });
}

test('鋼琴：/?q= 直接搜尋一次；關掉影片面板、按上一頁回來都不會再搜', async ({ page }) => {
  const calls = await mockApi(page);
  await startAs(page, 'piano');
  await page.goto(`/?q=${QS}`);
  await expect(page.getByRole('heading', { level: 1, name: `「${Q}」的搜尋結果` })).toBeVisible();
  await expect(pianoCards(page)).toHaveCount(1);
  expect(calls.search).toHaveLength(1);
  expect(calls.search[0].searchParams.get('q')).toBe(Q);
  expect(calls.search[0].searchParams.get('instrument')).toBeNull();

  // 影片面板：開了再關
  await pianoCards(page).first().click();
  const sheet = page.getByRole('dialog', { name: '影片詳細資訊' });
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/\\?q=${QS}$`));

  // 換一首：網址換成新的歌名；上一頁回到「晴天」再搜一次（伺服器有快取），回首頁就清掉結果
  const box = page.getByRole('searchbox', { name: '搜尋歌名' }).first();
  await box.fill('小幸運');
  await box.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: '「小幸運」的搜尋結果' })).toBeVisible();
  await expect(page).toHaveURL(/\/\?q=%E5%B0%8F%E5%B9%B8%E9%81%8B$/);
  expect(calls.search).toHaveLength(2);
  await page.locator('a.brand').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: /打開琴/ })).toBeVisible();
  expect(calls.search).toHaveLength(2);
});

test('鋼琴：沒同意打開 /?q=，先問同意，同意後才搜尋', async ({ page }) => {
  const calls = await mockApi(page);
  await startAs(page, 'piano', false);
  await page.goto(`/?q=${QS}`);
  const consent = page.getByRole('dialog', { name: '使用前請先同意' });
  await expect(consent).toContainText(`即將搜尋：${Q}`);
  expect(calls.search).toHaveLength(0);
  await consent.getByRole('button', { name: '我同意，開始搜尋' }).click();
  await expect(page.getByRole('heading', { level: 1, name: `「${Q}」的搜尋結果` })).toBeVisible();
  expect(calls.search).toHaveLength(1);
});

test('鋼琴結果 → 換樂器再找「吉他」：只多一次吉他搜尋，網站還是鋼琴模式，可以選擇切換', async ({ page }) => {
  const calls = await mockApi(page);
  await startAs(page, 'piano');
  await page.goto(`/?q=${QS}`);
  await expect(pianoCards(page)).toHaveCount(1);
  await expect(switchRow(page)).toContainText('按了才會用那個樂器搜尋同一個歌名');
  expect(calls.search).toHaveLength(1);

  await switchRow(page).getByRole('button', { name: '吉他' }).click();
  await expect(page).toHaveURL(new RegExp(`/chords/find\\?q=${QS}&in=guitar$`));
  await expect(page.getByRole('heading', { name: `「${Q}」的吉他譜` })).toBeVisible();
  await expect(sheetCards(page)).toHaveCount(2);
  expect(calls.search).toHaveLength(2);
  expect(calls.search[1].searchParams.get('instrument')).toBe('guitar');
  // 網站還是鋼琴模式（導覽列是鋼琴的），上方提示可以切換
  await expect(page.locator('.app')).toHaveAttribute('data-mode', 'notes');
  await expect(nav(page).getByRole('link').nth(1)).toHaveText('找曲子');
  await expect(gate(page).getByRole('button', { name: '切換到吉他' })).toBeVisible();

  // 上一頁：回到鋼琴結果，不再搜尋
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: `「${Q}」的搜尋結果` })).toBeVisible();
  await expect(pianoCards(page)).toHaveCount(1);
  await page.goForward();
  await expect(sheetCards(page)).toHaveCount(2);
  expect(calls.search).toHaveLength(2);

  // 選擇切換：網站換成吉他模式，留在這一頁，不再搜尋
  await gate(page).getByRole('button', { name: '切換到吉他' }).click();
  await expect(page.locator('.app')).toHaveAttribute('data-mode', 'chords');
  await expect(sheetCards(page)).toHaveCount(2);
  expect(calls.search).toHaveLength(2);
});

test('找譜（吉他模式）→ 換樂器再找「烏克麗麗」→ 切換到烏克麗麗模式；選單換樂器不自動搜尋', async ({ page }) => {
  const calls = await mockApi(page);
  await startAs(page, 'guitar');
  await page.goto(`/chords/find?q=${QS}`);
  await expect(sheetCards(page)).toHaveCount(2);
  expect(calls.search).toHaveLength(1);
  expect(calls.search[0].searchParams.get('instrument')).toBe('guitar');
  // 找譜頁沒有 MIDI 字樣
  await expect(page.locator('main')).not.toContainText('MIDI');

  await switchRow(page).getByRole('button', { name: '烏克麗麗' }).click();
  await expect(page).toHaveURL(new RegExp(`/chords/find\\?q=${QS}&in=ukulele$`));
  await expect(page.getByRole('heading', { name: `「${Q}」的烏克麗麗譜` })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: '找烏克麗麗譜' })).toBeVisible();
  await expect(sheetCards(page).first()).toContainText('ukulele');
  expect(calls.search).toHaveLength(2);
  expect(calls.search[1].searchParams.get('instrument')).toBe('ukulele');
  await expect(page.locator('.app')).toHaveAttribute('data-instrument', 'guitar');

  // 上一頁 / 下一頁：用這次瀏覽已經搜過的結果，不再問伺服器
  await page.goBack();
  await expect(page.getByRole('heading', { name: `「${Q}」的吉他譜` })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('heading', { name: `「${Q}」的烏克麗麗譜` })).toBeVisible();
  expect(calls.search).toHaveLength(2);

  await switchRow(page).getByRole('button', { name: '切換到烏克麗麗模式' }).click();
  await expect(page.locator('.app')).toHaveAttribute('data-instrument', 'ukulele');
  await expect(page).toHaveURL(new RegExp(`/chords/find\\?q=${QS}$`));
  await expect(switchRow(page).getByRole('button', { name: /模式$/ })).toHaveCount(0);
  expect(calls.search).toHaveLength(2);

  // 從選單換回吉他：不自動重新搜尋（原本的行為）
  await page.getByRole('menuitemradio', { name: '吉他' }).click();
  await expect(page.getByText('這些結果是用烏克麗麗搜尋的。')).toBeVisible();
  expect(calls.search).toHaveLength(2);
});

test('找譜 → 換樂器再找「鋼琴」：到首頁的鋼琴結果，可以切換到鋼琴模式，結果留著', async ({ page }) => {
  const calls = await mockApi(page);
  await startAs(page, 'ukulele');
  await page.goto(`/chords/find?q=${QS}`);
  await expect(sheetCards(page)).toHaveCount(2);

  await switchRow(page).getByRole('button', { name: '鋼琴' }).click();
  await expect(page).toHaveURL(new RegExp(`/\\?q=${QS}$`));
  await expect(page.getByRole('heading', { level: 1, name: `「${Q}」的搜尋結果` })).toBeVisible();
  await expect(pianoCards(page)).toHaveCount(1);
  expect(calls.search).toHaveLength(2);
  expect(calls.search[1].searchParams.get('instrument')).toBeNull();
  await expect(page.locator('.app')).toHaveAttribute('data-instrument', 'ukulele');

  const offer = switchRow(page);
  await expect(offer).toContainText('這些是鋼琴的結果，網站還是烏克麗麗模式。');
  await offer.getByRole('button', { name: '切換到鋼琴模式' }).click();
  await expect(page.locator('.app')).toHaveAttribute('data-mode', 'notes');
  await expect(pianoCards(page)).toHaveCount(1);
  await expect(nav(page).getByRole('link', { name: '找曲子' })).toHaveClass(/active/);
  expect(calls.search).toHaveLength(2);
});

test('鋼琴：MIDI 連結先做安全檢查，前往後顯示「下載後到練習開啟」→ /midi', async ({ page }) => {
  await mockApi(page);
  await startAs(page, 'piano');
  await page.goto(`/?q=${QS}`);
  await pianoCards(page).first().click();
  const sheet = page.getByRole('dialog', { name: '影片詳細資訊' });
  await expect(sheet.getByTestId('after-download')).toHaveCount(0);
  await sheet.getByRole('button', { name: /MIDI 下載/ }).click();
  const linkGate = page.getByRole('dialog', { name: '即將離開本站' });
  await expect(linkGate.getByText('基本檢查未發現異常')).toBeVisible();
  const popup = page.waitForEvent('popup');
  await linkGate.getByRole('link', { name: '前往' }).click();
  await (await popup).close();
  const hint = sheet.getByTestId('after-download');
  await expect(hint).toContainText('下載後到練習開啟');
  await expect(hint.getByRole('link', { name: '到練習開啟 →' })).toHaveAttribute('href', '/midi');
  await hint.getByRole('link', { name: '到練習開啟 →' }).click();
  await expect(page).toHaveURL(/\/midi$/);
});

for (const [card, link, href] of [
  ['chords', 'Chords', '/chords/edit'],
  ['tab', 'TAB', '/tab'],
] as const) {
  test(`找譜：${card} 連結前往後，提示到 ${href}`, async ({ page }) => {
    await mockApi(page);
    await startAs(page, 'guitar');
    await page.goto(`/chords/find?q=${QS}`);
    await page.locator(`[data-testid="fs-card"]`, { hasText: card === 'tab' ? '指彈 TAB' : '和弦譜' }).click();
    const sheet = page.getByRole('dialog', { name: '影片詳細資訊' });
    await sheet.getByTestId('fs-sheet-link').getByRole('button', { name: new RegExp(link) }).click();
    const linkGate = page.getByRole('dialog', { name: '即將離開本站' });
    const popup = page.waitForEvent('popup');
    await linkGate.getByRole('link', { name: '前往' }).click();
    await (await popup).close();
    const hint = sheet.getByTestId('after-download');
    await expect(hint).toContainText('下載後到練習開啟');
    await expect(hint.getByRole('link')).toHaveAttribute('href', href);
  });
}

test('沒有結果：鋼琴有「把音檔轉成 MIDI」，找譜可以換樂器再找', async ({ page }) => {
  const calls = await mockApi(page, { empty: true });
  await startAs(page, 'guitar');
  await page.goto(`/chords/find?q=${QS}`);
  const empty = page.getByTestId('search-empty');
  await expect(empty).toContainText('沒有找到相關影片');
  await expect(empty).not.toContainText('MIDI');
  await empty.getByRole('button', { name: '烏克麗麗' }).click();
  await expect(page.getByRole('heading', { name: `「${Q}」的烏克麗麗譜` })).toBeVisible();
  expect(calls.search.map((u) => u.searchParams.get('instrument'))).toEqual(['guitar', 'ukulele']);

  await page.getByTestId('search-empty').getByRole('button', { name: '鋼琴' }).click();
  await expect(page.getByTestId('search-empty')).toContainText('沒有找到相關影片');
  await expect(page.getByTestId('transcribe-fallback')).toHaveText('找不到 MIDI？把音檔轉成 MIDI（Beta，準確度有限）');
  expect(calls.search).toHaveLength(3);
});

test('練習頁連到搜尋：/midi「還沒有曲子？」、吉他練習頁「還沒有譜？」', async ({ page }) => {
  await mockApi(page);
  await startAs(page, 'piano');
  await page.goto('/midi');
  const cross = page.locator('.tx-head .cross');
  await expect(cross).toContainText('還沒有曲子？');
  await expect(cross.getByRole('link', { name: '找曲子' })).toHaveAttribute('href', '/');
  // 示範曲的歌名（去掉「（示範）」）
  await expect(cross.getByRole('link', { name: /^找「歡樂頌 Ode to Joy」的 MIDI$/ })).toHaveAttribute(
    'href',
    `/?q=${encodeURIComponent('歡樂頌 Ode to Joy').replace(/%20/g, '+')}`,
  );

  await page.evaluate(() => localStorage.setItem('yt2midi.instrument', 'guitar'));
  await page.goto('/chords');
  const hint = page.getByTestId('hub-find-hint');
  await expect(hint).toContainText('還沒有譜？');
  await hint.getByRole('link', { name: '用歌名找譜' }).click();
  await expect(page).toHaveURL(/\/chords\/find$/);
  await expect(page.getByRole('heading', { level: 1, name: '找吉他譜' })).toBeVisible();
});

test.describe('手機 360px', () => {
  const { defaultBrowserType: _browser, ...pixel7 } = devices['Pixel 7'];
  test.use({ ...pixel7, viewport: { width: 360, height: 780 } });

  for (const signedIn of [false, true]) {
    for (const inst of ['piano', 'guitar', 'ukulele']) {
      test(`${inst}${signedIn ? '（已登入）' : ''}：導覽列一行放得下，結果頁的換樂器再找不會撐寬`, async ({ page }) => {
        await mockApi(page, { signedIn });
        await startAs(page, inst);
        await page.goto(inst === 'piano' ? `/?q=${QS}` : `/chords/find?q=${QS}`);
        await expect(switchRow(page)).toBeVisible();
        if (signedIn) await expect(page.locator('.topbar').getByRole('button', { name: '帳號', exact: true })).toBeVisible();
        await expect(nav(page).getByRole('link').nth(1)).toBeVisible();
        // 手機的導覽列是兩行。第一行：標誌、帳號、樂器切換在同一行（結果頁的搜尋框自己一行，不算）
        const spread = await page.evaluate(() => {
          const tops = [...document.querySelectorAll('.topbar-inner > :not(.nav)')]
            .filter((e) => !e.classList.contains('topbar-search') && e.getBoundingClientRect().width > 0)
            .map((e) => e.getBoundingClientRect().top);
          return Math.max(...tops) - Math.min(...tops);
        });
        expect(spread).toBeLessThan(20);
        // 第二行是各頁的連結，全部排在同一行
        const linkTops = await nav(page).getByRole('link').evaluateAll((l) => l.filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.getBoundingClientRect().top));
        expect(new Set(linkTops).size).toBe(1);
        const navBox = await nav(page).boundingBox();
        expect(navBox!.height).toBeLessThanOrEqual(44);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        for (const b of await switchRow(page).getByRole('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(36);
      });
    }
  }
});
