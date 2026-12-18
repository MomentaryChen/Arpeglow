/**
 * 鋼琴跟彈的「自動加速」與「段落熟練度」：進度條下面的熱度條點一段就循環那一段；
 * 開了自動加速，循環的每一輪都判，連續兩輪沒錯快 5%、彈錯慢回 5%，原速連續兩輪沒錯就「這段練好了」。
 * 用滑鼠點螢幕鍵盤（等待模式）彈。一律無視窗。
 */
import { connectMockPiano, expect, test, mockPianoApi, sendMock, startAsPiano, learnButton, testButton } from './piano-helpers';
import type { Page } from '@playwright/test';
import tonejs from '@tonejs/midi';

const { Midi } = tonejs;

/**
 * 480 BPM、4/4（一小節 0.5 秒）：右手每小節一個音，C4 D4 E4 F4 | G4 A4 B4 C5，左手 C3 在第 1、5 小節。
 * 切成兩段（每段 4 小節）：第 1 段 0–2 秒、第 2 段 2 秒到結尾（結尾沒有音的小節併進第 2 段）。
 */
const TITLE = 'two-sections';
function sectionsFixture(): Buffer {
  const midi = new Midi();
  midi.header.setTempo(480);
  midi.header.name = TITLE;
  const right = midi.addTrack();
  [60, 62, 64, 65, 67, 69, 71, 72].forEach((p, i) => right.addNote({ midi: p, time: i * 0.5, duration: 0.45, velocity: 0.8 }));
  const left = midi.addTrack();
  left.addNote({ midi: 48, time: 0, duration: 0.9, velocity: 0.7 });
  left.addNote({ midi: 48, time: 2, duration: 0.9, velocity: 0.7 });
  return Buffer.from(midi.toArray());
}

const key = (page: Page, pitch: number) =>
  page.getByRole('group', { name: /鋼琴鍵盤/ }).getByRole('button', { name: new RegExp(`^MIDI ${pitch}(\\D|$)`) });
const bar = (page: Page) => page.getByRole('group', { name: '跟彈練習' });
const strip = (page: Page) => page.getByRole('group', { name: /^段落熟練度/ });
const cell = (page: Page, n: number) => strip(page).getByRole('button', { name: new RegExp(`^第 ${n} 段`) });
const coach = (page: Page) => bar(page).getByRole('status', { name: '自動加速' });
const speed = (page: Page) => page.getByRole('group', { name: '播放速度' }).locator('.step-value');

async function openSong(page: Page, path = '/midi') {
  await page.goto(path);
  await expect(page.locator('.song-stage .midi-info .count')).toContainText('歡樂頌');
  await page.locator('.song-picker .dropzone input[type=file]').setInputFiles({ name: `${TITLE}.mid`, mimeType: 'audio/midi', buffer: sectionsFixture() });
  await expect(page.locator('.song-stage .midi-info .count')).toHaveText(TITLE);
  await page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('右手').check();
}

/**
 * 彈一輪第 1 段（C4 D4 E4 F4）；wrongBefore 有給就在那個音之前先按錯一個 C♯4。
 * mock：用假琴（?midimock）彈，算分；沒給就點螢幕鍵盤（試玩：自動加速照樣判，段落熟練度不記）
 */
async function playSection1(page: Page, wrongBefore?: string, mock = false) {
  const press = async (pitch: number) => {
    if (!mock) return key(page, pitch).click();
    await sendMock(page, [0x90, pitch, 100]);
    await sendMock(page, [0x80, pitch, 0]);
  };
  for (const [pitch, name] of [
    [60, 'C4'],
    [62, 'D4'],
    [64, 'E4'],
    [65, 'F4'],
  ] as const) {
    await expect(bar(page).locator('.practice-hint')).toContainText(`等你彈：${name}`, { timeout: 10_000 });
    if (wrongBefore === name) await press(61);
    await press(pitch);
  }
}

