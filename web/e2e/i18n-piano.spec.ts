/**
 * 鋼琴歌曲頁、練習設定、整頁練習，與 TAB 指彈頁共用的舞台（MidiPreview）的多國語言（docs/i18n.md）。
 * 1. 假語言：這些檔案畫的字全部進了目錄
 * 2. 英文：畫面是英文，手機寬度不會橫向捲動，設定的列放得下
 */
import type { Page } from '@playwright/test';
import { expect, midiFixture, mockPianoApi, sendMock, startAsPiano, test } from './piano-helpers';
import { openPseudo, unmarkedText } from './i18n-helpers';

const SHOTS = process.env.SHOTS;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

/** 同一個畫面裡由別的檔案畫的部分，各自的 spec 檢查 */
const OTHERS = [
  '.setup-pair', // PracticePanel：手、判定、伴奏、延遲
  '.calibration-status',
  '.practice-caption',
  '.practice-bar',
  '.practice-result',
  '.coach-toggle', // PracticeLoop
  '.coach-status',
  '.section-strip',
  '.player-picker', // PracticeScores
  '.midi-device', // MidiDevicePanel
  '.midi-live',
  '.piano-tools',
  '.input-light', // PianoInputSetup
  '.kbd', // PianoKeyboard
  '.kbd-legend',
  '.kbd-hint',
  '.staff', // StaffView
  '.fall', // Waterfall
  '.pf-dialog-head button', // PianoDialog 的關閉
  '.esc-hint',
];
/** 原速：PracticeLoop 的 rateText；正在練：SongPicker；A 0:04：循環的起點與終點 */
const ALLOW = [/^原速$/, /^正在練・$/, /^[AB] \d+:\d\d$/];

const player = (page: Page) => page.locator('.pf-song-player .pf-square');
const learn = (page: Page) => page.locator('.pf-mode').first();
const songTools = (page: Page) => page.locator('.pf-song-tools > .pf-btn');
const settings = (page: Page) => page.locator('dialog.pf-settings');

async function start(page: Page, input: 'midi' | 'mic' | 'screen' = 'screen') {
  await mockPianoApi(page);
  await startAsPiano(page, { input });
}
/** 從曲庫打開示範曲 */
async function openDemo(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByTestId('continue-song')).toContainText('Ode to Joy', { timeout: 20_000 });
  await page.getByTestId('continue-song').click();
  await expect(page.getByTestId('song-title')).toContainText('Ode to Joy');
}
const openFile = (page: Page, name: string, buffer: Buffer) => page.getByTestId('midi-file').setInputFiles({ name, mimeType: 'audio/midi', buffer });

