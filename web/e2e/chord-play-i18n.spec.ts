/**
 * 和弦跟彈（/chords/play）與「換一首」選單的多國語言（docs/i18n.md）。一律無視窗。
 * 1. 假語言：每一種畫面都沒有寫死的字。準備卡、最近練習是別的區，另外檢查
 * 2. 英文：打得開、手機上不會橫向捲動、控制列與舞台的字放得下
 * 設定 CHORD_I18N_SHOTS=<資料夾> 會順便存英文的截圖。
 */
import { expect, test, type Page } from '@playwright/test';
import { fakeMic, setMic } from './chord-mic';
import { openSettings, player } from './chord-page';
import { openPseudo, unmarkedText } from './i18n-helpers';

// 一個測試走過很多畫面
test.describe.configure({ timeout: 60_000 });

const SHOTS = process.env.CHORD_I18N_SHOTS;

type Instrument = 'guitar' | 'ukulele';
/** 選過樂器、通過過準備卡；settings 是跟彈的設定 */
async function setup(page: Page, instrument: Instrument, { fresh = false, settings = {} as object } = {}) {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.addInitScript(
    ([inst, skip, play]) => {
      if (sessionStorage.getItem('e2e.seeded')) return;
      sessionStorage.setItem('e2e.seeded', '1');
      localStorage.setItem('yt2midi.instrument', inst);
      localStorage.setItem('yt2midi.chordPlay', play);
      if (skip) localStorage.setItem('yt2midi.stringPrepare', JSON.stringify({ [inst]: { passedAt: 1, tune: 'in' } }));
    },
    [instrument, fresh ? '' : '1', JSON.stringify(settings)] as const,
  );
}

const SHEET = '{title: My song}\n{key: G}\n{capo: 2}\n{beats: 2}\n[Verse]\n[G]la [D:1]la [Em]la [Hx9]la\n\n| C | D G |\n\n[Bm]la [F#m]la';
/** 使用者的和弦譜直接寫進 IndexedDB（在同一個網站的任何一頁） */
async function seedSheets(page: Page, sheets: { id: string; title: string; text: string; instrument?: Instrument }[]) {
  await page.evaluate(async (rows) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('arpeglow-chord-sheets', 1);
      r.onupgradeneeded = () => r.result.objectStoreNames.contains('sheets') || r.result.createObjectStore('sheets', { keyPath: 'id' });
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const tx = db.transaction('sheets', 'readwrite');
    rows.forEach((s, i) => tx.objectStore('sheets').put({ ...s, createdAt: i + 1, updatedAt: i + 1 }));
    await new Promise((resolve) => (tx.oncomplete = resolve));
    db.close();
  }, sheets);
}

/** 曲名、歌詞、段落、和弦名是內容，不翻譯；準備卡與最近練習由別的區檢查 */
const SKIP = [
  '.cp-title', '.cp-cap > b', '.cp-full-title', '.cp-sec', '.cp-lyric', '.cp-chord-name', '.cp-line[aria-label]', '.cp-from b', '.cp-shape figcaption', '.cp-line-beats label > span',
  '[data-testid="cp-current"]', '[data-testid="cp-lyric"]', '[data-testid="cp-next-lyric"]', '[data-testid="cp-next"]', '.cp-ln', '.sp-now strong', '.sp-song-text b',
  '.pc-card', '.pc-status', '.cp-history', '.cp-tempo small',
];
/** 按鍵名、毫秒數、「換一首」第二行最後的和弦（C G F） */
const ALLOW = [/^Esc$/, /^[+−]?\d+ ms$/, /^・+[A-G]\S*( [A-G]\S*)*( …)?$/];
const clean = async (page: Page, state: string) => expect(await unmarkedText(page, { skip: SKIP, allow: ALLOW }), state).toEqual([]);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** 控制列、對話框裡超出自己範圍的按鈕（字比按鈕長、或按鈕跑到畫面外） */
const clipped = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.cp-bar button, .cp-dialog button, .cp-dialog select, .cp-act, .song-picker button')]
      .filter((el) => el.checkVisibility() && !el.classList.contains('sp-song'))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return el.scrollWidth > el.clientWidth + 1 || r.left < -0.5 || r.right > innerWidth + 0.5;
      })
      .map((el) => el.textContent || el.getAttribute('aria-label')),
  );
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
const closeDialog = (page: Page) => page.locator('dialog[open] header button').click();

