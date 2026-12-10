/**
 * 鋼琴跟彈的「節奏」模式：播放不停，每一組判早、準、晚、漏彈。一律無視窗。
 *
 * 用開發用的假琴（?midimock）送音，事件的 timeStamp 指定成「那一組的時間 + 差多少」：
 * 開發模式下 window.__rhythmClock.songToPerf(歌曲秒) 給出練習時鐘上那一刻的 performance.now()（含延遲），
 * 所以送的時間跟 CI 機器快慢無關，只跟 timeStamp 有關。延遲先存成 0 ms（已校準），差多少就是我們指定的那個數。
 */
import { expect, test, midiFixture, mockPianoApi, startAsPiano, TWO_HANDS } from './piano-helpers';
import type { Page } from '@playwright/test';

/**
 * 「晚了 +150 ms」→ ['晚了', 150]。AudioContext 的 currentTime 一格一格跳（幾毫秒），換算會差幾毫秒，
 * 所以數字用 near() 比，不要求完全一樣。
 */
function parseShown(text: string): [string, number] {
  const m = /^(\S+) ([+−±])(\d+) ms/.exec(text);
  if (!m) return [text, NaN];
  return [m[1], (m[2] === '−' ? -1 : 1) * Number(m[3])];
}
function expectShown(text: string, verdict: string, ms: number) {
  const [v, d] = parseShown(text);
  expect(v, text).toBe(verdict);
  expect(Math.abs(d - ms), text).toBeLessThanOrEqual(15);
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
  await page.locator('#midi-panel-file .dropzone input[type=file]').setInputFiles({ name: TWO_HANDS.name, mimeType: 'audio/midi', buffer: midiFixture() });
  await expect(page.locator('.song-stage .midi-info .count')).toHaveText(TWO_HANDS.title);

  // 「彈奏 / 錄音」分頁連接假琴
  await page.getByRole('button', { name: '換一首' }).click();
  await page.getByRole('tab', { name: /彈奏 \/ 錄音/ }).click();
  await page.getByRole('button', { name: '連接鋼琴 / 電子琴' }).click();
  await page.getByRole('region', { name: '連接鋼琴' }).getByLabel('從琴彈進來（輸入）').selectOption({ label: '模擬鋼琴（開發用）' });
  await expect(page.locator('.midi-status-chip.on')).toContainText('已連接：模擬鋼琴（開發用）');
  await page.getByRole('button', { name: '收合' }).click();

  await page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('右手').check();
}

/** [音高, 那一組的歌曲秒, 差多少 ms]。在瀏覽器裡等到那一刻才送（timeStamp 用指定的時間），回傳每一下之後「最近一組」顯示的字 */
async function playAt(page: Page, plan: [number, number, number][]): Promise<string[]> {
  return page.evaluate(async (plan) => {
    const w = window as unknown as {
      __rhythmClock: { songToPerf(sec: number): number | null };
      midiMock: { send(d: number[], ts?: number): void };
    };
    const shown: string[] = [];
    for (const [pitch, sec, offMs] of plan) {
      const at = w.__rhythmClock.songToPerf(sec);
      if (at === null) throw new Error('節奏模式的時鐘還沒開始');
      const target = at + offMs;
      while (performance.now() < target) await new Promise((r) => setTimeout(r, 4));
      w.midiMock.send([0x90, pitch, 100], target);
      w.midiMock.send([0x80, pitch, 0], target + 60);
      await new Promise((r) => setTimeout(r, 80));
      shown.push(document.querySelector('.rhythm-last')?.textContent ?? '');
    }
    return shown;
  }, plan);
}