test.describe('沒有寫死的字（假語言）', () => {
  const clean = async (page: Page, root: string, state = root, skip: string[] = []) =>
    expect(await unmarkedText(page, { root, skip: [...OTHERS, ...skip], allow: ALLOW }), state).toEqual([]);

  test.beforeEach(({ page }) => openPseudo(page));

  test('歌曲頁：示範曲、播放中、卷簾、全譜、循環', async ({ page }) => {
    await start(page);
    await openDemo(page, '/midi');
    await clean(page, '[data-testid="song-page"]');
    await player(page).click();
    await expect(player(page)).toHaveAttribute('data-playing', 'true');
    await clean(page, '[data-testid="song-page"]', '播放中');
    // 打開「換一首」會先暫停試聽，不靠按鈕上的字
    await page.getByTestId('change-song').click();
    await expect(page.locator('.song-picker')).toBeVisible();
    await expect(player(page)).not.toHaveAttribute('data-playing');
    for (const part of ['.sp-actions', '.sp-song-text']) await clean(page, `.song-picker ${part}`);
    await page.keyboard.press('Escape');

    await songTools(page).nth(1).click();
    await settings(page).locator('[role=tab]').nth(1).click();
    await settings(page).locator('.pf-seg').last().locator('button').nth(2).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('.roll-scroll canvas')).toBeVisible();
    await clean(page, '.roll-tools');

    await songTools(page).first().click();
    await expect(page.locator('.score-canvas svg')).toBeVisible({ timeout: 15_000 });
    await clean(page, '.score-overlay', '全譜', ['.score-canvas']);
  });

  for (const input of ['screen', 'mic', 'midi'] as const) {
    test(`練習設定四頁：${input}`, async ({ page }) => {
      await start(page, input);
      await openDemo(page, '/midi?midimock');
      await songTools(page).nth(1).click();
      await expect(settings(page)).toBeVisible();
      for (let i = 0; i < 4; i++) {
        await settings(page).locator('[role=tab]').nth(i).click();
        await clean(page, 'dialog.pf-settings', `第 ${i + 1} 頁`);
      }
      // 開關上的「開／關」寫在 CSS 裡，文字也來自目錄
      await settings(page).locator('[role=tab]').first().click();
      const content = await settings(page)
        .locator('input[type=checkbox]')
        .evaluateAll((all) => all.map((el) => getComputedStyle(el, '::before').content));
      expect(content.length).toBeGreaterThan(2);
      for (const c of content) expect(c).toMatch(/^"⟦[開關]⟧"$/);
    });
  }

  test('接琴與錄音：錄音的每一種狀態，錄完的歌曲頁', async ({ page }) => {
    await start(page, 'midi');
    await openDemo(page, '/midi?midimock');
    await songTools(page).nth(1).click();
    await settings(page).locator('[role=tab]').last().click();
    await settings(page).locator('.pf-row > .pf-btn').click();
    const devices = page.locator('dialog.pf-devices');
    await devices.locator('.midi-connect button').click();
    await expect(devices.locator('.midi-ports')).toBeVisible();
    await clean(page, 'dialog.pf-devices', '還沒錄音');
    // 沒彈就停：沒有錄到音
    await devices.locator('.rec-btn').click();
    await clean(page, 'dialog.pf-devices', '等第一個音');
    await devices.locator('.rec-btn').click();
    await expect(devices.locator('.midi-rec > .muted')).toHaveCount(2);
    await clean(page, 'dialog.pf-devices', '沒有錄到音');
    await devices.locator('.rec-btn').click();
    await sendMock(page, [0x90, 60, 80]);
    await sendMock(page, [0x80, 60, 0]);
    await expect(devices.locator('.rec-count')).toBeVisible();
    await clean(page, 'dialog.pf-devices', '錄音中');
    await devices.locator('.rec-btn').click();
    await expect(page.getByTestId('song-title')).toContainText('⟦Arpeglow-錄音-');
    await clean(page, '[data-testid="song-page"]', '自己的錄音');
  });

  test('整頁練習：練習中、暫停、循環', async ({ page }) => {
    await start(page);
    await openDemo(page, '/midi');
    await learn(page).click();
    await expect(page.locator('.practice-caption')).toBeVisible();
    await clean(page, '.pf-top');
    await page.locator('.pf-top .pf-square').click();
    await page.locator('.pf-pause-loop').click();
    await clean(page, '.pf-top', '暫停、循環一小節');
    await page.goBack();
    await expect(page.getByTestId('song-page')).toBeVisible();
    await clean(page, '[data-testid="song-page"]', '開始後會循環');
  });

  test('開不了的檔案、搬家提示', async ({ page, consoleGuard }) => {
    consoleGuard.allow(/./);
    await page.addInitScript(() => localStorage.setItem('yt2midi.practiceInstrument', 'guitar'));
    await start(page);
    await page.goto('/midi');
    await expect(page.locator('.practice-moved')).toBeVisible();
    await clean(page, '.practice-moved');
    await openFile(page, 'broken.mid', Buffer.from('not a midi file'));
    await expect(page.locator('.pf-message-error')).toBeVisible();
    await clean(page, '.pf-message-error');
  });

  for (const id of ['guitar', 'ukulele']) {
    test(`TAB 指彈頁的舞台：${id}`, async ({ page, consoleGuard }) => {
      consoleGuard.allow(/503/);
      await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
      await page.addInitScript((v) => {
        localStorage.setItem('yt2midi.instrument', v);
        localStorage.setItem('yt2midi.stringPrepare', JSON.stringify({ [v]: { passedAt: 1, tune: 'in' } }));
      }, id);
      await page.goto('/tab?demo=1');
      await expect(page.locator('.tab-lane canvas')).toBeVisible({ timeout: 20_000 });
      const parts = async (state: string, list: string[]) => {
        for (const root of list) await clean(page, root, `${state} ${root}`);
      };
      await page.getByTestId('tab-tools').click();
      await page.locator('.loop-marks button').first().click();
      await page.locator('.seekbar').fill('4');
      await page.locator('.loop-marks button').nth(1).click();
      await expect(page.getByTestId('tab-loop-note')).toBeVisible();
      await parts('設定打開', ['.string-settings', '.string-start-go', '[data-testid="tab-loop-note"]', '[data-testid="tab-tools"]', '[data-testid="tab-places"]', '.fretboard-fold', '.fingering-source', '.player-bar']);
      await page.getByTestId('tab-start').click();
      await expect(page.locator('[data-string-phase="play"]')).toBeVisible();
      await page.locator('.player-bar .play').click();
      await expect(page.locator('.string-pause')).toBeVisible();
      await parts('暫停', ['.string-pause-title', '.practice-actions', '.player-bar']);
    });
  }
});

