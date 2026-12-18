/**
 * 五線譜的跟彈回饋（等待模式，雙手）：回饋直接落在符頭上。
 * 測試曲 TWO_HANDS：第 1 組 C3 + C4、第 2 組 D4、第 3 組 G2 + E4、第 4 組 G4。
 * - 和弦彈了一半：彈對的符頭變綠，還沒彈的有光圈和音名
 * - 按住錯的鍵：那個音的位置出現紅色的幽靈符頭「D4 ✕」，放開就消失
 * - 彈完這一組：換下一組，彈過的符頭留淡綠
 * 一律無視窗；console.error / pageerror 一律判失敗。
 */
import { expect, test, midiFixture, mockPianoApi, startAsPiano, TWO_HANDS } from './piano-helpers';
import type { Locator, Page } from '@playwright/test';

const key = (page: Page, pitch: number) =>
  page.getByRole('group', { name: /鋼琴鍵盤/ }).getByRole('button', { name: new RegExp(`^MIDI ${pitch}(\\D|$)`) });
const bar = (page: Page) => page.getByRole('group', { name: '跟彈練習' });
const feedback = (page: Page) => page.locator('.staff .staff-feedback');
const pending = (page: Page) => feedback(page).locator('.staff-pending');

/** 元素在畫面上的中心 y */
const centerY = (loc: Locator) => loc.evaluate((el) => {
  const r = el.getBoundingClientRect();
  return r.top + r.height / 2;
});

/** 按住螢幕鍵盤的某個鍵（點白鍵的下半部，不會碰到黑鍵） */
async function holdKey(page: Page, pitch: number) {
  await key(page, pitch).scrollIntoViewIfNeeded();
  const box = (await key(page, pitch).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.85);
  await page.mouse.down();
}

test.use({ viewport: { width: 1280, height: 900 } });

test('五線譜跟彈回饋：彈一半的和弦逐個符頭變綠、錯音畫紅色幽靈符頭、彈完換下一組', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.addInitScript(() => localStorage.setItem('yt2midi.theme', 'dark'));
  await page.goto('/midi');
  await expect(page.locator('.song-stage .midi-info .count')).toContainText('歡樂頌');
  await page.getByRole('button', { name: '換一首' }).click();
  await page.locator('#midi-panel-file .dropzone input[type=file]').setInputFiles({ name: TWO_HANDS.name, mimeType: 'audio/midi', buffer: midiFixture() });
  await expect(page.locator('.song-stage .midi-info .count')).toHaveText(TWO_HANDS.title);
  await page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('雙手').check();
  await page.getByRole('group', { name: '顯示方式（可以多選）' }).getByLabel('五線譜').check();
  await expect(page.locator('.staff-svg svg').first()).toBeVisible();

  await page.getByRole('button', { name: '🎯 跟彈練習' }).click();
  await expect(bar(page)).toContainText('1 / 4 組');
  await expect(bar(page).locator('.practice-hint')).toContainText('等你彈：C3 C4', { timeout: 10_000 });

  // 停著等：這一組兩個符頭都有光圈和音名
  await expect(pending(page)).toHaveCount(2);
  await expect(feedback(page).locator('.staff-name')).toHaveText(['C4', 'C3']);
  await expect(page.locator('.staff-svg .vf-notehead.hd-pending')).toHaveCount(2);

  // 彈了一半（C4）：那個符頭變綠，C3 還在等
  await key(page, 60).click();
  await expect(bar(page).locator('.practice-hint')).toContainText('等你彈：C3');
  await expect(pending(page)).toHaveCount(1);
  await expect(pending(page)).toHaveAttribute('data-pitch', '48');
  const hit = page.locator('.staff-svg .vf-notehead.hd-hit');
  await expect(hit).toHaveCount(1);
  await expect.poll(() => hit.locator('path').first().evaluate((el) => getComputedStyle(el).fill)).toBe('rgb(74, 222, 128)');
  const waitingHead = page.locator('.staff-svg .vf-notehead.hd-pending path').first();
  expect(await waitingHead.evaluate((el) => getComputedStyle(el).fill)).not.toBe('rgb(74, 222, 128)');

  // 按住錯的鍵（D4，這一組沒有）：高音譜出現紅色的幽靈符頭，放開就消失
  await holdKey(page, 62);
  const ghost = feedback(page).locator('.staff-ghost[data-pitch="62"]');
  await expect(ghost).toBeVisible();
  await expect(ghost).toHaveAttribute('data-staff', 'treble');
  await expect(ghost).toContainText('D4 ✕');
  const ghostY = await centerY(ghost.locator('ellipse'));
  await page.mouse.up();
  await expect(ghost).toHaveCount(0);
  // 錯音不會清掉已經彈對的音
  await expect(hit).toHaveCount(1);

  // 彈完這一組：換到下一組（D4），剛剛那兩個符頭變成彈過
  await key(page, 48).click();
  await expect(bar(page)).toContainText('2 / 4 組');
  await expect(bar(page).locator('.practice-hint')).toContainText('等你彈：D4', { timeout: 10_000 });
  await expect(pending(page)).toHaveCount(1);
  await expect(pending(page)).toHaveAttribute('data-pitch', '62');
  // 幽靈符頭畫在 D4 該在的高度：跟譜上真正的 D4 符頭（現在等你彈）同一個 y
  expect(Math.abs((await centerY(pending(page).locator('.staff-pulse'))) - ghostY)).toBeLessThan(2);
  // C3 還在響（綠），C4 已經過了：留淡綠
  await expect(page.locator('.staff-svg .vf-notehead.hd-played')).toHaveCount(2);
  const trace = page.locator('.staff-svg .past .vf-notehead.hd-played path').first();
  await expect.poll(() => trace.evaluate((el) => getComputedStyle(el).fill)).toBe('rgba(74, 222, 128, 0.5)');
  await expect(page.locator('.staff-svg .vf-notehead.hd-hit')).toHaveCount(0);
});