test.describe('沒有寫死的字（假語言）', () => {
  for (const instrument of ['guitar', 'ukulele'] as const) {
    test(`${instrument}：譜、設定、大字與整頁譜、彈完`, async ({ page }) => {
      await setup(page, instrument);
      await openPseudo(page);
      await page.goto('/chords/play?demo=twinkle');
      await expect(page.locator('.cp-sub')).toContainText('⟦', { timeout: 15_000 });
      await clean(page, '剛打開');
      await openSettings(page);
      await clean(page, '設定');
      await page.getByTestId('cp-settings').locator('.cp-act').nth(1).click();
      await clean(page, '重複一行');
      await closeDialog(page);
      await clean(page, '開始前就設好重複');
      await page.locator('.cp-from .cp-bar-btn').click();

      await page.getByTestId('cp-play').click();
      await expect(page.getByTestId('cp-countin')).toBeVisible();
      await clean(page, '預備拍');
      await expect(player(page)).toHaveAttribute('data-event', '0');
      await expect(page.getByTestId('cp-countin')).toHaveCount(0, { timeout: 8000 });
      await clean(page, '大字播放中');
      await page.getByTestId('cp-play').click();
      await clean(page, '暫停');
      await page.getByTestId('cp-view-full').click();
      await expect(page.getByTestId('cp-full')).toBeVisible();
      await clean(page, '整頁譜');
      // 最後一個和弦
      await page.getByTestId('cp-seek').fill('55');
      await expect(player(page)).toHaveAttribute('data-event', '26');
      await clean(page, '整頁譜的最後一個和弦');
      await page.getByTestId('cp-view-big').click();
      await clean(page, '大字的最後一個和弦');
      await page.getByTestId('cp-play').click();
      await expect(page.getByTestId('cp-slower')).toBeVisible({ timeout: 10_000 });
      await clean(page, '彈完');
    });
  }

  test('試聽', async ({ page }) => {
    await setup(page, 'guitar');
    await openPseudo(page);
    await page.goto('/chords/play?demo=twinkle&listen=1');
    await expect(page.getByTestId('cp-listen-note')).toBeVisible({ timeout: 15_000 });
    await clean(page, '試聽');
    await openSettings(page);
    await clean(page, '試聽的設定');
    await closeDialog(page);
    await page.getByTestId('cp-play').click();
    await expect(page.getByTestId('cp-stage')).toBeVisible();
    await clean(page, '試聽中');
  });

  test('我的和弦譜：看不懂的和弦、每段幾拍、換一首選單；沒有和弦的譜', async ({ page }) => {
    await setup(page, 'guitar');
    await openPseudo(page);
    await page.goto('/chords/play');
    await expect(page.getByTestId('cp-message')).toBeVisible({ timeout: 15_000 });
    await clean(page, '沒選曲子');
    await seedSheets(page, [
      { id: 'a', title: 'My song', text: SHEET },
      { id: 'empty', title: '', text: 'la la la', instrument: 'ukulele' },
      ...Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, title: `Song ${i}`, text: '[C]la' })),
    ]);
    await page.goto('/chords/play?id=a');
    await expect(page.getByTestId('cp-invalid')).toBeVisible();
    await clean(page, '我的和弦譜');
    await openSettings(page);
    await expect(page.getByTestId('cp-line-beats')).toBeVisible();
    await clean(page, '我的和弦譜的設定');
    await closeDialog(page);
    await page.locator('.cp-line.cp-bars').click();
    await openSettings(page);
    await expect(page.getByTestId('cp-block-beats')).toBeDisabled();
    await clean(page, '小節線的段落');
    await closeDialog(page);

    await page.getByTestId('change-song').click();
    await expect(page.getByTestId('song-picker').locator('.sp-song')).toHaveCount(12);
    await clean(page, '換一首');
    expect(await page.getByTestId('song-picker').getAttribute('data-drop')).toMatch(/^⟦.+⟧$/);
    await page.getByTestId('song-picker').getByRole('searchbox').fill('zzz');
    await expect(page.getByTestId('song-picker').locator('.sp-song')).toHaveCount(0);
    await clean(page, '找不到曲名');

    await page.goto('/chords/play?id=empty');
    await expect(page.getByTestId('cp-empty')).toBeVisible();
    await clean(page, '沒有和弦的譜');
  });

  test('打不開的譜', async ({ page }) => {
    await setup(page, 'guitar');
    await openPseudo(page);
    for (const query of ['demo=nope', 'id=nope']) {
      await page.goto(`/chords/play?${query}`);
      await expect(page.getByTestId('cp-message')).toBeVisible({ timeout: 15_000 });
      await clean(page, query);
    }
    await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
    await page.goto('/chords/play?id=nope');
    await expect(page.getByTestId('cp-message')).toBeVisible({ timeout: 15_000 });
    await clean(page, '不能讀存下的譜');
  });

  test('聽我彈的設定、校準中、麥克風面板', async ({ page }) => {
    await setup(page, 'guitar', { fresh: true });
    await fakeMic(page, 0.15);
    await openPseudo(page);
    await page.goto('/chords/play?demo=twinkle');
    const panel = page.getByTestId('cp-listen-panel');
    const panelClean = async (state: string) => expect(await unmarkedText(page, { root: '[data-testid="cp-listen-panel"]' }), state).toEqual([]);
    await expect(panel).toBeVisible();
    await panelClean('還沒校準');
    await page.getByTestId('prepare-mic').click();
    await expect(player(page)).toHaveAttribute('data-mic', 'on');
    await page.getByTestId('cp-headphones').click();
    await panelClean('戴著耳機');
    await page.getByTestId('cp-calibrate').click();
    await expect(page.locator('.cp-calib-run')).toBeVisible();
    await panelClean('校準中');
    await page.locator('.cp-calib-run button').click();
    await page.getByTestId('prepare-close').click();
    await expect(page.getByTestId('cp-calib-reminder')).toBeVisible();
    expect(await unmarkedText(page, { root: '[data-testid="cp-calib-reminder"]' })).toEqual([]);
    await page.getByTestId('cp-play').click();
    await page.getByTestId('cp-mic').click();
    await expect(page.getByTestId('cp-mic-dialog')).toBeVisible();
    await clean(page, '麥克風面板');
  });

  for (const error of ['NotAllowedError', 'SecurityError', 'NotFoundError', 'AbortError']) {
    test(`開不了麥克風：${error}`, async ({ page }) => {
      await setup(page, 'guitar', { fresh: true });
      await openPseudo(page);
      await page.addInitScript((name) => {
        navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('x', name));
      }, error);
      await page.goto('/chords/play?demo=twinkle');
      await page.getByTestId('prepare-mic').click();
      await expect(page.getByTestId('prepare-mic-error').locator('p').first()).toHaveText(/^⟦.+⟧$/);
    });
  }
});