test('段落熱度條：兩段都是灰的；點一段把 A–B 設在那一段；換成節奏模式看的是準時率', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  await openSong(page);

  await expect(strip(page).getByRole('button')).toHaveCount(2);
  await expect(cell(page, 1)).toHaveAccessibleName('第 1 段（第 1–4 小節，0:00–0:02）：還沒練過');
  await expect(cell(page, 2)).toHaveAccessibleName(/^第 2 段（第 5–\d+ 小節，0:02–0:0\d）：還沒練過$/);
  await expect(strip(page)).toHaveAttribute('aria-label', '段落熟練度（等待模式的正確率）');

  await cell(page, 2).click();
  await expect(cell(page, 2)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'A 0:02' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^B 0:0\d$/ })).toBeVisible();

  // 按「考（節奏）」：熱度條換成準時率；結束之後回到開始畫面，熱度條照上次選的（考）
  await testButton(page).click();
  await expect(strip(page)).toHaveAttribute('aria-label', '段落熟練度（節奏模式的準時率）');
  await bar(page).getByRole('button', { name: '結束練習' }).click();
  await expect(strip(page)).toHaveAttribute('aria-label', '段落熟練度（節奏模式的準時率）');

  // 自動加速預設關著：跟彈時練習列不顯示
  await expect(page.getByRole('checkbox', { name: '自動加速' })).not.toBeChecked();
  await learnButton(page).click();
  await expect(strip(page)).toHaveAttribute('aria-label', '段落熟練度（等待模式的正確率）');
  await expect(bar(page)).toBeVisible();
  await expect(coach(page)).toHaveCount(0);
  await expect(bar(page).locator('.coach-status')).toHaveCount(0);
});

test('自動加速：×0.75 連續兩輪沒錯加快到 ×0.8，彈錯一輪慢回 ×0.75；段落記下這三輪的正確率', { tag: '@slow' }, async ({ page }) => {
  await mockPianoApi(page);
  // 段落熟練度只記用琴彈的（螢幕鍵盤是試玩）：用假琴
  await startAsPiano(page, { input: 'midi' });
  await openSong(page, '/midi?midimock');
  await connectMockPiano(page);

  await page.getByRole('group', { name: '播放速度' }).getByRole('button', { name: '放慢' }).click();
  await expect(speed(page)).toHaveText('×0.75');
  await page.getByRole('checkbox', { name: '自動加速' }).check();
  await cell(page, 1).click();
  await expect(page.getByRole('button', { name: 'A 0:00' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'B 0:02' })).toBeVisible();

  await learnButton(page).click();
  await expect(coach(page)).toContainText('自動加速 ×0.75');
  await expect(coach(page)).toContainText('連續 0 / 2 輪沒錯');

  await playSection1(page, undefined, true);
  await expect(coach(page)).toContainText('連續 1 / 2 輪沒錯', { timeout: 10_000 });
  await playSection1(page, undefined, true);
  await expect(coach(page)).toContainText('加快到 ×0.8', { timeout: 10_000 });
  await expect(coach(page)).toContainText('（從 ×0.75 開始）');
  await expect(speed(page)).toHaveText('×0.8');

  await playSection1(page, 'D4', true);
  await expect(coach(page)).toContainText('彈錯了，放慢到 ×0.75', { timeout: 10_000 });
  await expect(speed(page)).toHaveText('×0.75');
  // 循環中沒有成績卡
  await expect(page.locator('.practice-result')).toHaveCount(0);

  // 三輪：100%、100%、80%（4 個音、1 個錯音）→ 平均 93%
  await expect(cell(page, 1)).toHaveAccessibleName('第 1 段（第 1–4 小節，0:00–0:02）：正確率 93%（最近 3 次平均）');
  await expect(cell(page, 2)).toHaveAccessibleName(/還沒練過$/);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('yt2midi.sectionMastery') ?? '{}'));
  const entries = Object.entries(stored) as [string, { s: (number[] | null)[] }][];
  expect(entries).toHaveLength(1);
  expect(entries[0][0]).toMatch(/\|right\|wait$/);
  expect(entries[0][1].s).toEqual([[1, 1, 0.8], null]);

  // 結束練習：速度回到播放列選的（自動加速的速度不存）
  await bar(page).getByRole('button', { name: '結束練習' }).click();
  await expect(speed(page)).toHaveText('×0.75');
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.loopCoach'))).toBe('1');

  // 重新整理之後熱度條還在（存在這台裝置）
  await page.reload();
  await page.locator('.song-picker .dropzone input[type=file]').setInputFiles({ name: `${TITLE}.mid`, mimeType: 'audio/midi', buffer: sectionsFixture() });
  await expect(page.locator('.song-stage .midi-info .count')).toHaveText(TITLE);
  await expect(cell(page, 1)).toHaveAccessibleName(/正確率 93%/);
  await expect(page.getByRole('checkbox', { name: '自動加速' })).toBeChecked();
});

