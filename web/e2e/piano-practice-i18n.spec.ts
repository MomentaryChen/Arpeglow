/**
 * 跟彈練習的多國語言（docs/i18n.md）：輸入選擇、狀態燈、練習中、暫停、循環、成績、接琴面板、吉他的練習列。一律無視窗。
 * 1. 假語言：這幾塊沒有寫死的字。只看這一組檔案畫的區塊（root），同一頁的其他區塊由各自的 spec 檢查
 * 2. 英文：主要的畫面是英文，手機上不會橫向捲動，按鈕的字放得下
 * 元件用 class 找，不用文字：同一個步驟三種語言都能跑。
 */
import ToneMidi from '@tonejs/midi';
import type { Page } from '@playwright/test';
import { openPseudo, unmarkedText } from './i18n-helpers';
import { expect, midiFixture, mockPianoApi, sendMock, startAsPiano, test, TWO_HANDS } from './piano-helpers';

const chooser = (page: Page) => page.locator('.input-chooser');
const stage = (page: Page) => page.getByTestId('practice-stage');
const caption = (page: Page) => page.locator('.practice-caption');
const result = (page: Page) => page.locator('.practice-result');
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** 開發用假裝置的名稱是資料 */
const DEVICE = /^(模擬鋼琴|模擬音源)（開發用）$/;
/** 電腦鍵盤的鍵帽字；別組的元件（跟彈的人、分數、看對照、踏板燈）放在這幾塊裡面 */
const OTHERS = ['kbd', '.player-picker', '.practice-record', '.take-compare', '.pedal-indicator', '.pf-esc'];

const clean = async (page: Page, state: string, ...roots: string[]) => {
  for (const root of roots) expect(await unmarkedText(page, { root, skip: OTHERS, allow: [DEVICE] }), `${state} ${root}`).toEqual([]);
};

/** 開測試曲的歌曲頁，練右手（4 組：C4 D4 E4 G4） */
async function openSong(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByTestId('continue-song')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('midi-file').setInputFiles({ name: TWO_HANDS.name, mimeType: 'audio/midi', buffer: midiFixture() });
  await expect(page.getByTestId('song-title')).toHaveText(TWO_HANDS.title);
  await page.locator('.pf-song-start input[name="practice-hand"]').nth(1).check();
}
const start = (page: Page, mode: 'wait' | 'rhythm') => page.locator('.pf-mode').nth(mode === 'wait' ? 0 : 1).click();
const pause = (page: Page) => page.locator('.pf-top .pf-square').first().click();

async function tap(page: Page, pitch: number) {
  await sendMock(page, [0x90, pitch, 100]);
  await sendMock(page, [0x80, pitch, 0]);
}
/** 等譜停在這一組再彈 */
async function playWhenAsked(page: Page, pitch: number, name: string) {
  await expect(caption(page).locator('b')).toContainText(name, { timeout: 10_000 });
  await tap(page, pitch);
}

