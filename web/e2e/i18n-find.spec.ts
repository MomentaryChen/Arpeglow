/**
 * 多國語言：鋼琴首頁、找曲子（/find）、找譜（/chords/find）、最近看過與它的設定。一律無視窗，/api 全部擋掉。
 * 1. 假語言：每一種狀態都沒有寫死的字
 * 2. 英文：文字正確、授權標記的措辭、伺服器的代碼翻成英文、360px 不會橫向捲動
 */
import { expect, test, type Page } from '@playwright/test';
import { openPseudo, unmarkedText } from './i18n-helpers';
import { CONFIG, video } from './piano-helpers';

/** 不用翻譯的內容：歌名、頻道、連結的文字與網址、使用者的譜、範例歌名 */
const skip = [
  '.card .title', '.card .sub', '.tile-title', '.tile-sub', '.detail-main h2', '.detail-main .sub a[href*="/channel/"]', '.sheet-title', 'iframe',
  '.dl-btn[title] .lbl', '.dl-item .host', '.gate-dest', '.gate-url', '.gate > p.small:first-of-type', '.modal form > p:first-of-type', '.recent-title', '.note-inline',
  '.find-head .chip', '.fs-preview-scroll',
];
/** MIDI 小標記；連結按鈕的 title 是網址 */
const allow = [/^MIDI$/, /^https?:\/\//];
const clean = async (page: Page, state: string, root?: string) => expect(await unmarkedText(page, { root, skip, allow }), state).toEqual([]);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** 視窗裡的內容不會超出視窗 */
const inside = (page: Page, selector: string) => page.locator(selector).evaluate((el) => el.scrollWidth - el.clientWidth);

const link = (url: string, label: string, kind: string, extra = {}) => ({ url, host: new URL(url).host, label, kind, ...extra });
const SONGS = [
  video('songmidi001', 'Canon in D', {
    hasMidiLink: true,
    licenseHint: 'public-domain',
    youtubeCreativeCommons: true,
    trustedSource: true,
    links: [link('https://www.mutopiaproject.org/canon.mid', 'Canon', 'midi', { trusted: true }), link('https://example.org/', 'Site', 'other')],
  }),
  video('songfile002', 'Canon in D sheet', { hasDownloadLink: true, licenseHint: 'creative-commons', links: [link('https://example.net/a.pdf', 'PDF', 'download')] }),
  video('songhint003', 'Canon in D cover', { mentionsMidi: true, licenseHint: 'free-use', madeForKids: true, links: [link('https://example.org/', 'Site', 'other')] }),
  video('songnone004', 'Canon in D live', {}),
  video('songoff0005', 'Something else', { relevant: false }),
];
const sheet = (url: string, kind: string, tier: number | null, paid = false) => ({ url, host: new URL(url).host, label: 'Link', kind, tier, paid });
const SHEETS = [
  video('sheetdesc01', 'Song A', { sheetTier: 1, descriptionChords: true, sheets: [] }),
  video('sheetfree02', 'Song B', {
    sheetTier: 2,
    sheets: [
      sheet('https://chords.example.com/a', 'chords', 2),
      sheet('https://tabs.example.com/a', 'tab', 3),
      sheet('https://drive.example.com/a', 'cloud', 2),
      sheet('https://site.example.com/a', 'site', 4, true),
      sheet('https://bit.ly/a', 'unknown', null),
    ],
  }),
  video('sheettab003', 'Song C', { sheetTier: 3, sheets: [sheet('https://tabs.example.com/c', 'tab', 3)] }),
  video('sheetpaid04', 'Song D', { sheetTier: 4, sheets: [sheet('https://shop.example.com/d', 'site', 4, true)] }),
  video('sheetnone05', 'Song E', { sheetTier: null, sheets: [] }),
  video('sheetoff006', 'Something else', { relevant: false, sheetTier: 2, sheets: [] }),
];

/** 伺服器目前會給的每一種連結警告（server/src/linkSafety.ts）；message 故意寫成認得出來的字：畫面不該用到它 */
const FALLBACK = 'SERVER_MESSAGE';
const WARNINGS = [
  ['invalid'], ['scheme'], ['userinfo', { params: { host: 'evil.example' } }], ['ip-host'], ['private-address'], ['punycode'],
  ['executable', { params: { file: 'song.mid.exe' } }], ['port', { params: { port: '8080' } }],
  ...['blocked-address', 'dns', 'timeout', 'too-many-redirects', 'no-redirect', 'not-found', 'http-error', 'network', 'invalid-redirect'].map((e) => [`expand-${e}`] as const),
].map(([code, extra]) => ({ code, level: 'warn', message: FALLBACK, ...(extra as object) }));
const INFOS = ['http', 'trusted', 'known-host'].map((code) => ({ code, level: 'info', message: FALLBACK }));

interface Mock {
  instrument?: string;
  consented?: boolean;
  search?: object;
  searchStatus?: number;
  chords?: { status?: number; json: object };
  check?: object | null;
  dashboard?: object | null;
}

async function mock(page: Page, m: Mock = {}) {
  await page.route('**/api/**', (r) => r.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.route('**/api/config', (r) => r.fulfill({ json: CONFIG }));
  await page.route('**/api/track', (r) => r.fulfill({ status: 204, body: '' }));
  await page.route('**/api/reports', (r) => r.fulfill({ status: 201, json: { ok: true, reportId: 1 } }));
  if (m.search) {
    await page.route('**/api/search?**', (r) =>
      r.fulfill({ status: m.searchStatus ?? 200, json: { nextPageToken: null, cached: false, cacheSource: null, ...m.search } }),
    );
  }
  if (m.chords) await page.route('**/api/videos/*/chords?**', (r) => r.fulfill({ status: m.chords!.status ?? 200, json: m.chords!.json }));
  if (m.dashboard) await page.route('**/api/dashboard', (r) => r.fulfill({ json: m.dashboard! }));
  if (m.check !== null) {
    await page.route('**/api/link-check?**', (r) => {
      const url = new URL(r.request().url()).searchParams.get('u')!;
      const host = new URL(url).host;
      return r.fulfill({
        json: { url, host, finalUrl: url, finalHost: host, shortener: false, expanded: false, hops: [], verdict: 'ok', blocked: false, warnings: [], ...m.check },
      });
    });
  }
  await page.route(/youtube(-nocookie)?\.com|ytimg\.com/, (r) => r.fulfill({ status: 204, body: '' }));
  await page.addInitScript(
    ([instrument, consented]) => {
      localStorage.setItem('yt2midi.instrument', instrument as string);
      if (consented) localStorage.setItem('yt2midi.consent', '1');
    },
    [m.instrument ?? 'piano', m.consented ?? true] as const,
  );
}

const tile = (n: number) => video(`dashtile00${n}`, `Tile ${n}`, { hasMidiLink: n % 2 === 0, licenseHint: n % 2 ? 'public-domain' : null, lastSelectedAt: '2026-12-01T00:00:00Z', selects: n });
const DASHBOARD = {
  generatedAt: '2026-12-01T00:00:00Z',
  featured: [{ ...tile(1), note: 'Note' }],
  trending: [tile(2), tile(3)],
  recent: [tile(4)],
  searchedMidi: [tile(5), tile(6)],
};

/** 先記幾筆「最近看過」（跟頁面用同一個模組，只有開發伺服器做得到） */
async function seedHistory(page: Page) {
  await page.evaluate(async (path) => {
    const store = await (await import(path)).historyStore();
    for (const kind of ['chordSheet', 'demo', 'tab', 'song', 'video', 'demo', 'demo', 'demo']) await store.record(kind, `r${Math.random()}`, 'Title');
  }, '/src/history/historyStore.ts');
}

test.describe('沒有寫死的字（假語言）', () => {
  test.beforeEach(({ page }) => openPseudo(page));

  test('鋼琴首頁（還沒同意時有說明）', async ({ page }) => {
    await mock(page, { consented: false });
    await page.goto('/');
    await expect(page.locator('.home-notes')).toBeVisible();
    await expect(page.locator('.home-sheet svg')).toBeVisible();
    await clean(page, '首頁');
  });

  test('找曲子：剛打開、推薦影片、最近看過、同意視窗', async ({ page }) => {
    await mock(page, { dashboard: DASHBOARD });
    await page.goto('/find');
    await seedHistory(page);
    await expect(page.locator('.dash-section')).toHaveCount(4);
    await expect(page.locator('.recent-list')).toBeVisible();
    await clean(page, '剛打開');

    await page.evaluate(() => localStorage.removeItem('yt2midi.consent'));
    await page.addInitScript(() => localStorage.removeItem('yt2midi.consent'));
    await page.goto('/find?q=Canon');
    await expect(page.locator('.modal')).toBeVisible();
    // 即將搜尋的歌名是使用者打的，但它是句子的參數，照樣有記號
    await clean(page, '同意視窗');
  });

  test('找曲子：推薦影片是空的、載入失敗', async ({ page }) => {
    await mock(page, { dashboard: { ...DASHBOARD, featured: [], trending: [], recent: [], searchedMidi: [] } });
    await page.goto('/find');
    await expect(page.locator('.results .empty')).toContainText('YouTube');
    await clean(page, '空的');
    await page.route('**/api/dashboard', (r) => r.fulfill({ status: 500, json: {} }));
    await page.reload();
    await expect(page.locator('.results .empty')).toBeVisible();
    await clean(page, '失敗');
  });

  test('找曲子：結果、每種篩選、不相關的、沒有 MIDI、沒有結果', async ({ page }) => {
    await mock(page, { search: { items: SONGS, nextPageToken: 'more', cacheSource: 'catalog' } });
    await page.goto('/find?q=Canon');
    await expect(page.locator('.card').first()).toBeVisible();
    await clean(page, '有 MIDI 的');
    await page.getByRole('tab').first().click();
    await page.locator('.off-topic button').click();
    await expect(page.locator('.card')).toHaveCount(5);
    await clean(page, '全部與不相關的');

    for (const [state, items] of [
      ['沒有 MIDI', [SONGS[3]]],
      ['都不相關', [SONGS[4]]],
      ['沒有結果', []],
    ] as const) {
      await page.route('**/api/search?**', (r) => r.fulfill({ json: { items, nextPageToken: null, cacheSource: null } }));
      await page.reload();
      await expect(page.locator('.no-midi-note, .empty-state').first()).toBeVisible();
      await clean(page, state);
      if (state !== '沒有 MIDI') continue;
      await page.getByRole('tab').nth(1).click();
      await expect(page.locator('.empty-state')).toBeVisible();
      await clean(page, '篩選後沒有');
    }
  });

  test('影片詳細：連結、授權、離開本站確認（每種警告）、檢舉、下載後', async ({ page }) => {
    await mock(page, { search: { items: SONGS }, check: { expanded: true, shortener: true, verdict: 'warn', warnings: [...WARNINGS, ...INFOS] } });
    await page.goto('/find?q=Canon');
    await page.locator('.card').first().click();
    await expect(page.locator('.license-box .badge')).toHaveCount(3);
    await clean(page, '有連結');
    await page.locator('.dl-btn').first().click();
    await expect(page.locator('.gate-warnings li')).toHaveCount(WARNINGS.length);
    await expect(page.locator('.gate-infos li')).toHaveCount(INFOS.length);
    await expect(page.locator('.gate')).not.toContainText(FALLBACK);
    await clean(page, '離開本站確認');
    await page.locator('.gate-report').click();
    await clean(page, '檢舉連結');
    await page.locator('.modal button[type=submit]').click();
    await expect(page.locator('.modal form')).toHaveCount(0);
    await clean(page, '檢舉完成');
    await page.locator('.modal button').click();

    await page.route('**/api/link-check?**', (r) => r.fulfill({ status: 429, json: { error: 'RATE_LIMITED', detail: 'RATE_LIMITED_LINK_CHECK', message: FALLBACK } }));
    await page.locator('.dl-btn').first().click();
    await expect(page.locator('.gate-box.danger')).toBeVisible();
    await clean(page, '檢查失敗');
    await page.locator('.gate a.go').evaluate((a) => a.addEventListener('click', (e) => e.preventDefault()));
    await page.locator('.gate a.go').click();
    await expect(page.getByTestId('after-download')).toBeVisible();
    await clean(page, '下載後');
  });

  for (const [state, setup] of [
    ['錄分頁聲音', () => {}],
    ['用麥克風錄', () => void Object.defineProperty(MediaDevices.prototype, 'getDisplayMedia', { value: undefined })],
    ['不能錄音', () => void Object.defineProperty(navigator, 'mediaDevices', { value: undefined })],
  ] as const) {
    test(`影片詳細沒有連結：${state}`, async ({ page }) => {
      await page.addInitScript(setup);
      await mock(page, { search: { items: [SONGS[2], SONGS[3]] } });
      await page.goto('/find?q=Canon');
      for (const n of [0, 1]) {
        await page.locator('.card').nth(n).click();
        await expect(page.locator('.no-links')).toBeVisible();
        await clean(page, `第 ${n + 1} 部`);
        await page.keyboard.press('Escape');
        await expect(page.locator('.sheet')).toHaveCount(0);
      }
    });
  }

  test('找譜：剛打開、同意、結果、詳細、匯入', async ({ page }) => {
    await mock(page, {
      instrument: 'guitar',
      search: { items: SHEETS, nextPageToken: 'more', instrument: 'guitar' },
      chords: { json: { videoId: 'sheetdesc01', title: 'Song A', channel: 'Channel', text: '[C]la [G]la [Xyz9]la' } },
    });
    await page.goto('/chords/find');
    await expect(page.locator('.fs-legend')).toBeVisible();
    await clean(page, '剛打開');
    await page.goto('/chords/find?q=Song');
    await expect(page.getByTestId('fs-card').first()).toBeVisible();
    await page.getByRole('switch').click();
    await page.locator('.off-topic button').click();
    await expect(page.getByTestId('fs-card')).toHaveCount(6);
    await clean(page, '全部的結果');

    await page.getByTestId('fs-card').nth(1).click();
    await expect(page.getByTestId('fs-sheet-link')).toHaveCount(5);
    // 連結的種類也要翻譯，所以另外看「種類 · 網站」這一行
    expect((await page.locator('.dl-item .host').allTextContents()).map((s) => s.split(' · ')[0])).toEqual([
      '⟦和弦譜⟧', '⟦雲端檔案⟧', '⟦TAB⟧', '⟦網站⟧', '⟦連結⟧',
    ]);
    await clean(page, '譜的連結');
    await page.keyboard.press('Escape');
    await page.getByTestId('fs-card').nth(4).click();
    await expect(page.locator('.no-links')).toBeVisible();
    await clean(page, '沒有譜的連結');
    await page.keyboard.press('Escape');

    await page.getByTestId('fs-card').first().click();
    await page.locator('.fs-import-btn').click();
    await expect(page.getByTestId('fs-import-preview')).toBeVisible();
    await clean(page, '匯入前預覽');
  });

  test('找譜：同意、換樂器、沒有免費的、匯入失敗', async ({ page }) => {
    await mock(page, {
      instrument: 'guitar',
      search: { items: [SHEETS[4], SHEETS[3]], nextPageToken: 'more' },
      chords: { status: 404, json: { error: 'NO_CHORDS', message: FALLBACK } },
    });
    await page.goto('/chords/find?q=Song&in=ukulele');
    await expect(page.locator('.search-switch-mode')).toBeVisible();
    await clean(page, '網站是別的樂器');
    await page.getByRole('switch').click();
    await expect(page.locator('.empty-state')).toBeVisible();
    await clean(page, '沒有免費的');

    await page.route('**/api/search?**', (r) => r.fulfill({ json: { items: [SHEETS[0]], nextPageToken: null } }));
    await page.reload();
    await page.getByTestId('fs-card').click();
    await page.locator('.fs-import-btn').click();
    await expect(page.locator('.fs-import-error')).toBeVisible();
    await clean(page, '沒有和弦');

    await page.addInitScript(() => localStorage.removeItem('yt2midi.consent'));
    await page.goto('/chords/find?q=Other');
    await expect(page.locator('.fs-consent')).toBeVisible();
    await clean(page, '同意');
  });

  test('吉他首頁的最近看過、隱私權政策頁的設定', async ({ page }) => {
    await mock(page, { instrument: 'guitar' });
    await page.goto('/');
    await seedHistory(page);
    await page.locator('.recent-more').click();
    await expect(page.locator('.recent-list li')).toHaveCount(8);
    await clean(page, '最近看過', '.recent-viewed');

    page.on('dialog', (d) => {
      expect(d.message()).toMatch(/^⟦[^⟦⟧]*⟧$/);
      return d.accept();
    });
    await page.goto('/privacy#history');
    const settings = page.getByTestId('history-settings');
    await expect(settings.getByRole('button')).toBeEnabled();
    await clean(page, '設定', '.history-settings');
    await settings.getByRole('button').click();
    await expect(settings.getByRole('status')).toBeVisible();
    await clean(page, '清除後', '.history-settings');
  });

  test('伺服器的錯誤代碼都有說明', async ({ page }) => {
    await mock(page, { search: {} });
    const bodies = [
      { error: 'RATE_LIMITED', detail: 'RATE_LIMITED_SEARCH', retryAfterSec: 30 },
      { error: 'RATE_LIMITED_NEW_SEARCH', detail: 'RATE_LIMITED_NEW_SONG', retryAfterSec: 1800 },
      { error: 'DAILY_BUDGET_EXHAUSTED', retryAfterSec: 20000 },
      { error: 'MODERATION_UNAVAILABLE', retryAfterSec: 30 },
      { error: 'QUOTA_EXCEEDED', detail: 'YOUTUBE_QUOTA_EXCEEDED' },
      { error: 'YOUTUBE_FORBIDDEN', detail: 'YOUTUBE_ERROR', params: { reason: 'Forbidden' } },
      { error: 'YOUTUBE_API_KEY_MISSING' },
      { error: 'BAD_INSTRUMENT' },
    ];
    for (const body of bodies) {
      await page.route('**/api/search?**', (r) => r.fulfill({ status: 429, json: { message: FALLBACK, ...body } }));
      await page.goto('/find?q=Canon');
      await expect(page.locator('main .error')).toBeVisible();
      await expect(page.locator('main .error')).not.toContainText(FALLBACK);
      await clean(page, body.error, 'main');
    }
  });
});

test.describe('英文', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  // 各系統的字型寬度不同（CI 的 Linux 比 Windows 寬）：把字距加寬一點，版面要有餘裕
  test.beforeEach(({ page }) =>
    page.addInitScript(() =>
      addEventListener('DOMContentLoaded', () => {
        const style = document.createElement('style');
        style.textContent = 'main *, .sheet *, .modal * { letter-spacing: 0.04em !important; }';
        document.head.append(style);
      }),
    ),
  );

  test('鋼琴首頁：文字、各種寬度都不會橫向捲動', async ({ page }) => {
    await mock(page, { consented: false });
    await page.goto('/?lang=en');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sit down and play along');
    await expect(page.getByRole('link', { name: 'Start practising' })).toBeVisible();
    for (const width of [360, 768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await overflow(page), `${width}px`).toBeLessThanOrEqual(0);
    }
  });

  test('找曲子：結果、授權標記只說 creator states、連結警告、版面', async ({ page }) => {
    await mock(page, {
      search: { items: SONGS, nextPageToken: 'more' },
      dashboard: DASHBOARD,
      check: { verdict: 'danger', warnings: [{ code: 'executable', level: 'danger', message: '中文', params: { file: 'song.exe' } }, { code: 'new-code', level: 'warn', message: '伺服器的說明' }] },
    });
    await page.goto('/find?lang=en');
    await expect(page.getByRole('heading', { level: 1, name: 'Find songs' })).toBeVisible();
    await expect(page.locator('.dash-section').first()).toContainText('Featured');
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    await page.goto('/find?q=Canon');
    await expect(page).toHaveTitle('Results for “Canon” — Find songs — Arpeglow');
    await expect(page.locator('.results-meta')).toHaveText('4 matching videos, 1 with MIDI links (and 1 that may not be relevant) · Search results from YouTube');
    await page.getByRole('tab', { name: /^All/ }).click();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    const badges = page.locator('.badge.lic');
    await expect(badges).toHaveText(['Creator states: public domain +2', 'Creator states: CC licence', 'Creator states: free to use']);
    for (const b of await badges.all()) expect(`${await b.textContent()} ${await b.getAttribute('title')}`).not.toMatch(/\blegal\b|\blicensed\b/i);

    await page.locator('.card').first().click();
    await expect(page.locator('.license-box')).toContainText('Creator states: public domain');
    expect(await inside(page, '.sheet-body')).toBeLessThanOrEqual(0);
    await page.locator('.dl-btn').first().click();
    const gate = page.getByRole('dialog', { name: 'You are leaving this site' });
    await expect(gate.locator('.gate-warnings li').first()).toContainText('The link points to a program (song.exe)');
    // 新的伺服器、舊的網頁：不認得的代碼用伺服器的說明
    await expect(gate.locator('.gate-warnings li').nth(1)).toContainText('伺服器的說明');
    expect(await inside(page, '.gate')).toBeLessThanOrEqual(0);
    await gate.getByRole('button', { name: 'Report this link' }).click();
    expect(await inside(page, '.modal')).toBeLessThanOrEqual(0);
  });

  test('找譜：開始、結果、詳細、匯入的版面', async ({ page }) => {
    await mock(page, {
      instrument: 'ukulele',
      search: { items: SHEETS, nextPageToken: 'more' },
      chords: { json: { videoId: 'sheetdesc01', title: 'Song A', channel: 'Channel', text: '[C]la [G]la' } },
    });
    await page.goto('/chords/find?lang=en');
    await expect(page.getByRole('heading', { level: 1, name: 'Find ukulele sheets' })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.goto('/chords/find?q=Song');
    await expect(page.getByRole('heading', { name: 'Ukulele sheets for “Song”' })).toBeVisible();
    await page.getByRole('switch', { name: /Free sheets only/ }).click();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.getByTestId('fs-card').nth(1).click();
    expect(await inside(page, '.sheet-body')).toBeLessThanOrEqual(0);
    await page.goBack();
    await page.getByTestId('fs-card').first().click();
    // 按鈕不換行：不能超出卡片
    const [button, card] = await Promise.all(['.no-links .btn', '.no-links'].map((s) => page.locator(s).boundingBox()));
    expect(button!.x + button!.width).toBeLessThanOrEqual(card!.x + card!.width);
    await page.getByRole('button', { name: 'Import and practise' }).click();
    const preview = page.getByTestId('fs-import-preview');
    await expect(preview).toContainText('Source: Channel, YouTube');
    await expect(preview).toContainText('2 chords used.');
    expect(await inside(page, '[data-testid="fs-import-preview"]')).toBeLessThanOrEqual(0);
  });

  test('錯誤與等待時間接成一句', async ({ page }) => {
    await mock(page, { search: {} });
    await page.route('**/api/search?**', (r) =>
      r.fulfill({ status: 429, json: { error: 'RATE_LIMITED', detail: 'RATE_LIMITED_SEARCH', message: '搜尋太頻繁，請稍等一下再試', retryAfterSec: 600 } }),
    );
    await page.goto('/find?q=Canon&lang=en');
    await expect(page.locator('main .error')).toHaveText('Too many searches at once. Please wait a moment and try again (in about 10 minutes).');
  });
});