/** 打開 TWO_HANDS、五線譜、雙手跟彈，停在第 1 組等你彈 */
async function openTwoHands(page: Page, init?: () => void) {
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.addInitScript(() => localStorage.setItem('yt2midi.theme', 'dark'));
  if (init) await page.addInitScript(init);
  await page.goto('/midi');
  await expect(page.locator('.song-stage .midi-info .count')).toContainText('歡樂頌');
  await page.getByRole('button', { name: '換一首' }).click();
  await page.locator('#midi-panel-file .dropzone input[type=file]').setInputFiles({ name: TWO_HANDS.name, mimeType: 'audio/midi', buffer: midiFixture() });
  await expect(page.locator('.song-stage .midi-info .count')).toHaveText(TWO_HANDS.title);
  await page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('雙手').check();
  await page.getByRole('group', { name: '顯示方式（可以多選）' }).getByLabel('五線譜').check();
  await expect(page.locator('.staff-svg svg').first()).toBeVisible();
  await page.getByRole('button', { name: '🎯 跟彈練習' }).click();
  await expect(bar(page)).toContainText('1 / 4 組');
}

test('「音名」選了唱名：譜上的音名、幽靈符頭和「等你彈」都寫 Do Re Mi', async ({ page }) => {
  await openTwoHands(page, () => localStorage.setItem('yt2midi.noteNames', 'solfege'));
  await expect(bar(page).locator('.practice-hint')).toContainText('等你彈：Do3 Do4', { timeout: 10_000 });
  await expect(feedback(page).locator('.staff-name')).toHaveText(['Do4', 'Do3']);
  await holdKey(page, 62);
  await expect(feedback(page).locator('.staff-ghost[data-pitch="62"]')).toContainText('Re4 ✕');
  await page.mouse.up();
  // 換回字母：譜上跟著換
  await page.getByRole('group', { name: '音名', exact: true }).getByRole('button', { name: '字母（C D E）' }).click();
  await expect(feedback(page).locator('.staff-name')).toHaveText(['C4', 'C3']);
  await expect(bar(page).locator('.practice-hint')).toContainText('等你彈：C3 C4');
});

test('彈完一組的光圈畫在符頭上，播放繼續時跟著符頭往左流，不會留在播放線上', async ({ page }) => {
  await openTwoHands(page);
  await expect(bar(page).locator('.practice-hint')).toContainText('等你彈：C3 C4', { timeout: 10_000 });
  await key(page, 60).click();
  // 從彈完這一組之前就開始每一格量：火花、光圈的重心和剛彈完的兩個符頭（hd-played）的 x
  await page.evaluate(() => {
    const w = window as unknown as { __fx: { fxX: number; headX: number; cursorX: number }[]; __fxStop: boolean };
    w.__fx = [];
    w.__fxStop = false;
    const tick = () => {
      if (w.__fxStop) return;
      const cv = document.querySelector<HTMLCanvasElement>('.staff .staff-fx')!;
      const heads = [...document.querySelectorAll('.staff-svg .vf-notehead.hd-played')].map((h) => {
        const b = h.getBoundingClientRect();
        return b.left + b.width / 2;
      });
      if (heads.length) {
        const { data, width, height } = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height);
        let sum = 0;
        let wx = 0;
        for (let y = 0; y < height; y += 2)
          for (let x = 0; x < width; x += 2) {
            const a = data[(y * width + x) * 4 + 3];
            sum += a;
            wx += a * x;
          }
        const box = cv.getBoundingClientRect();
        if (sum > 0)
          w.__fx.push({
            fxX: box.left + (wx / sum) * (box.width / width),
            headX: heads.reduce((a, b) => a + b, 0) / heads.length,
            cursorX: document.querySelector('.staff .staff-cursor')!.getBoundingClientRect().left,
          });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await key(page, 48).click();
  await expect(bar(page)).toContainText('2 / 4 組');
  await page.waitForTimeout(500);
  const frames = await page.evaluate(() => {
    const w = window as unknown as { __fx: { fxX: number; headX: number; cursorX: number }[]; __fxStop: boolean };
    w.__fxStop = true;
    return w.__fx;
  });
  // 播放繼續、譜面往左流了（播放線已經離開那兩個符頭）的那幾格：光圈還在，而且跟著符頭，不留在播放線上
  const moved = frames.filter((f) => f.cursorX - f.headX > 15);
  expect(moved.length, JSON.stringify(frames.slice(0, 5))).toBeGreaterThan(0);
  expect(moved.some((f) => Math.abs(f.fxX - f.headX) < 8), JSON.stringify(moved.slice(0, 5))).toBe(true);
});
