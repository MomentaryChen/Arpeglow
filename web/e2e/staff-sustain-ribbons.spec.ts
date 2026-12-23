/**
 * 五線譜的長音光帶：按住的音從符頭拉一條光帶到真正結束的地方，播放時從符頭填綠色到播放線。
 * 用 sustainMidiFixture（piano-helpers.ts）：第一小節低音譜的 C2 按滿一小節，同一個譜表上還有左手的四分音符，
 * 所以譜上 C2 只印成四分音符；光帶要拉滿整小節。C5 跨小節拆成連結線，接下去那段不能再亮成「再彈一下」。
 * 一律無視窗；/api 用 page.route 擋掉。
 */
import { expect, learnButton, mockPianoApi, restartPractice, startAsPiano, SUSTAIN, sustainMidiFixture, test } from './piano-helpers';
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
  await page.getByTestId('midi-file').setInputFiles({ name: SUSTAIN.name, mimeType: 'audio/midi', buffer: sustainMidiFixture() });
  await expect(page.getByTestId('song-title')).toHaveText(SUSTAIN.title);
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
  await page.getByRole('region', { name: '試聽' }).getByRole('button', { name: '播放' }).click();
  await expect.poll(() => widthOf(fill), { timeout: 5_000 }).toBeGreaterThan(40);
  const w1 = await widthOf(fill);
  await expect.poll(() => widthOf(fill), { timeout: 5_000 }).toBeGreaterThan(w1 + 20);
  await page.getByRole('region', { name: '試聽' }).getByRole('button', { name: '暫停' }).click();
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

const keyOf = (page: Page, pitch: number) =>
  page.getByRole('group', { name: /鋼琴鍵盤/ }).getByRole('button', { name: new RegExp(`^MIDI ${pitch}(\\D|$)`) });

test('跟彈時光帶跟著琴鍵：按著才填色，放開就停在放開的地方；另一隻手照播放位置填', async ({ page }) => {
  await openSustain(page);
  await page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('左手').check();
  await learnButton(page).click();
  const practiceBar = page.getByTestId('practice-stage');
  await expect(practiceBar).toContainText('1 / 6 組');
  await expect(page.locator('.practice-caption')).toContainText('等你彈：C2', { timeout: 10_000 });
  const played = () => page.locator('.focus-progress').getAttribute('data-sec').then(Number);
  const c2 = ribbon(page, 36);
  const fill = fillOf(page, 36);
  // 練習時譜有放大、疏密也自己調：C2 的光帶是 2 秒，從它量出一秒有多寬
  const perSec = (await widthOf(c2)) / 2;
  // 還沒按：光帶不填
  await expect(c2).not.toHaveClass(/staff-ribbon-on/);

  // 按住 C2：播放走到下一組（0.5 秒）停著等，光帶填到播放線
  const k = keyOf(page, 36);
  await k.scrollIntoViewIfNeeded();
  const b = (await k.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height * 0.85);
  await page.mouse.down();
  await expect(practiceBar).toContainText('2 / 6 組');
  await expect(c2).toHaveClass(/staff-ribbon-on/);
  await expect.poll(() => widthOf(fill)).toBeGreaterThan(0.5 * perSec * 0.8);
  // 播放還在走到下一組的路上，填色就還在長：等它停穩（隔 100 ms 量到一樣寬）再記下寬度
  let heldW = 0;
  await expect
    .poll(async () => {
      const before = await widthOf(fill);
      await page.waitForTimeout(100);
      heldW = await widthOf(fill);
      return heldW - before;
    })
    .toBe(0);
  expect(heldW).toBeLessThan(0.5 * perSec * 1.2);

  // 放開：不再是「正在按」，填色停在放開的地方
  await page.mouse.up();
  await expect(c2).toHaveClass(/staff-ribbon-part/);
  await expect(c2).not.toHaveClass(/staff-ribbon-on/);
  expect(Math.abs((await widthOf(fill)) - heldW)).toBeLessThan(2);

  // 彈下一組（G2），播放繼續走到 1 秒：C2 的音還沒結束，但沒按著，填色不會跟著播放線長
  await keyOf(page, 43).click();
  await expect(practiceBar).toContainText('3 / 6 組');
  await expect.poll(() => played()).toBeGreaterThan(0.95);
  expect(Math.abs((await widthOf(fill)) - heldW)).toBeLessThan(2);

  // 一路彈到第 4 秒：右手（沒有在練）的 C5 照播放位置填色
  for (const [pitch, step] of [[48, '4 / 6'], [43, '5 / 6'], [43, '6 / 6']] as const) {
    await keyOf(page, pitch).click();
    await expect(practiceBar).toContainText(`${step} 組`);
  }
  await expect.poll(() => played(), { timeout: 5_000 }).toBeGreaterThan(3.95);
  await expect(ribbon(page, 72)).toHaveClass(/staff-ribbon-on/);
  await expect.poll(() => widthOf(fillOf(page, 72))).toBeGreaterThan(0.8 * perSec);
  // C2 早就過了
  await expect(c2).toHaveClass(/staff-ribbon-past/);

  // 重新開始：上一輪按著填的那段不留下來
  await restartPractice(page);
  await expect(practiceBar).toContainText('1 / 6 組');
  // 填色收回成 0，或整條譜重畫過、還沒有填色
  await expect.poll(async () => ((await fill.count()) ? widthOf(fill) : 0)).toBe(0);
  await expect(c2).not.toHaveClass(/staff-ribbon-(on|part|past)/);
});