test.describe('沒有寫死的字（假語言）', () => {
  test.beforeEach(async ({ page }) => {
    await mockPianoApi(page);
    await openPseudo(page);
  });

  test('用接上的琴：輸入選擇、練習中、暫停、循環、成績', async ({ page }) => {
    await startAsPiano(page, { input: null });
    await page.addInitScript(() => localStorage.setItem('yt2midi.loopCoach', '1'));
    await openSong(page, '/midi?midimock');
    await clean(page, '歌曲頁', '.pf-song-start .setup-pair');
    await start(page, 'wait');
    await clean(page, '還沒連線', '.input-chooser');
    await chooser(page).locator('.input-option').first().getByRole('button').click();
    await expect(chooser(page).locator('.input-sound')).toBeVisible();
    await clean(page, '已連線', '.input-chooser');
    await tap(page, 72);
    await expect(stage(page)).toBeVisible();
    await expect(caption(page).locator('b')).toContainText('C4', { timeout: 10_000 });
    await clean(page, '等你彈', '.practice-caption', '.input-light', '.coach-status', '.kbd', '.focus-staff');

    await pause(page);
    await clean(page, '暫停', '.pf-pause');
    await page.locator('.pf-pause-loop').click();
    await expect(page.locator('.staff-loop-handle')).toHaveCount(2);
    await clean(page, '循環', '.pf-pause', '.focus-staff', '.coach-status');
    await page.locator('.pf-pause-loop').click();
    await page.locator('.pf-main').click();

    // 放開就不標了
    await sendMock(page, [0x90, 61, 100]);
    await expect(caption(page).locator('.caption-wrong')).toBeVisible();
    await clean(page, '彈錯', '.practice-caption');
    await sendMock(page, [0x80, 61, 0]);
    for (const [pitch, name] of [[60, 'C4'], [62, 'D4'], [64, 'E4'], [67, 'G4']] as const) await playWhenAsked(page, pitch, name);
    await expect(result(page)).toBeVisible();
    await clean(page, '練完', '.practice-result');
  });

  test('考（節奏）用螢幕鍵盤試玩：判定、試玩的說明、成績', async ({ page }) => {
    await startAsPiano(page);
    await openSong(page, '/midi');
    await clean(page, '螢幕鍵盤', '.input-light');
    await start(page, 'rhythm');
    await expect(caption(page).locator('.rhythm-last')).toBeVisible();
    await clean(page, '還沒判', '.practice-caption');
    await expect(caption(page).locator('.verdict-missed')).toBeVisible({ timeout: 10_000 });
    await clean(page, '漏彈', '.practice-caption');
    await expect(result(page)).toBeVisible({ timeout: 15_000 });
    await clean(page, '練完', '.practice-result');
  });

  test('節奏的設定與接琴面板：判定、伴奏、延遲、裝置、麥克風', async ({ page }) => {
    await startAsPiano(page);
    await openSong(page, '/midi?midimock&micmock');
    await page.locator('.pf-song-tools > .pf-btn').last().click();
    const settings = page.locator('.pf-settings');
    await settings.getByRole('tab').nth(2).click();
    await clean(page, '練法', '.pf-settings .practice-setup');
    await settings.locator('.rhythm-latency button').click();
    await expect(settings.locator('.calibration-status')).not.toBeEmpty();
    await clean(page, '校準中', '.pf-settings .rhythm-latency');
    await settings.locator('.rhythm-latency button').click();

    await settings.getByRole('tab').nth(3).click();
    await settings.locator('.pf-row .pf-btn').last().click();
    const panel = page.locator('.midi-device');
    await expect(panel).toBeVisible();
    await clean(page, '還沒連線', '.midi-device');
    await panel.locator('.midi-connect button').click();
    await expect(panel.locator('.midi-live')).toBeVisible();
    await clean(page, '已連線', '.midi-device');
    await sendMock(page, [0x90, 60, 100]);
    await sendMock(page, [0xb0, 64, 127]);
    await expect(panel.locator('.midi-dot.on').first()).toBeVisible();
    await clean(page, '按著鍵、踩著踏板', '.midi-live');
    await page.evaluate(() => (window as unknown as { micMock: { tone(hz: number, ms?: number): void } }).micMock.tone(265, 3000));
    await expect(panel.locator('.mic-note')).toHaveText(/C4/);
    await clean(page, '聽到偏高的音', '.mic-pitch');
  });

  for (const [name, error] of [['NotAllowedError', 'denied'], ['SecurityError', 'insecure'], ['NotFoundError', 'notFound'], ['AbortError', 'other']]) {
    test(`麥克風開不了：${error}`, async ({ page }) => {
      await page.addInitScript((n) => {
        navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('x', n));
      }, name);
      await startAsPiano(page, { input: null });
      await openSong(page, '/midi');
      await start(page, 'wait');
      await chooser(page).locator('.input-option').nth(1).getByRole('button').click();
      await expect(chooser(page).locator('.error')).toBeVisible();
      await clean(page, error, '.input-chooser');
    });
  }

  test('不能接琴的瀏覽器', async ({ page }) => {
    await page.addInitScript(() => {
      delete (Navigator.prototype as unknown as { requestMIDIAccess?: unknown }).requestMIDIAccess;
    });
    await startAsPiano(page, { input: null });
    await openSong(page, '/midi');
    await start(page, 'wait');
    await expect(chooser(page).locator('.input-nomidi')).toBeVisible();
    await clean(page, '不支援', '.input-chooser');
  });

  test('吉他用麥克風練節奏：練法、模式、延遲、練習列、成績', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('yt2midi.instrument', 'guitar');
      navigator.mediaDevices.getUserMedia = async () => new AudioContext().createMediaStreamDestination().stream;
    });
    await page.goto('/tab?micmock');
    const midi = new ToneMidi.Midi();
    const track = midi.addTrack();
    track.addNote({ midi: 60, time: 0, duration: 0.8 });
    track.addNote({ midi: 64, time: 1, duration: 0.8 });
    await page.getByTestId('tab-file-input').setInputFiles({ name: 'melody.mid', mimeType: 'audio/midi', buffer: Buffer.from(midi.toArray()) });
    await page.locator('input[name="practice-mode"]').nth(1).check();
    await clean(page, '開始前', '.practice-setup');
    await page.getByTestId(/^(prepare-start|tab-start)$/).click();
    await expect(page.locator('.practice-bar .rhythm-feedback')).toBeVisible({ timeout: 10_000 });
    await clean(page, '練習中', '.practice-count', '.rhythm-feedback');
    await expect(result(page)).toBeVisible({ timeout: 15_000 });
    await clean(page, '練完', '.practice-result');
  });
});

