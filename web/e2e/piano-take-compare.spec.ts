/**
 * 彈完對照與延音踏板：節奏模式彈一輪（假琴 ?midimock 送音與 CC64），練完按「看對照」，
 * 原曲與你彈的音疊在一起標準 / 早 / 晚 / 漏彈 / 多彈；曲子有踏板時瀑布右邊有踏板條；跟彈列顯示琴上的踏板狀態。一律無視窗。
 *
 * 時間的做法跟 piano-rhythm.spec.ts 一樣：window.__rhythmClock.songToPerf(歌曲秒) 換成 performance.now()，
 * 事件的 timeStamp 指定成那一刻，跟 CI 機器快慢無關。延遲先存成 0 ms（已校準）。
 */
import tonejs from '@tonejs/midi';
import type { Page } from '@playwright/test';
import { expect, test, mockPianoApi, startAsPiano } from './piano-helpers';

const { Midi } = tonejs;

/** 跟 piano-helpers 的 two-hands 同樣的音，多一段延音踏板：0.2 秒踩下、1.2 秒放開 */
function pedalFixture(): Buffer {
  const midi = new Midi();
  midi.header.setTempo(120);
  midi.header.name = 'pedal-song';
  const right = midi.addTrack();
  for (const [m, time, duration] of [
    [60, 0, 0.45],
    [62, 0.5, 0.45],
    [64, 1, 0.45],
    [67, 1.5, 20],
  ]) {
    right.addNote({ midi: m, time, duration, velocity: 0.8 });
  }
  right.addCC({ number: 64, time: 0.2, value: 1 });
  right.addCC({ number: 64, time: 1.2, value: 0 });
  const left = midi.addTrack();
  left.addNote({ midi: 48, time: 0, duration: 0.9, velocity: 0.7 });
  left.addNote({ midi: 43, time: 1, duration: 0.9, velocity: 0.7 });
  return Buffer.from(midi.toArray());
}

const bar = (page: Page) => page.getByRole('group', { name: '跟彈練習' });
const result = (page: Page) => page.locator('.practice-result');

async function openWithMidiMock(page: Page) {
  await page.addInitScript(() => {
    try {
      if (sessionStorage.getItem('e2e.latency')) return;
      sessionStorage.setItem('e2e.latency', '1');
      localStorage.setItem('yt2midi.pianoLatency', JSON.stringify({ ms: 0, spreadMs: 0, used: 8, at: 1 }));
    } catch {}
  });
  await page.goto('/midi?midimock');
  await expect(page.locator('.song-stage .midi-info .count')).toContainText('歡樂頌');
  await page.getByRole('button', { name: '換一首' }).click();
  await page.locator('#midi-panel-file .dropzone input[type=file]').setInputFiles({ name: 'pedal-song.mid', mimeType: 'audio/midi', buffer: pedalFixture() });
  await expect(page.locator('.song-stage .midi-info .count')).toHaveText('pedal-song');

  await page.getByRole('button', { name: '換一首' }).click();
  await page.getByRole('tab', { name: /彈奏 \/ 錄音/ }).click();
  await page.getByRole('button', { name: '連接鋼琴 / 電子琴' }).click();
  await page.getByRole('region', { name: '連接鋼琴' }).getByLabel('從琴彈進來（輸入）').selectOption({ label: '模擬鋼琴（開發用）' });
  await expect(page.locator('.midi-status-chip.on')).toContainText('已連接：模擬鋼琴（開發用）');
  await page.getByRole('button', { name: '收合' }).click();

  await page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('右手').check();
}

/** [音高或 'down' / 'up'（延音踏板）, 歌曲秒, 差多少 ms]。在瀏覽器裡等到那一刻才送，timeStamp 用指定的時間 */
async function playAt(page: Page, plan: [number | 'down' | 'up', number, number][]) {
  await page.evaluate(async (plan) => {
    const w = window as unknown as {
      __rhythmClock: { songToPerf(sec: number): number | null };
      midiMock: { send(d: number[], ts?: number): void };
    };
    for (const [what, sec, offMs] of plan) {
      const at = w.__rhythmClock.songToPerf(sec);
      if (at === null) throw new Error('節奏模式的時鐘還沒開始');
      const target = at + offMs;
      while (performance.now() < target) await new Promise((r) => setTimeout(r, 4));
      if (what === 'down' || what === 'up') {
        w.midiMock.send([0xb0, 64, what === 'down' ? 127 : 0], target);
        continue;
      }
      w.midiMock.send([0x90, what, 100], target);
      w.midiMock.send([0x80, what, 0], target + 60);
      await new Promise((r) => setTimeout(r, 80));
    }
  }, plan);
}