test.describe('英文', () => {
  const overflow = (page: Page, root: string) =>
    page.evaluate((r) => {
      const el = document.querySelector(r)!;
      return Math.max(document.documentElement.scrollWidth - innerWidth, el.scrollWidth - el.clientWidth);
    }, root);

  for (const width of [360, 768, 1180]) {
    test(`${width}px：歌曲頁、設定四頁、整頁練習都放得下`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await start(page);
      await openDemo(page, '/midi?lang=en');
      await expect(page.getByTestId('song-title')).toHaveText('Ode to Joy (demo)');
      await expect(learn(page)).toContainText('Learn (wait mode)');
      expect(await overflow(page, '.pf-song')).toBeLessThanOrEqual(0);
      await shot(page, `song-${width}`);

      await page.getByRole('button', { name: 'Practice settings' }).click();
      for (const name of ['Sound', 'Display', 'Practice', 'Piano and mic']) {
        await settings(page).getByRole('tab', { name, exact: true }).click();
        expect(await overflow(page, 'dialog.pf-settings'), name).toBeLessThanOrEqual(0);
        expect(await overflow(page, '.pf-set-body'), name).toBeLessThanOrEqual(0);
        expect(await overflow(page, '.pf-rows'), name).toBeLessThanOrEqual(0);
        // 每一列的說明不能被右邊的按鈕擠成一條
        for (const w of await settings(page).locator('.pf-row-text:visible').evaluateAll((all) => all.map((el) => el.clientWidth))) expect(w, name).toBeGreaterThanOrEqual(80);
        await shot(page, `settings-${name.replaceAll(' ', '-')}-${width}`);
      }
      await page.keyboard.press('Escape');

      await learn(page).click();
      await expect(page.locator('.practice-caption')).toBeVisible();
      await expect(page.locator('.pf-where')).toContainText(/Bar 1 \/ \d+/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      const last = (await page.locator('.pf-where').boundingBox())!;
      expect(last.x + last.width).toBeLessThanOrEqual(width);
      expect((await page.locator('.pf-title').boundingBox())!.width).toBeGreaterThan(80);
      await shot(page, `practice-${width}`);
    });
  }

  test('360px：TAB 指彈頁的設定與控制列', async ({ page, consoleGuard }) => {
    consoleGuard.allow(/503/);
    await page.setViewportSize({ width: 360, height: 780 });
    await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
    await page.addInitScript(() => {
      localStorage.setItem('yt2midi.instrument', 'guitar');
      localStorage.setItem('yt2midi.stringPrepare', JSON.stringify({ guitar: { passedAt: 1, tune: 'in' } }));
    });
    await page.goto('/tab?demo=1&lang=en');
    await expect(page.getByTestId('tab-start')).toHaveText(/Start practising \((wait|rhythm)\)/);
    await page.getByTestId('tab-tools').click();
    await expect(page.getByRole('group', { name: 'More settings' })).toBeVisible();
    expect(await overflow(page, '.string-settings')).toBeLessThanOrEqual(0);
    await shot(page, 'tab-360');
  });

  test('換語言時已經顯示的錯誤也跟著變', async ({ page, consoleGuard }) => {
    consoleGuard.allow(/./);
    await start(page);
    await page.goto('/midi');
    await expect(page.getByTestId('continue-song')).toContainText('歡樂頌');
    await openFile(page, 'broken.mid', Buffer.from('not a midi file'));
    await expect(page.locator('.pf-message-error')).toHaveText('無法讀取這個檔案，請確認是標準 MIDI 檔（.mid / .midi）');
    await page.evaluate(async (module) => (await import(module)).chooseLocale('en'), '/src/i18n/index.ts');
    await expect(page.locator('.pf-message-error')).toHaveText('Could not read this file. Check that it is a standard MIDI file (.mid or .midi).');
    await openFile(page, 'two-hands.mid', midiFixture());
    await expect(page.locator('.pf-song-name p')).toContainText(/\d+ notes, \d+:\d\d, \d+ track/);
  });
});
