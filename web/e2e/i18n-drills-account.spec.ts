/**
 * 小練習、帳號頁與登入的多國語言（docs/i18n.md）：每一種狀態都沒有寫死的字（假語言），英文在手機上放得下。
 * 一律無視窗。/api 用 page.route 擋掉，不需要後端與資料庫（真的登入流程在 e2e-account）。
 */
import type { Page } from '@playwright/test';
import { openPseudo, unmarkedText, type UnmarkedOptions } from './i18n-helpers';
import { expect, sendMock, test } from './piano-helpers';

const ACCOUNT_ID = '0b9f6a52-1111-4222-8333-444455556666';
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** pseudo：每個狀態都沒有寫死的字；en：每個狀態都沒有中文、也不會橫向捲動 */
const MODES = ['pseudo', 'en'] as const;
type Mode = (typeof MODES)[number];

async function open(page: Page, mode: Mode, url: string) {
  if (mode === 'pseudo') await openPseudo(page);
  else {
    await page.setViewportSize({ width: 360, height: 780 });
    url = url.replace(/(#.*)?$/, (hash) => `${url.includes('?') ? '&' : '?'}lang=en${hash}`);
  }
  await page.goto(url);
}

function checker(page: Page, mode: Mode, options: UnmarkedOptions) {
  return async (state: string) => {
    if (mode === 'pseudo') return expect(await unmarkedText(page, options), state).toEqual([]);
    const han = await page.evaluate(
      ({ root, skip }) => {
        const out: string[] = [];
        const top = document.querySelector(root)!;
        for (const el of [top, ...top.querySelectorAll('*')]) {
          if (el.closest(skip)) continue;
          const texts = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.nodeValue ?? '');
          for (const a of ['aria-label', 'title', 'placeholder']) texts.push(el.getAttribute(a) ?? '');
          out.push(...texts.filter((s) => /\p{Script=Han}|[，。：（）「」]/u.test(s)));
        }
        return out;
      },
      // 語言選單的每種語言用自己的說法，英文頁面上也有「繁體中文」（unmarkedText 也跳過）
      { root: options.root ?? 'body', skip: ['script', 'style', '.locale-select select', ...(options.skip ?? [])].join(',') },
    );
    expect(han, state).toEqual([]);
    expect(await overflow(page), state).toBeLessThanOrEqual(0);
  };
}

test.beforeEach(async ({ page, consoleGuard }) => {
  consoleGuard.allow(/Failed to load resource/);
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
});

const startAs = (page: Page, instrument: string) => page.addInitScript((id) => localStorage.setItem('yt2midi.instrument', id), instrument);

/** 鍵盤的標籤、琴的名稱不是這一頁的文字 */
const DRILL = { root: 'main', skip: ['.drill-kbd', '.drill-input-on'] };

for (const mode of MODES) {
  test.describe(`小練習（${mode}）`, () => {
    for (const instrument of ['piano', 'guitar', 'ukulele']) {
      test(`清單與最佳成績：${instrument}`, async ({ page }) => {
        await startAs(page, instrument);
        await page.addInitScript((inst) => {
          const best = Object.fromEntries(
            ['notes/treble/device', 'notes/treble/screen', 'tap/quarters', 'tap/quarters/slow', 'tap/quarters/fast', 'frets/accidentals']
              .map((k) => `${inst}/${k}`)
              .map((key) => [key, { key, score: 80, at: 1, ...(key.includes('/tap/') ? {} : { avgMs: 1234 }) }]),
          );
          localStorage.setItem('yt2midi.drills', JSON.stringify({ best, recent: [], misses: {} }));
        }, instrument);
        await open(page, mode, '/drills');
        await expect(page.getByTestId('drills-home')).toBeVisible();
        await checker(page, mode, DRILL)('清單');
        if (mode === 'en') await expect(page.getByText('Fast best 80')).toBeVisible();
      });
    }

    test('認音：開始前、接琴、提問、答錯、答對、結果', async ({ page }) => {
      await startAs(page, 'piano');
      await open(page, mode, '/drills?d=notes&l=accidentals&midimock&drillquick');
      const clean = checker(page, mode, DRILL);
      const say = page.getByTestId('drill-say');
      await expect(page.getByTestId('drill-start')).toBeVisible();
      await clean('開始前');
      await page.locator('.drill-input button').click();
      await expect(page.locator('.drill-input-on')).toBeVisible();
      await clean('接上琴');
      await page.getByTestId('drill-start').click();
      const asked = async () => Number(await page.getByTestId('note-question').getAttribute('data-pitch'));
      const play = async (pitch: number) => {
        await sendMock(page, [0x90, pitch, 90]);
        await sendMock(page, [0x80, pitch, 0]);
      };
      await expect(say).toHaveAttribute('data-kind', 'ask');
      await clean('提問');
      const first = await asked();
      await play(first + 1);
      await expect(say).toHaveAttribute('data-kind', 'wrong');
      await clean('答錯');
      await play(first);
      await expect(say).toHaveAttribute('data-kind', 'fixed');
      await clean('改對');
      for (let n = 2; n <= 5; n++) {
        await expect(say).toHaveAttribute('data-kind', 'ask');
        await play(await asked());
        await expect(say).toHaveAttribute('data-kind', 'right');
      }
      await expect(page.getByTestId('drill-result')).toBeVisible();
      await clean('結果，有看錯的音');
    });

    test('沒有 Web MIDI', async ({ page }) => {
      await startAs(page, 'piano');
      await page.addInitScript(() => Object.defineProperty(navigator, 'requestMIDIAccess', { value: undefined, configurable: true }));
      await open(page, mode, '/drills?d=tap&l=quarters');
      await expect(page.getByTestId('drill-start')).toBeVisible();
      await expect(page.locator('.drill-input button')).toHaveCount(0);
      await checker(page, mode, DRILL)('不支援');
    });

    for (const [instrument, level] of [
      ['piano', 'rests'],
      ['ukulele', 'chuck'],
    ] as const) {
      test(`打拍子（${instrument}）：開始前、試聽、預備、拍、每題與最後的結果`, async ({ page }) => {
        await startAs(page, instrument);
        await open(page, mode, `/drills?d=tap&l=${level}&drillquick`);
        const clean = checker(page, mode, DRILL);
        const say = page.getByTestId('drill-say');
        await expect(page.getByTestId('tap-pattern')).toBeVisible();
        await clean('開始前');
        await page.locator('.drill-actions .btn').nth(1).click();
        await expect(say).toHaveAttribute('data-kind', 'demo');
        await clean('先聽一次');
        await page.getByTestId('drill-start').click();
        await expect(page.getByTestId('tap-pad')).toBeVisible();
        await clean('預備拍');
        // 第一下準、第二下早、第三下晚，其他漏掉，最後多拍一下
        await page.evaluate(() => {
          const at = (window as unknown as { __tapDrill: { hitsPerf(): number[] } }).__tapDrill.hitsPerf();
          const tap = (t: number) => setTimeout(() => dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' })), t - performance.now());
          tap(at[0]);
          tap(at[1] - 100);
          tap(at[2] + 100);
        });
        await expect(page.getByTestId('tap-next')).toBeVisible({ timeout: 15_000 });
        await expect(page.locator('.tap-marks [data-v="missed"]').first()).toBeVisible();
        await clean('這一題的結果');
        await page.getByTestId('tap-next').click();
        await expect(page.getByTestId('drill-result')).toBeVisible();
        await clean('最後的結果');
      });
    }

    for (const instrument of ['guitar', 'ukulele']) {
      test(`指板找音（${instrument}）：開始前、題目、點錯、點對`, async ({ page }) => {
        await startAs(page, instrument);
        await open(page, mode, '/drills?d=frets&l=accidentals');
        const clean = checker(page, mode, DRILL);
        await expect(page.getByTestId('drill-start')).toBeVisible();
        await clean('開始前');
        await page.getByTestId('drill-start').click();
        await clean('題目');
        const q = page.getByTestId('fret-question');
        const [string, fret] = [Number(await q.getAttribute('data-string')), Number(await q.getAttribute('data-fret'))];
        const strings = instrument === 'guitar' ? 6 : 4;
        const cell = (s: number, f: number) => page.locator('.fret-row').nth(strings - 1 - s).locator('.fret-cell').nth(f);
        await cell(string, fret === 0 ? 1 : 0).click();
        await expect(page.getByTestId('drill-say')).toHaveAttribute('data-kind', 'wrong');
        await clean('點錯');
        await cell(string, fret).click();
        await expect(page.getByTestId('drill-say')).toHaveAttribute('data-kind', 'fixed');
        await clean('點對');
      });
    }
  });

  test.describe(`帳號（${mode}）`, () => {
    /** 帳號代號、營運者寫的原因、使用者的曲名不翻譯；登入服務的名稱是專有名詞 */
    const PAGE: UnmarkedOptions = { skip: ['.acct-id'], allow: [/^(Google|Microsoft)$/] };

    async function mockAccount(page: Page, { signedIn = true, linked = ['google'] }: { signedIn?: boolean; linked?: string[] } = {}) {
      const createdAt = '2026-12-07T04:00:00Z';
      await page.route('**/api/config', (route) =>
        route.fulfill({ json: { siteName: 'Arpeglow', consentVersion: '1', account: { providers: ['google', 'microsoft'] } } }),
      );
      await page.route('**/api/account/me', (route) =>
        signedIn
          ? route.fulfill({
              json: {
                account: { id: ACCOUNT_ID, createdAt, identities: linked.map((provider) => ({ provider, createdAt })) },
                usage: { bytes: 1_500_000, quota: 50 * 1024 * 1024 },
                notices: { unread: 2 },
              },
            })
          : route.fulfill({ status: 401, json: { error: 'UNAUTHORIZED' } }),
      );
      const kinds = ['takedown', 'takedown_lifted', 'account_closed', 'something_new'];
      const refs = ['chordSheet', 'song', 'tabFile', 'other'].map((collection) => ({ collection, id: 'x', title: 'My Song' }));
      await page.route('**/api/account/notices', (route) =>
        route.fulfill({ json: { unread: 2, items: kinds.map((kind, id) => ({ id, kind, body: 'DMCA 1234', refs, createdAt, readAt: null })) } }),
      );
    }

    test('沒登入：選單、帳號頁、離線', async ({ page, context }) => {
      await mockAccount(page, { signedIn: false });
      await open(page, mode, '/account');
      const clean = checker(page, mode, PAGE);
      await expect(page.locator('.acct-page .btn')).toHaveCount(2);
      await clean('帳號頁');
      await page.locator('.acct-btn').click();
      await expect(page.locator('.acct-provider')).toHaveCount(2);
      await clean('登入選單');
      await page.locator('.acct-btn').click();
      await context.setOffline(true);
      await page.locator('.acct-btn').click();
      await expect(page.locator('.acct-pop-hint')).toBeVisible();
      await clean('離線的選單');
    });

    // Linux 的字型比較寬，英文的導覽列會多換一行；這裡直接把右邊那一組往下推，每個平台都一樣
    test('導覽列換行時，登入選單在按鈕下面', async ({ page }) => {
      await mockAccount(page, { signedIn: false });
      await open(page, mode, '/account');
      const btn = page.locator('.acct-btn');
      const gap = async () => {
        const b = (await btn.boundingBox())!;
        const p = (await page.locator('.acct-pop').boundingBox())!;
        return { top: b.y, gap: p.y - (b.y + b.height) };
      };
      await btn.click();
      const before = await gap();
      await page.addStyleTag({ content: '.topbar-end { margin-top: 100px; }' });
      const after = await gap();
      expect(after.top).toBeGreaterThan(before.top + 20);
      for (const g of [before.gap, after.gap]) {
        expect(g).toBeGreaterThanOrEqual(0);
        expect(g).toBeLessThan(24);
      }
      await btn.click();
      await expect(page.locator('.acct-pop')).toHaveCount(0);
    });

    test('這個網站沒有開放登入', async ({ page }) => {
      await page.route('**/api/config', (route) => route.fulfill({ json: { siteName: 'Arpeglow', consentVersion: '1' } }));
      await open(page, mode, '/account');
      await expect(page.locator('.acct-page h1')).toBeVisible();
      await checker(page, mode, PAGE)('沒有開放');
    });

    for (const hash of [
      'ok',
      'ok&link=microsoft',
      'error&code=FLOW_EXPIRED',
      'error&code=ACCOUNT_CLOSED',
      'error&code=NOT_KNOWN',
      'error&code=IDENTITY_IN_USE&link=google',
      'error&code=PROVIDER_ERROR&link=google',
      'error&code=NOT_KNOWN&link=google',
    ]) {
      test(`登入導回來的提示：${hash}`, async ({ page }) => {
        await mockAccount(page);
        await open(page, mode, `/account#signin=${hash}`);
        const toast = page.locator('.acct-toast');
        await expect(toast).toBeVisible();
        await checker(page, mode, { root: '.acct-toast' })(hash);
      });
    }

    test('已登入：選單、帳號頁、取消連結與它的錯誤', async ({ page }) => {
      await mockAccount(page, { linked: ['google', 'microsoft'] });
      let status = 500;
      await page.route('**/api/account/identities/*', (route) => (status === 0 ? route.abort() : route.fulfill({ status, json: { error: 'X' } })));
      await open(page, mode, '/account');
      const clean = checker(page, mode, PAGE);
      await expect(page.getByTestId('acct-notices').locator('> li')).toHaveCount(4);
      await clean('帳號頁');
      await page.locator('.acct-btn').click();
      await expect(page.locator('.acct-who')).toBeVisible();
      await clean('帳號選單');
      await page.locator('.acct-btn').click();
      for (status of [500, 401, 404, 0]) {
        await page.getByTestId('acct-identities').locator('button').first().click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await clean('取消連結');
        await page.locator('.acct-danger-solid').click();
        await expect(page.locator('.acct-toast-page')).toBeVisible();
        await clean(`取消連結失敗 ${status}`);
        await page.locator('.acct-toast-close').click();
      }
    });

    test('只有一種登入方式；登出失敗', async ({ page }) => {
      await mockAccount(page);
      await open(page, mode, '/account');
      const clean = checker(page, mode, PAGE);
      await expect(page.locator('#acct-last-identity')).toBeVisible();
      await clean('一種登入方式');
      // 「登出…」是帳號頁最後兩個按鈕的第一個（後面是刪除帳號）
      await page.locator('.acct-page > .acct-row button').first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await clean('登出');
      await page.locator('.acct-choice.danger').click();
      await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
      await clean('登出失敗');
    });

    test('刪除帳號：要打的字跟著語言，送給伺服器的固定是 DELETE', async ({ page }) => {
      await mockAccount(page);
      let status = 500;
      const bodies: unknown[] = [];
      await page.route('**/api/account/delete', (route) => {
        bodies.push(route.request().postDataJSON());
        return route.fulfill({ status, json: { error: 'X' } });
      });
      await open(page, mode, '/account');
      const clean = checker(page, mode, PAGE);
      await page.locator('.acct-page .btn.danger').click();
      const dialog = page.getByRole('dialog');
      const submit = dialog.locator('.acct-danger-solid');
      await clean('確認');
      await dialog.getByRole('textbox').fill('刪除');
      await expect(submit).toBeDisabled(); // 中文介面才是這個字
      await dialog.getByRole('textbox').fill(mode === 'en' ? 'DELETE' : '⟦刪除⟧');
      for (status of [500, 401, 404]) {
        await submit.click();
        await expect(dialog.getByRole('alert')).toBeVisible();
        await expect(submit).toBeEnabled();
        await clean(`刪除失敗 ${status}`);
      }
      expect(bodies).toEqual(Array(3).fill({ confirm: 'DELETE' }));
    });

    for (const added of [false, true]) {
      test(`要不要併進帳號的對話框（${added ? '更新後才同步的成績' : '第一次同步'}）`, async ({ page }) => {
        await mockAccount(page, { signedIn: false });
        await open(page, mode, '/account');
        await expect(page.locator('.acct-page h1')).toBeVisible();
        // 跟同步用同一個入口打開：對話框另外下載，文字也要一起到
        await page.evaluate(
          async ([module, onlyAdded]) => {
            const n = { chordSheet: 1, chordPractice: 2, song: 3, tabFile: 1, history: 5, rhythmScore: 2, waitScore: 1, sectionMastery: 4 };
            void (await import(module as string)).askAdoption(n, undefined, onlyAdded);
          },
          ['/src/sync/index.ts', added] as const,
        );
        await expect(page.getByTestId('adopt-counts').locator('li')).toHaveCount(8);
        await checker(page, mode, PAGE)('對話框');
      });
    }
  });
}