/** 彈前奏的 C → G → C，G 晚 0.16 秒，然後離開：結果頁。校準直接寫好，不用等 */
async function playOneRun(page: Page, instrument: Instrument, whilePlaying: () => Promise<void> = async () => {}) {
  await fakeMic(page, 0.15);
  await page.addInitScript(() => localStorage.setItem('yt2midi.chordLatency', JSON.stringify({ ms: 180, spreadMs: 3, used: 8, at: 1 })));
  await setup(page, instrument, { settings: { countIn: false } });
  await page.goto('/chords/play?demo=twinkle');
  await page.getByTestId('prepare-listen').click();
  await expect(player(page)).toHaveAttribute('data-mic', 'on');
  await setMic(page, { clicks: 0, plan: { 4: 0.2 } });
  await page.getByTestId('cp-play').click();
  await expect(page.getByTestId('cp-timing')).toHaveAttribute('data-verdict', 'late', { timeout: 10_000 });
  await whilePlaying();
  await page.getByTestId('cp-play').click();
  await page.getByTestId('cp-leave').click();
  await expect(page.getByTestId('cp-after')).toBeVisible();
  await expect(page.getByTestId('cp-advice')).toBeVisible();
}

test('假語言：判定與結果', async ({ page }) => {
  await openPseudo(page);
  await playOneRun(page, 'guitar', () => clean(page, '晚了'));
  await expect(page.getByTestId('cp-weak').first()).toBeVisible();
  await clean(page, '結果');
});