test('自動加速：原速連續兩輪沒錯就「這段練好了」', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  await openSong(page);
  await expect(speed(page)).toHaveText('原速');
  await page.getByRole('checkbox', { name: '自動加速' }).check();
  await learnButton(page).click();
  await expect(bar(page).locator('.coach-status')).toContainText('設好 A–B 循環');

  await cell(page, 1).click();
  await expect(coach(page)).toContainText('自動加速 原速');
  await playSection1(page);
  await expect(coach(page)).toContainText('連續 1 / 2 輪沒錯', { timeout: 10_000 });
  await playSection1(page);
  await expect(coach(page)).toContainText('這段練好了！原速連續 2 輪都沒錯', { timeout: 10_000 });
});

test('自動加速：循環包含最後一組時，每一輪練完不出成績卡、不存分數，照樣判下一輪', async ({ page }) => {
  const calls = await mockPianoApi(page);
  await startAsPiano(page);
  await openSong(page);
  await page.getByRole('checkbox', { name: '自動加速' }).check();
  await cell(page, 2).click();
  await learnButton(page).click();
  await expect(coach(page)).toContainText('連續 0 / 2 輪沒錯');
  for (const [pitch, name] of [
    [67, 'G4'],
    [69, 'A4'],
    [71, 'B4'],
    [72, 'C5'],
  ] as const) {
    await expect(bar(page).locator('.practice-hint')).toContainText(`等你彈：${name}`, { timeout: 10_000 });
    await key(page, pitch).click();
  }
  await expect(coach(page)).toContainText('連續 1 / 2 輪沒錯', { timeout: 10_000 });
  await expect(bar(page).locator('.practice-hint')).toContainText('等你彈：G4', { timeout: 10_000 });
  await expect(page.locator('.practice-result')).toHaveCount(0);
  expect(calls.sessions).toHaveLength(0);
});

/**
 * 節奏模式：用開發用的假琴（?midimock）在指定的時間送音（同 piano-rhythm.spec.ts：延遲先存成 0 ms，
 * window.__rhythmClock.songToPerf 給出練習時鐘上那一刻的 performance.now()）。
 */
async function openRhythm(page: Page) {
  await page.addInitScript(() => {
    try {
      if (sessionStorage.getItem('e2e.latency')) return;
      sessionStorage.setItem('e2e.latency', '1');
      localStorage.setItem('yt2midi.pianoLatency', JSON.stringify({ ms: 0, spreadMs: 0, used: 8, at: 1 }));
    } catch {}
  });
  await page.goto('/midi?midimock');
  await expect(page.locator('.song-stage .midi-info .count')).toContainText('歡樂頌');
  await page.locator('.song-picker .dropzone input[type=file]').setInputFiles({ name: `${TITLE}.mid`, mimeType: 'audio/midi', buffer: sectionsFixture() });
  await expect(page.locator('.song-stage .midi-info .count')).toHaveText(TITLE);
  await connectMockPiano(page);
  await page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('右手').check();
}

/**
 * 彈幾輪第 1 段（循環 0–2 秒：C4 D4 E4 F4 在 0、0.5、1、1.5 秒）。每一輪 [第一個音差多少 ms, 不彈的音]。
 * 第二輪起，第一個音（A 上的 C4）照舊時鐘在 B 的那一刻按（提早就是回到 A 之前按的），之後等時鐘回到 A 再彈其他音。
 * 每一輪回到 A 之後記下自動加速的狀態、「最近一組」的字和第 1 段的熟練度（之後沒彈的輪會繼續記成 0%，所以在這裡記）。
 */
