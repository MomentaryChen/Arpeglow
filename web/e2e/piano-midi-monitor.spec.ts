/**
 * 接上的琴（假琴，?midimock）用電腦的鋼琴音色發聲（yt2midi.midiMonitor）：
 * 「接琴與錄音」關著、整頁練習時照樣照設定發聲；在輸入選擇、練習設定都改得到。
 * 還有拔掉琴時按著的鍵要放開。發聲用 AudioNode.start 的次數看，不聽真的聲音。
 * 「沒有聲音」的檢查都在同一個測試裡先確認開著時會響（AudioContext 還沒啟動時本來就不會響，不能當成關掉了）。
 */
import type { Page } from '@playwright/test';
import {
  connectMockPiano,
  continueSong,
  expect,
  learnButton,
  midiFixture,
  mockPianoApi,
  openMidiFile,
  openSettings,
  sendMock,
  startAsPiano,
  test,
  TWO_HANDS,
} from './piano-helpers';

const KEY = 'yt2midi.midiMonitor';
const bar = (page: Page) => page.getByTestId('practice-stage');
const chooser = (page: Page) => page.getByRole('region', { name: '用什麼彈' });
const pianoKey = (page: Page, pitch: number) =>
  page.getByRole('group', { name: /鋼琴鍵盤/ }).getByRole('button', { name: new RegExp(`^MIDI ${pitch}(\\D|$)`) });
const stored = (page: Page) => page.evaluate((k) => localStorage.getItem(k), KEY);

async function openSong(page: Page, input: 'midi' | null = 'midi', monitor?: '0' | '1') {
  await mockPianoApi(page);
  await startAsPiano(page, { input });
  await page.addInitScript(
    ({ k, v }) => {
      if (v && !sessionStorage.getItem('e2e.monitor')) localStorage.setItem(k, v);
      sessionStorage.setItem('e2e.monitor', '1');
      // 發聲的次數：鋼琴取樣，或取樣還沒載好時的三角波（節拍器是方波，不算）
      const w = window as unknown as { __sounds: number };
      w.__sounds = 0;
      const sample = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...a) {
        w.__sounds++;
        return sample.apply(this, a);
      };
      const osc = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...a) {
        if (this.type === 'triangle') w.__sounds++;
        return osc.apply(this, a);
      };
    },
    { k: KEY, v: monitor ?? null },
  );
  await page.goto('/midi?midimock');
  await expect(page.getByTestId('continue-song')).toContainText('歡樂頌');
  await openMidiFile(page, { name: TWO_HANDS.name, buffer: midiFixture() });
}

/** 在假琴上按放一個鍵，回傳發了幾次聲 */
async function soundsOf(page: Page, pitch = 84): Promise<number> {
  const read = () => page.evaluate(() => (window as unknown as { __sounds: number }).__sounds);
  const before = await read();
  await sendMock(page, [0x90, pitch, 90]);
  await sendMock(page, [0x80, pitch, 0]);
  return (await read()) - before;
}

test('沒設定過：面板收起來也用電腦音色發聲；練習列上可以關掉，記住，重新整理後還是關著', async ({ page }) => {
  await openSong(page);
  await connectMockPiano(page);
  await expect.poll(() => soundsOf(page)).toBe(1);
  expect(await stored(page)).toBeNull();

  await learnButton(page).click();
  await expect(bar(page)).toBeVisible();
  const toggle = page.getByLabel('電腦發聲');
  expect(await soundsOf(page)).toBe(1);
  await openSettings(page, '琴與麥克風');
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  expect(await soundsOf(page)).toBe(0);
  expect(await stored(page)).toBe('0');
  // 「接琴與錄音」裡的開關是同一個設定
  await page.getByRole('dialog', { name: '練習設定' }).getByRole('button', { name: /接琴與錄音/ }).click();
  await expect(page.getByLabel(/用電腦的鋼琴音色發聲/)).not.toBeChecked();

  await page.reload();
  await continueSong(page, TWO_HANDS.title);
  await learnButton(page).click();
  await expect(bar(page)).toBeVisible();
  await openSettings(page, '琴與麥克風');
  await expect(toggle).not.toBeChecked();
  expect(await soundsOf(page)).toBe(0);
  await toggle.check();
  expect(await soundsOf(page)).toBe(1);
});