test('節奏模式：準、晚了、早了、錯音、漏彈都標得出來；成績只留在本機，不送到伺服器', async ({ page }) => {
  const calls = await mockPianoApi(page);
  await startAsPiano(page);
  await openWithMidiMock(page);

  const mode = page.getByRole('radiogroup', { name: '跟彈模式' });
  await expect(mode.getByLabel('等待')).toBeChecked();
  await mode.getByLabel('節奏').check();
  const latency = page.getByRole('group', { name: '節奏延遲校準' }).first();
  await expect(latency).toContainText('0 ms');
  await expect(latency.getByRole('button', { name: '重新校準' })).toBeVisible();

  await page.getByRole('button', { name: '🎯 跟彈練習' }).click();
  await expect(bar(page)).toContainText('跟彈練習（節奏）');
  await expect(bar(page)).toContainText('1 / 4 組');
  // 節奏模式不停下來等
  await expect(bar(page).locator('.practice-hint')).toHaveCount(0);

  // 右手 C4 D4 E4 G4 在 0、0.5、1、1.5 秒。C4 準、D4 晚 150 ms、E4 早 120 ms、1.2 秒按一個沒有的音、G4 不彈
  const shown = await playAt(page, [
    [60, 0, 0],
    [62, 0.5, 150],
    [64, 1, -120],
    [61, 1.2, 0],
  ]);
  expectShown(shown[0], '準', 0);
  expectShown(shown[1], '晚了', 150);
  expectShown(shown[2], '早了', -120);
  await expect(bar(page).locator('.rhythm-tally')).toContainText('錯音 1');

  // G4 過了配對範圍就判漏彈，四組都判完就出成績
  await expect(bar(page).locator('.rhythm-last')).toHaveText('漏彈', { timeout: 10_000 });
  await expect(result(page)).toBeVisible();
  await expect(result(page)).toContainText('練習完成（節奏）');
  const stat = (name: string) => result(page).locator('dl > div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${name}$`) }) }).locator('dd');
  await expect(stat('準時率')).toHaveText('25%');
  await expect(stat('準')).toHaveText('1 組');
  await expect(stat('早了')).toHaveText('1 組');
  await expect(stat('晚了')).toHaveText('1 組');
  await expect(stat('漏彈')).toHaveText('1 組');
  await expect(stat('錯音')).toHaveText('1');
  // (0 + 150 − 120) / 3 ≈ 10（差幾毫秒）
  await expect(stat('平均偏差')).toContainText('ms');
  await expect(result(page)).toContainText('只記在這台裝置的瀏覽器');

  // 不送到伺服器（等待模式的正確率不受影響）；記在本機
  expect(calls.sessions).toHaveLength(0);
  const local = await page.evaluate(() => JSON.parse(localStorage.getItem('yt2midi.pianoRhythmScores') ?? '[]'));
  expect(local).toHaveLength(1);
  expect(local[0]).toMatchObject({ hand: 'right', rate: 1, judged: 4, onTime: 1, early: 1, late: 1, missed: 1, wrong: 1 });
  expect(Math.abs(local[0].meanOffsetMs - 10)).toBeLessThanOrEqual(15);

  // 換回等待模式：照舊停下來等
  await bar(page).getByRole('button', { name: '結束練習' }).click();
  await mode.getByLabel('等待').check();
  await page.getByRole('button', { name: '🎯 跟彈練習' }).click();
  await bar(page).getByRole('button', { name: '重新開始' }).click();
  await expect(bar(page)).not.toContainText('（節奏）');
  await expect(bar(page).locator('.practice-hint')).toContainText('等你彈：C4', { timeout: 10_000 });
});

test('節奏模式放慢到 ×0.5：差多少以真實時間（你手上的毫秒）算，判定窗口不跟著放寬', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  await openWithMidiMock(page);
  await page.getByRole('radiogroup', { name: '跟彈模式' }).getByLabel('節奏').check();
  const rate = page.getByRole('group', { name: '播放速度' });
  while ((await rate.locator('.step-value').textContent()) !== '×0.5') await rate.getByRole('button', { name: '放慢' }).click();

  await page.getByRole('button', { name: '🎯 跟彈練習' }).click();
  await expect(bar(page)).toContainText('跟彈練習（節奏）');
  // songToPerf 已經把速度算進去：0.5 秒（歌曲）的 D4 在真實時間 1 秒後。晚 120 ms（真實）→ 晚了
  const shown = await playAt(page, [
    [60, 0, 40],
    [62, 0.5, 120],
  ]);
  expectShown(shown[0], '準', 40);
  expectShown(shown[1], '晚了', 120);
});

test('延遲校準：跟著嘀嗒在琴上按，存在 yt2midi.pianoLatency，不動和弦的 yt2midi.chordLatency', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  const chord = JSON.stringify({ ms: 321, spreadMs: 4, used: 8, at: 2 });
  await page.addInitScript((v) => {
    try {
      if (!localStorage.getItem('yt2midi.chordLatency')) localStorage.setItem('yt2midi.chordLatency', v);
    } catch {}
  }, chord);
  await openWithMidiMock(page);
  await page.getByRole('radiogroup', { name: '跟彈模式' }).getByLabel('節奏').check();
  const box = page.getByRole('group', { name: '節奏延遲校準' }).first();
  await box.getByRole('button', { name: '重新校準' }).click();
  await expect(box.getByRole('button', { name: '取消校準' })).toBeVisible();
  await expect(box).toContainText('跟著嘀嗒在琴上按任一個鍵');

  // 每一下嘀嗒之後 60 ms 按（timeStamp 指定在那一刻）
  await page.evaluate(async () => {
    const w = window as unknown as {
      __pianoCalibration: { clicksPerf(): number[] };
      midiMock: { send(d: number[], ts?: number): void };
    };
    for (const click of w.__pianoCalibration.clicksPerf()) {
      const target = click + 60;
      while (performance.now() < target) await new Promise((r) => setTimeout(r, 4));
      w.midiMock.send([0x90, 60, 100], target);
      w.midiMock.send([0x80, 60, 0], target + 50);
    }
  });
  await expect(box).toContainText('校準完成', { timeout: 10_000 });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('yt2midi.pianoLatency') ?? 'null'));
  expect(Math.abs(saved.ms - 60)).toBeLessThanOrEqual(15);
  expect(saved.used).toBeGreaterThanOrEqual(5);
  await expect(box.getByRole('button', { name: '重新校準' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.chordLatency'))).toBe(chord);
});