test.describe('英文', () => {
  // 選單、舞台滑進來的動畫會讓量到的位置不準
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  /** 整個分頁都用英文（跟自己在網址加 ?lang=en 一樣） */
  test.beforeEach(({ page }) => page.addInitScript(() => sessionStorage.setItem('yt2midi.locale', 'en')));

  test('標題、按鈕、設定都是英文', async ({ page }) => {
    await setup(page, 'guitar');
    await page.goto('/chords/play?demo=twinkle&lang=en');
    await expect(page).toHaveTitle('小星星 — Chord play-along — Arpeglow');
    await expect(page.locator('.cp-sub')).toHaveText('Demo song・Key of C・4/4 time・Guitar');
    await expect(page.getByTestId('cp-play')).toHaveText('Start');
    await openSettings(page);
    await expect(page.getByRole('combobox', { name: 'Strumming pattern' })).toContainText('Folk');
    await expect(page.getByTestId('cp-capo')).toContainText('Fret 3, A shapes (easiest)');
  });

  for (const instrument of ['guitar', 'ukulele'] as const) {
    for (const [width, height] of [[360, 740], [768, 1024], [844, 390], [1024, 768], [1280, 800]] as const) {
      test(`${instrument} ${width}×${height}：不會橫向捲動，按鈕的字放得下`, async ({ page }) => {
        const name = `${instrument}-${width}`;
        const fits = async (state: string) => {
          expect(await overflow(page), state).toBeLessThanOrEqual(0);
          expect(await clipped(page), state).toEqual([]);
          // 手機的控制列是兩排，字太長會變成三排
          if (width === 360) expect((await page.getByTestId('cp-bar').boundingBox())!.height, state).toBeLessThanOrEqual(140);
          await shot(page, `${name}-${state}`);
        };
        await setup(page, instrument);
        await page.setViewportSize({ width, height });
        await page.goto('/chords/play?demo=twinkle&lang=en');
        await expect(page.getByTestId('cp-play')).toHaveText('Start');
        await fits('song');
        await openSettings(page);
        await fits('settings');
        await closeDialog(page);
        await page.getByTestId('change-song').click();
        await expect(page.getByTestId('song-picker')).toBeVisible();
        await fits('picker');
        await closeDialog(page);
        await page.locator('button[data-line]').nth(1).click();
        await expect(page.getByTestId('cp-play')).toHaveText('Resume');
        await fits('resume');
        await page.getByTestId('cp-play').click();
        await expect(page.getByTestId('cp-countin')).toBeVisible();
        await shot(page, `${name}-countin`);
        await page.getByTestId('cp-play').click();
        await expect(page.getByTestId('cp-stage-change')).toBeVisible();
        await fits('big');
        await page.getByTestId('cp-view-full').click();
        await fits('full');
        await page.getByTestId('cp-view-big').click();
        await page.getByTestId('cp-seek').fill('55');
        await fits('last');
        await page.getByTestId('cp-play').click();
        await expect(page.getByTestId('cp-slower')).toBeVisible({ timeout: 10_000 });
        await fits('finished');
      });
    }
  }

  for (const width of [360, 1280]) {
    test(`判定與結果 ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await playOneRun(page, 'guitar', async () => {
        // 字比中文長：縮小到不會蓋住左邊的拍子太多、也不超出畫面
        const badge = (await page.getByTestId('cp-timing').boundingBox())!;
        await shot(page, `verdict-${width}`);
        expect((await page.getByTestId('cp-bar').boundingBox())!.height).toBeLessThanOrEqual(140);
        const plate = (await page.locator('.cp-plate').boundingBox())!;
        expect(badge.width).toBeLessThanOrEqual(plate.width * (width === 360 ? 1 : 1.4) + 1);
        expect(badge.x + badge.width).toBeLessThanOrEqual(width);
        // 整頁譜的判定在現在的和弦下面，不能超出那一格
        await page.getByTestId('cp-view-full').click();
        // 之後照拍子彈：等最長的「On time」
        await expect(page.getByTestId('cp-timing')).toHaveAttribute('data-verdict', 'onTime', { timeout: 10_000 });
        const cell = (await page.locator('.cp-full-now').boundingBox())!;
        const small = (await page.getByTestId('cp-timing').boundingBox())!;
        await shot(page, `verdict-full-${width}`);
        expect(small.x).toBeGreaterThanOrEqual(cell.x - 1);
        expect(small.x + small.width).toBeLessThanOrEqual(cell.x + cell.width + 1);
      });
      await expect(page.getByTestId('cp-advice')).toContainText(/C to G: 1 of 1 changes off the beat \(1 late\)\. Practise this change on its own\./);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      expect(await clipped(page)).toEqual([]);
      await shot(page, `result-${width}`);
    });
  }
});
