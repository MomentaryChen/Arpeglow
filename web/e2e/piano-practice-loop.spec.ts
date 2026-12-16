/**
 * 鋼琴跟彈的「自動加速」與「段落熟練度」：進度條下面的熱度條點一段就循環那一段；
 * 開了自動加速，循環的每一輪都判，連續兩輪沒錯快 5%、彈錯慢回 5%，原速連續兩輪沒錯就「這段練好了」。
 * 用滑鼠點螢幕鍵盤（等待模式）彈。一律無視窗。
 */
import { expect, test, mockPianoApi, startAsPiano } from './piano-helpers';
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

async function openSong(page: Page) {
  await page.goto('/midi');
  await expect(page.locator('.song-stage .midi-info .count')).toContainText('歡樂頌');
  await page.getByRole('button', { name: '換一首' }).click();
  await page.locator('#midi-panel-file .dropzone input[type=file]').setInputFiles({ name: `${TITLE}.mid`, mimeType: 'audio/midi', buffer: sectionsFixture() });
  await expect(page.locator('.song-stage .midi-info .count')).toHaveText(TITLE);
  await page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('右手').check();
}

/** 彈一輪第 1 段（C4 D4 E4 F4）；wrongBefore 有給就在那個音之前先按錯一個 C♯4 */
async function playSection1(page: Page, wrongBefore?: string) {
  for (const [pitch, name] of [
    [60, 'C4'],
    [62, 'D4'],
    [64, 'E4'],
    [65, 'F4'],
  ] as const) {
    await expect(bar(page).locator('.practice-hint')).toContainText(`等你彈：${name}`, { timeout: 10_000 });
    if (wrongBefore === name) await key(page, 61).click();
    await key(page, pitch).click();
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

  await page.getByRole('radiogroup', { name: '跟彈模式' }).getByLabel('節奏').check();
  await expect(strip(page)).toHaveAttribute('aria-label', '段落熟練度（節奏模式的準時率）');

  // 自動加速預設關著：跟彈時練習列不顯示
  await page.getByRole('radiogroup', { name: '跟彈模式' }).getByLabel('等待').check();
  await expect(page.getByRole('checkbox', { name: '自動加速' })).not.toBeChecked();
  await page.getByRole('button', { name: '🎯 跟彈練習' }).click();
  await expect(bar(page)).toBeVisible();
  await expect(coach(page)).toHaveCount(0);
  await expect(bar(page).locator('.coach-status')).toHaveCount(0);
});

test('自動加速：×0.75 連續兩輪沒錯加快到 ×0.8，彈錯一輪慢回 ×0.75；段落記下這三輪的正確率', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  await openSong(page);

  await page.getByRole('group', { name: '播放速度' }).getByRole('button', { name: '放慢' }).click();
  await expect(speed(page)).toHaveText('×0.75');
  await page.getByRole('checkbox', { name: '自動加速' }).check();
  await cell(page, 1).click();
  await expect(page.getByRole('button', { name: 'A 0:00' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'B 0:02' })).toBeVisible();

  await page.getByRole('button', { name: '🎯 跟彈練習' }).click();
  await expect(coach(page)).toContainText('自動加速 ×0.75');
  await expect(coach(page)).toContainText('連續 0 / 2 輪沒錯');

  await playSection1(page);
  await expect(coach(page)).toContainText('連續 1 / 2 輪沒錯', { timeout: 10_000 });
  await playSection1(page);
  await expect(coach(page)).toContainText('加快到 ×0.8', { timeout: 10_000 });
  await expect(coach(page)).toContainText('（從 ×0.75 開始）');
  await expect(speed(page)).toHaveText('×0.8');

  await playSection1(page, 'D4');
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
  await page.getByRole('button', { name: '換一首' }).click();
  await page.locator('#midi-panel-file .dropzone input[type=file]').setInputFiles({ name: `${TITLE}.mid`, mimeType: 'audio/midi', buffer: sectionsFixture() });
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
  await page.getByRole('button', { name: '🎯 跟彈練習' }).click();
  await expect(bar(page).locator('.coach-status')).toContainText('設好 A–B 循環');

  await cell(page, 1).click();
  await expect(coach(page)).toContainText('自動加速 原速');
  await playSection1(page);
  await expect(coach(page)).toContainText('連續 1 / 2 輪沒錯', { timeout: 10_000 });
  await playSection1(page);
  await expect(coach(page)).toContainText('這段練好了！原速連續 2 輪都沒錯', { timeout: 10_000 });
});
