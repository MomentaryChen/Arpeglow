/**
 * 五線譜的長音光帶：按住的音從符頭拉一條光帶到真正結束的地方，播放時從符頭填綠色到播放線。
 * 用 sustainMidiFixture（piano-helpers.ts）：第一小節低音譜的 C2 按滿一小節，同一個譜表上還有左手的四分音符，
 * 所以譜上 C2 只印成四分音符；光帶要拉滿整小節。C5 跨小節拆成連結線，接下去那段不能再亮成「再彈一下」。
 * 一律無視窗；/api 用 page.route 擋掉。
 */
import { expect, test, mockPianoApi, startAsPiano, SUSTAIN, sustainMidiFixture } from './piano-helpers';
import type { Page } from '@playwright/test';

/** 譜面預設每秒 180 px（StaffView 的 pxPerSec） */
const PX_PER_SEC = 180;

const seek = (page: Page, sec: number) => page.getByRole('slider', { name: '播放位置' }).fill(String(sec));
const ribbon = (page: Page, pitch: number) => page.locator(`.staff-svg rect.staff-ribbon[data-pitch="${pitch}"]`).first();
const fillOf = (page: Page, pitch: number) => page.locator(`.staff-svg rect.staff-ribbon[data-pitch="${pitch}"] + rect.staff-ribbon-fill`).first();
const widthOf = async (loc: ReturnType<Page['locator']>) => (await loc.boundingBox())?.width ?? 0;

async function openSustain(page: Page) {
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.goto('/midi');
  await page.locator('#midi-panel-file input[type=file][accept^=".mid"]').setInputFiles({ name: SUSTAIN.name, mimeType: 'audio/midi', buffer: sustainMidiFixture() });
  await expect(page.locator('.song-stage .midi-info .count')).toHaveText(SUSTAIN.title);
  const views = page.getByRole('group', { name: '顯示方式（可以多選）' });
  await views.getByLabel('五線譜').check();
  await views.getByLabel('瀑布').uncheck();
  await expect(page.locator('.staff-svg svg').first()).toBeVisible();
}

test('按住一整小節的低音：光帶拉到音真正結束，播放到哪填到哪，過了就變淡', async ({ page }) => {
  await openSustain(page);
  // C2 在譜上被同一個譜表的下一個音截成四分音符，光帶還是要拉滿一小節（2 秒）
  const c2 = ribbon(page, 36);
  await expect(c2).toBeAttached();
  expect(await widthOf(c2)).toBeGreaterThan(2 * PX_PER_SEC * 0.9);
  // 低音譜第二、三小節的全音符也有
  expect(await widthOf(ribbon(page, 43).last())).toBeGreaterThan(2 * PX_PER_SEC * 0.9);

  // 拖到第 0.8 秒：C2 正在響，填色從符頭到播放線
  await seek(page, 0.8);
  await expect(c2).toHaveClass(/staff-ribbon-on/);
  const fill = fillOf(page, 36);
  await expect.poll(() => widthOf(fill)).toBeGreaterThan(0.8 * PX_PER_SEC * 0.8);
  expect(await widthOf(fill)).toBeLessThan(0.8 * PX_PER_SEC * 1.2);
  // 往後拖，填得更長
  await seek(page, 1.6);
  await expect.poll(() => widthOf(fill)).toBeGreaterThan(1.6 * PX_PER_SEC * 0.85);

  // 過了音的結尾：光帶變淡、不再填色
  await seek(page, 2.5);
  await expect(c2).toHaveClass(/staff-ribbon-past/);
  await expect(c2).not.toHaveClass(/staff-ribbon-on/);
  expect(await widthOf(fill)).toBe(0);

  // 拖回去：又回到正在響
  await seek(page, 0.5);
  await expect(c2).toHaveClass(/staff-ribbon-on/);
  await expect(c2).not.toHaveClass(/staff-ribbon-past/);
});

test('播放時光帶跟著播放線填色', async ({ page }) => {
  await openSustain(page);
  const fill = fillOf(page, 36);
  await page.locator('.player-bar').getByRole('button', { name: '播放' }).click();
  await expect.poll(() => widthOf(fill), { timeout: 5_000 }).toBeGreaterThan(40);
  const w1 = await widthOf(fill);
  await expect.poll(() => widthOf(fill), { timeout: 5_000 }).toBeGreaterThan(w1 + 20);
  await page.locator('.player-bar').getByRole('button', { name: '暫停' }).click();
});

test('連結線接下去的那段不會再亮成「再彈一下」', async ({ page }) => {
  await openSustain(page);
  // C5 從第 3 秒響到第 4.5 秒，跨過第 4 秒的小節線：第三小節那段是連結線接下去的
  await expect(page.locator('.staff-svg .staff-tied').first()).toBeAttached();
  await seek(page, 4.2);
  await expect(ribbon(page, 72)).toHaveClass(/staff-ribbon-on/);
  await expect(page.locator('.staff-svg .staff-tied.on')).toHaveCount(0);
  // 接下去那段播放線經過就直接算彈過；開頭那個符頭還亮著（音還在響）
  await expect(page.locator('.staff-svg .staff-tied.past').first()).toBeAttached();
  await expect(page.locator('.staff-svg .vf-stavenote.on').first()).toBeAttached();
});

test('減少動態效果：正在響的光帶整條直接亮，不跟著播放線長', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openSustain(page);
  await seek(page, 0.5);
  const c2 = ribbon(page, 36);
  await expect(c2).toHaveClass(/staff-ribbon-on/);
  const full = await widthOf(c2);
  await expect.poll(() => widthOf(fillOf(page, 36))).toBeGreaterThan(full - 2);
});