test('節奏模式彈完看對照：準、晚了、早了、漏彈、多彈都對得上；踏板條、踏板狀態、點一下設 A–B', async ({ page }) => {
  const calls = await mockPianoApi(page);
  await startAsPiano(page);
  await openWithMidiMock(page);

  // 曲子有一段踏板：瀑布右邊畫一條
  await expect(page.locator('.fall')).toHaveAttribute('data-pedal-spans', '1');

  await page.getByRole('radiogroup', { name: '跟彈模式' }).getByLabel('節奏').check();
  await page.getByRole('button', { name: '🎯 跟彈練習' }).click();
  await expect(bar(page)).toContainText('跟彈練習（節奏）');
  const pedal = bar(page).locator('.pedal-indicator');
  await expect(pedal).toHaveText('踏板放開');

  // C4 準、0.2 秒踩踏板、D4 晚 150 ms、E4 早 120 ms、1.2 秒按一個沒有的音、1.3 秒放踏板、G4 不彈
  await playAt(page, [
    [60, 0, 0],
    ['down', 0.2, 0],
  ]);
  await expect(pedal).toHaveText('踏板踩著');
  await playAt(page, [
    [62, 0.5, 150],
    [64, 1, -120],
    [61, 1.2, 0],
    ['up', 1.3, 0],
  ]);
  await expect(pedal).toHaveText('踏板放開');

  await expect(result(page)).toContainText('練習完成（節奏）', { timeout: 10_000 });
  const view = result(page).locator('.take-view');
  await expect(view).toHaveCount(0);
  await result(page).getByRole('button', { name: '看對照' }).click();
  await expect(view).toBeVisible();
  await expect(view).toHaveAttribute('data-expected', '4');
  await expect(view).toHaveAttribute('data-played', '4');
  await expect(view).toHaveAttribute('data-missed', '1');
  await expect(view).toHaveAttribute('data-extra', '1');
  await expect(view).toHaveAttribute('data-user-pedal', '1');
  await expect(view).toHaveAttribute('data-song-pedal', '1');
  const legend = view.locator('.take-legend');
  for (const text of ['準 1', '早了 1', '晚了 1', '漏彈 1', '多彈 1', '踏板：原曲 1 段・你 1 段']) await expect(legend).toContainText(text);
  await expect(view.getByRole('img', { name: /彈完對照：原曲 4 個音/ })).toBeVisible();

  // 收起、再打開
  await result(page).getByRole('button', { name: '收起對照' }).click();
  await expect(view).toHaveCount(0);
  await result(page).getByRole('button', { name: '看對照' }).click();
  await expect(view).toBeVisible();

  // 點 G4（1.5 秒）那裡：A–B 圈住那一組，從那裡重來這一輪（成績卡收起）
  const canvas = view.locator('canvas');
  const box = (await canvas.boundingBox())!;
  // 對照圖從 0 秒開始（第一組 0 秒減 0.5 秒，不小於 0），左邊音名欄 34 px、每秒 120 px
  await canvas.click({ position: { x: 34 + 1.55 * 120, y: box.height / 2 } });
  await expect(result(page)).toHaveCount(0);
  await expect(page.locator('.loop-marks button.on').first()).toContainText('A 0:01');

  // 對照只在記憶體：沒有送到伺服器
  expect(calls.sessions).toHaveLength(0);
});

test('等待模式彈完也能看對照：彈對的是綠色，錯音是多彈', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  await openWithMidiMock(page);
  await page.getByRole('button', { name: '🎯 跟彈練習' }).click();
  await expect(bar(page)).not.toContainText('（節奏）');
  const hint = bar(page).locator('.practice-hint');
  const send = (d: number[]) => page.evaluate((d) => (window as unknown as { midiMock: { send(d: number[]): void } }).midiMock.send(d), d);
  for (const [pitch, wrong] of [
    [60, 0],
    [62, 61],
    [64, 0],
    [67, 0],
  ]) {
    await expect(hint).toContainText(`等你彈：${['C4', 'D4', 'E4', 'G4'][[60, 62, 64, 67].indexOf(pitch)]}`, { timeout: 10_000 });
    if (wrong) {
      await send([0x90, wrong, 90]);
      await send([0x80, wrong, 0]);
    }
    await send([0x90, pitch, 90]);
    await send([0x80, pitch, 0]);
  }
  await expect(result(page)).toContainText('練習完成');
  await result(page).getByRole('button', { name: '看對照' }).click();
  const view = result(page).locator('.take-view');
  await expect(view).toHaveAttribute('data-expected', '4');
  await expect(view).toHaveAttribute('data-played', '5');
  await expect(view).toHaveAttribute('data-extra', '1');
  await expect(view.locator('.take-legend')).toContainText('彈對 4');
  await expect(view.locator('.take-legend')).toContainText('多彈 1');
});