async function rhythmPasses(page: Page, passes: [number, number | null][]): Promise<{ coach: string; last: string; section: string }[]> {
  return page.evaluate(async (passes) => {
    const w = window as unknown as {
      __rhythmClock: { songToPerf(sec: number): number | null };
      midiMock: { send(d: number[], ts?: number): void };
    };
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const until = async (t: number) => {
      while (performance.now() < t) await sleep(4);
    };
    const perf = (sec: number) => {
      const t = w.__rhythmClock.songToPerf(sec);
      if (t === null) throw new Error('節奏模式的時鐘還沒開始');
      return t;
    };
    const press = async (pitch: number, t: number) => {
      await until(t);
      w.midiMock.send([0x90, pitch, 100], t);
      w.midiMock.send([0x80, pitch, 0], t + 60);
    };
    const notes: [number, number][] = [
      [60, 0],
      [62, 0.5],
      [64, 1],
      [65, 1.5],
    ];
    const snaps: { coach: string; last: string; section: string }[] = [];
    const snap = () => ({
      coach: document.querySelector('.coach-status')?.textContent ?? '',
      last: document.querySelector('.rhythm-last')?.textContent ?? '',
      section: document.querySelector('.section-cell')?.getAttribute('aria-label') ?? '',
    });
    for (let k = 0; k < passes.length; k++) {
      const [firstMs, skip] = passes[k];
      let rest = notes;
      if (k > 0) {
        // 上一輪的時鐘：B（2 秒）就是這一輪的 A
        const anchor0 = perf(0);
        await press(60, perf(2) + firstMs);
        while (perf(0) < anchor0 + 500) await sleep(4);
        await sleep(150);
        snaps.push(snap());
        rest = notes.slice(1);
      }
      for (const [pitch, sec] of rest) {
        if (pitch === skip) continue;
        await press(pitch, perf(sec) + (k === 0 && sec === 0 ? firstMs : 0));
      }
    }
    // 最後一輪：等回到 A
    const anchor0 = perf(0);
    while (perf(0) < anchor0 + 500) await sleep(4);
    await sleep(150);
    snaps.push(snap());
    return snaps;
  }, passes);
}

test('節奏模式的自動加速：提早一點彈 A 上的第一個音也算準；兩輪沒錯快到 ×0.8，漏彈一輪慢回 ×0.75', { tag: '@slow' }, async ({ page }) => {
  const calls = await mockPianoApi(page);
  await startAsPiano(page, { input: 'midi' });
  await openRhythm(page);
  await page.getByRole('group', { name: '播放速度' }).getByRole('button', { name: '放慢' }).click();
  await expect(speed(page)).toHaveText('×0.75');
  await page.getByRole('checkbox', { name: '節拍器' }).check();
  await page.getByRole('checkbox', { name: '自動加速' }).check();
  await cell(page, 1).click();
  await testButton(page).click();
  await expect(strip(page)).toHaveAttribute('aria-label', '段落熟練度（節奏模式的準時率）');
  await expect(coach(page)).toContainText('自動加速 ×0.75');

  const snaps = await rhythmPasses(page, [
    [0, null],
    [-40, null],
    [0, null],
    [-40, 64],
  ]);
  // 第二輪的 C4 在回到 A 之前 40 ms 按：帶進新的一輪，判「準」
  expect(snaps[0].coach).toContain('連續 1 / 2 輪沒錯');
  expect(snaps[1].last).toMatch(/^準 /);
  expect(snaps[1].coach).toContain('加快到 ×0.8');
  // ×0.8 照新的時鐘彈，一樣準
  expect(snaps[2].coach).toContain('自動加速 ×0.8');
  expect(snaps[2].coach).toContain('連續 1 / 2 輪沒錯');
  expect(snaps[3].coach).toContain('彈錯了，放慢到 ×0.75');
  await expect(speed(page)).toHaveText('×0.75');

  // 最近 3 輪的準時率：100%、100%、75% → 92%
  expect(snaps[3].section).toContain('準時率 92%（最近 3 次平均）');
  await bar(page).getByRole('button', { name: '結束練習' }).click();
  await expect(page.locator('.practice-result')).toHaveCount(0);
  expect(calls.sessions).toHaveLength(0);
});

test('螢幕鍵盤（試玩）練完一輪：自動加速照樣判，段落熟練度不記', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  await openSong(page);
  await page.getByRole('checkbox', { name: '自動加速' }).check();
  await cell(page, 1).click();
  await learnButton(page).click();
  await playSection1(page);
  await expect(coach(page)).toContainText('連續 1 / 2 輪沒錯', { timeout: 10_000 });
  await expect(cell(page, 1)).toHaveAccessibleName(/還沒練過$/);
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.sectionMastery'))).toBeNull();
});