test('練習中關掉電腦發聲：關掉設定回到練習，照樣沒有聲音', async ({ page }) => {
  await openSong(page);
  await learnButton(page).click();
  await expect(bar(page)).toBeVisible();
  await expect.poll(() => soundsOf(page)).toBe(1);
  await (await openSettings(page, '琴與麥克風')).getByLabel('電腦發聲').uncheck();
  await page.keyboard.press('Escape');
  await expect(bar(page)).toBeVisible();
  expect(await soundsOf(page)).toBe(0);
});

test('第一次選接上的琴：問琴自己會不會出聲，選「會」就關掉電腦的聲音；按一個鍵照樣直接開始', async ({ page }) => {
  await openSong(page, null);
  await learnButton(page).click();
  await chooser(page).getByRole('button', { name: '連接鋼琴 / 電子琴' }).click();
  const ask = chooser(page).getByRole('radiogroup', { name: '這台琴自己會出聲嗎？' });
  await expect(ask.getByRole('radio', { name: /^不會/ })).toBeChecked(); // 沒回答過：維持電腦發聲
  expect(await stored(page)).toBeNull();
  await ask.getByRole('radio', { name: /^會/ }).check();
  expect(await stored(page)).toBe('0');
  expect(await soundsOf(page)).toBe(0);
  await expect(chooser(page)).toHaveCount(0);
  await expect(bar(page)).toBeVisible();

  // 之後點輸入狀態燈可以改回來
  await page.locator('.input-light').click();
  await ask.getByRole('radio', { name: /^不會/ }).check();
  expect(await stored(page)).toBe('1');
  await expect.poll(() => soundsOf(page)).toBe(1);
});

test('沒回答就按鍵：直接開始，電腦照樣發聲，不寫入設定', async ({ page }) => {
  await openSong(page, null);
  await learnButton(page).click();
  await chooser(page).getByRole('button', { name: '連接鋼琴 / 電子琴' }).click();
  await expect(chooser(page)).toContainText('按一個鍵確認');
  await soundsOf(page);
  await expect(bar(page)).toBeVisible();
  expect(await soundsOf(page)).toBe(1);
  expect(await stored(page)).toBeNull();
});

test('以前關掉電腦發聲的人：選輸入時照舊是關著', async ({ page }) => {
  await openSong(page, null, '0');
  await learnButton(page).click();
  await chooser(page).getByRole('button', { name: '連接鋼琴 / 電子琴' }).click();
  await expect(chooser(page).getByRole('radio', { name: /^會/ })).toBeChecked();
  expect(await soundsOf(page)).toBe(0);
  await expect(bar(page)).toBeVisible();
  // 確認不是因為 AudioContext 沒啟動才沒聲音：打開就會響
  await (await openSettings(page, '琴與麥克風')).getByLabel('電腦發聲').check();
  expect(await soundsOf(page)).toBe(1);
});

test('拔掉琴：按著的鍵放開（錯音不留紅色、踏板燈熄掉）；插回來照樣能彈', async ({ page }) => {
  const mock = (fn: 'plug' | 'unplug') => page.evaluate((f) => (window as unknown as { midiMock: Record<string, () => void> }).midiMock[f](), fn);
  await openSong(page);
  await learnButton(page).click();
  await expect(bar(page)).toBeVisible();
  await sendMock(page, [0xb0, 64, 127]);
  await expect(bar(page).locator('.pedal-indicator')).toHaveAttribute('data-down', '1');
  await sendMock(page, [0x90, 85, 90]);
  await expect(pianoKey(page, 85)).toHaveClass(/live/);
  await expect(pianoKey(page, 85)).toHaveClass(/wrong/);
  await mock('unplug');
  await expect(page.locator('.input-light')).toContainText('未連線');
  await expect(pianoKey(page, 85)).not.toHaveClass(/live/);
  await expect(pianoKey(page, 85)).not.toHaveClass(/wrong/);
  await mock('plug');
  await expect(bar(page).locator('.pedal-indicator')).toHaveAttribute('data-down', '0');
  await sendMock(page, [0x90, 86, 90]);
  await expect(pianoKey(page, 86)).toHaveClass(/live/);
  await sendMock(page, [0x80, 86, 0]);
  await expect(pianoKey(page, 86)).not.toHaveClass(/live/);
});