test.describe('英文', () => {
  for (const [width, height] of [[360, 780], [844, 390], [1280, 800]]) {
    test(`${width}×${height}：從選輸入到練完，都是英文，不會橫向捲動，按鈕的字放得下`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await mockPianoApi(page);
      await startAsPiano(page, { input: null });
      await openSong(page, '/midi?midimock&lang=en');
      const fits = async (state: string, root: string) => {
        expect(await overflow(page), state).toBeLessThanOrEqual(0);
        const cut = await page.locator(root).evaluate((el) =>
          [el, ...el.querySelectorAll('button, .toggle-group, dt, dd')]
            .filter((x) => x.checkVisibility() && x.clientWidth > 0 && x.scrollWidth > x.clientWidth + 1)
            .map((x) => `${x.className}: ${x.textContent}`),
        );
        expect(cut, state).toEqual([]);
      };

      await start(page, 'wait');
      await expect(chooser(page).getByRole('heading', { name: 'What will you play with?' })).toBeVisible();
      await fits('輸入選擇', '.input-chooser');
      await chooser(page).getByRole('button', { name: 'Connect piano or keyboard' }).click();
      await expect(chooser(page)).toContainText('Press a key to confirm');
      await fits('已連線', '.input-chooser');
      await tap(page, 72);
      await expect(caption(page)).toHaveText('Play: C4', { timeout: 10_000 });
      expect(await overflow(page)).toBeLessThanOrEqual(0);

      await pause(page);
      const menu = page.getByRole('region', { name: 'Paused' });
      await expect(menu.getByRole('button', { name: 'Resume' })).toBeVisible();
      await fits('暫停', '.pf-pause');
      await menu.getByRole('button', { name: 'Loop this bar' }).click();
      await expect(page.getByRole('slider', { name: 'Loop start' })).toHaveAttribute('aria-valuetext', 'Bar 1');
      await fits('循環', '.pf-pause');
      await menu.getByRole('button', { name: /^Clear loop/ }).click();
      await menu.getByRole('button', { name: 'Resume' }).click();

      for (const [pitch, name] of [[60, 'C4'], [62, 'D4'], [64, 'E4'], [67, 'G4']] as const) await playWhenAsked(page, pitch, name);
      await expect(result(page)).toContainText('Practice complete');
      await expect(result(page)).toContainText('4 / 4 steps');
      // 下面的歷史表格（.practice-record）是另一組的元件，存完才載入，不在這裡量
      for (const root of ['.practice-result > dl', '.practice-again']) await fits('練完', root);
    });
  }
});
