/**
 * 整頁練習的譜：左右拖一段就循環那幾小節（StaffLoopOverlay.tsx）。內建示範曲「歡樂頌」8 小節、4/4。
 * 觸控用 CDP 的 Input.dispatchTouchEvent：Playwright 的 tap 拖不動，合成的 PointerEvent 又不會經過 touch-action。
 */
import type { CDPSession, Page } from '@playwright/test';
import { expect, learnButton, midiFixture, mockPianoApi, startAsPiano, test, testButton, wavFixture } from './piano-helpers';

const title = (page: Page) => page.locator('.pf-title span');
const band = (page: Page) => page.locator('.staff-loop-band');
const start = (page: Page) => page.getByRole('slider', { name: '循環開始' });
const end = (page: Page) => page.getByRole('slider', { name: '循環結束' });
const clear = (page: Page) => page.getByRole('button', { name: '取消循環', exact: true });

async function openPractice(page: Page) {
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.goto('/midi');
  await page.getByTestId('continue-song').click();
  await expect(page.getByTestId('song-title')).toContainText('歡樂頌');
  await learnButton(page).click();
  await expect(page.locator('.practice-caption')).toContainText('等你彈', { timeout: 10_000 });
  await expect(page.locator('.focus-staff .staff-svg svg')).toBeVisible();
  // 放大倍數、譜的疏密都定下來
  await expect.poll(() => settled(page)).toBe(true);
}

/** 譜排好了、不再捲：隔 150 ms 兩次量到的小節號位置一樣 */
async function settled(page: Page) {
  const at = () => page.evaluate(() => [...document.querySelectorAll('.staff-svg svg > g > text, .staff-svg svg text')].map((t) => Math.round(t.getBoundingClientRect().x)).join());
  const a = await at();
  await page.waitForTimeout(150);
  return a !== '' && a === (await at());
}

/** 第 n 小節（從 1 開始）左邊那條線在畫面上的 x：用譜上真的畫出來的小節號量，不靠程式算的位置 */
async function barLineX(page: Page, n: number) {
  return page.evaluate((bar) => {
    if (bar === 1) return document.querySelector('.staff-cursor')!.getBoundingClientRect().x; // 還沒捲的時候第一拍在播放線上
    const t = [...document.querySelectorAll('.staff-svg svg text')].find((x) => x.textContent === String(bar))!;
    return t.getBoundingClientRect().x;
  }, n);
}
/** 兩行譜中間偏下、沒有把手的高度 */
async function staffY(page: Page) {
  const line = (await page.locator('.staff-lines > div').nth(3).boundingBox())!;
  return line.y;
}
/** 第 n 小節裡面、離左邊那條線 px 的地方 */
const inBar = async (page: Page, n: number, px = 60) => (await barLineX(page, n)) + px;

interface Finger {
  down(x: number, y: number): Promise<void>;
  move(x: number, y: number, steps?: number): Promise<void>;
  up(): Promise<void>;
}
function touchFinger(cdp: CDPSession): Finger {
  let at = { x: 0, y: 0 };
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ ...p, id })) });
  return {
    async down(x, y) {
      at = { x, y };
      await send('touchStart', [at]);
    },
    async move(x, y, steps = 8) {
      const from = at;
      for (let i = 1; i <= steps; i++) {
        at = { x: from.x + ((x - from.x) * i) / steps, y: from.y + ((y - from.y) * i) / steps };
        await send('touchMove', [at]);
      }
    },
    up: () => send('touchEnd', []).then(() => {}),
  };
}
const mouseFinger = (page: Page): Finger => ({
  async down(x, y) {
    await page.mouse.move(x, y);
    await page.mouse.down();
  },
  move: (x, y, steps = 8) => page.mouse.move(x, y, { steps }),
  up: () => page.mouse.up(),
});

async function drag(page: Page, f: Finger, x1: number, x2: number, y: number) {
  await f.down(x1, y);
  await f.move(x2, y);
  await page.waitForTimeout(50);
  await f.up();
}

for (const kind of ['touch', 'mouse'] as const) {
  const viewport = kind === 'touch' ? { width: 1180, height: 746 } : { width: 1440, height: 900 };
  test.describe(`${kind === 'touch' ? '觸控' : '滑鼠'} ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport, hasTouch: kind === 'touch' });
    const finger = async (page: Page) => (kind === 'touch' ? touchFinger(await page.context().newCDPSession(page)) : mouseFinger(page));

    test('拖過兩小節就循環，放大的譜上對到畫面上的那兩小節；音符沒有重畫', async ({ page }) => {
      await openPractice(page);
      const f = await finger(page);
      const zoom = await page.locator('.focus-staff-zoom').evaluate((el) => Number(getComputedStyle(el).zoom));
      expect(zoom).toBeGreaterThan(1.3);
      await page.locator('.staff-svg svg').evaluate((el) => el.setAttribute('data-same', '1'));
      const y = await staffY(page);
      const line2 = await barLineX(page, 2);
      await f.down(await inBar(page, 1), y);
      // 還沒過小節線只有第 1 小節，過了就是兩小節：用畫出來的小節線量
      await f.move(line2 - 14, y);
      await expect(page.locator('.staff-loop-tools output')).toHaveText('第 1 小節');
      await f.move(line2 + 10, y);
      await expect(page.locator('.staff-loop-tools output')).toHaveText('第 1–2 小節');
      await expect(title(page)).not.toContainText('循環'); // 放開才算
      await f.up();
      await expect(title(page)).toContainText('循環第 1–2 小節');
      await expect(start(page)).toHaveAttribute('aria-valuetext', '第 1 小節');
      await expect(end(page)).toHaveAttribute('aria-valuetext', '第 2 小節');
      await expect(page.locator('.staff-svg svg')).toHaveAttribute('data-same', '1');

      // 底色從第一拍前面畫到第 3 小節的小節線
      const b = (await band(page).boundingBox())!;
      expect(b.x).toBeLessThan(await barLineX(page, 1));
      expect(Math.abs(b.x + b.width - (await barLineX(page, 3)))).toBeLessThan(8);
      // 畫面上夠大
      for (const h of [start(page), clear(page)]) {
        const r = (await h.boundingBox())!;
        expect(r.width).toBeGreaterThanOrEqual(43.9);
        expect(r.height).toBeGreaterThanOrEqual(43.9);
        expect(r.height).toBeLessThan(60);
      }
      // 取消
      await clear(page).click();
      await expect(title(page)).not.toContainText('循環');
      await expect(band(page)).toHaveCount(0);
      await expect(page.locator('.pf-where')).toContainText(/第 1 \//); // 沒有順便跳走
    });

    test('往左拖一樣；播放線不在範圍裡就跳到開頭；點一下還是跳到那裡', async ({ page }) => {
      await openPractice(page);
      const f = await finger(page);
      const y = await staffY(page);
      // 點第 2 小節的第一個音
      const x2 = await inBar(page, 2, 30);
      await f.down(x2, y);
      await f.up();
      await expect(page.locator('.pf-where')).toContainText(/第 2 \//);
      await expect(band(page)).toHaveCount(0);
      await expect.poll(() => settled(page)).toBe(true);
      await drag(page, f, await inBar(page, 3), (await barLineX(page, 3)) - 30, y);
      await expect(title(page)).toContainText('循環第 2–3 小節');
      await expect(page.locator('.pf-where')).toContainText(/第 2 \//);
      await clear(page).click();
      await expect.poll(() => settled(page)).toBe(true);
      await drag(page, f, await inBar(page, 3, 90), await inBar(page, 3, 30), y);
      await expect(title(page)).toContainText('循環第 3 小節');
      await expect(page.locator('.pf-where')).toContainText(/第 3 \//);
    });

    test('拖到右邊緣停著，譜會捲，選得到看不到的小節；放開後譜回到播放線', async ({ page }) => {
      await openPractice(page);
      const f = await finger(page);
      const y = await staffY(page);
      const scroll = () => page.locator('.staff-view .roll-scroll').evaluate((el) => el.scrollLeft);
      const before = await scroll();
      await f.down(await inBar(page, 1), y);
      const view = (await page.locator('.staff-view').boundingBox())!;
      await f.move(view.x + view.width - 6, y);
      await expect(page.locator('.staff-loop-tools output')).toHaveText('第 1–4 小節', { timeout: 8000 });
      await f.up();
      await expect(title(page)).toContainText(/循環第 1–[45] 小節/);
      await expect.poll(async () => Math.abs((await scroll()) - before)).toBeLessThan(2);
    });

    test('拖把手改一頭；暫停時也可以拖', async ({ page }) => {
      await openPractice(page);
      const f = await finger(page);
      await page.getByRole('button', { name: '暫停練習' }).click();
      await expect(page.getByRole('region', { name: '暫停' })).toBeVisible();
      await expect.poll(() => settled(page)).toBe(true);
      const y = await staffY(page);
      await drag(page, f, await inBar(page, 1), await inBar(page, 2, 30), y);
      await expect(title(page)).toContainText('循環第 1–2 小節');
      await expect(page.getByRole('region', { name: '暫停' })).toBeVisible();
      await page.locator('.staff-view .roll-scroll').evaluate((el) => (el.scrollLeft += 200));
      const h = (await end(page).boundingBox())!;
      const cx = h.x + h.width / 2;
      const cy = h.y + h.height / 2;
      expect(cx).toBeLessThan(viewport.width - 20);
      await drag(page, f, cx, (await barLineX(page, 2)) + 10, cy);
      await expect(title(page)).toContainText('循環第 1 小節');
    });
  });
}

test.describe('鍵盤與取消', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('方向鍵一次移一小節，最少留一小節；Esc 放棄拖到一半的，不會結束或暫停練習', async ({ page }) => {
    await openPractice(page);
    const y = await staffY(page);
    await drag(page, mouseFinger(page), await inBar(page, 1), await inBar(page, 2, 30), y);
    await expect(title(page)).toContainText('循環第 1–2 小節');
    await end(page).focus();
    await page.keyboard.press('ArrowRight');
    await expect(title(page)).toContainText('循環第 1–3 小節');
    await expect(end(page)).toHaveAttribute('aria-valuetext', '第 3 小節');
    await expect(end(page)).toBeInViewport();
    await page.keyboard.press('End');
    await expect(title(page)).toContainText('循環第 1–8 小節');
    await expect(end(page)).toBeInViewport();
    await page.keyboard.press('ArrowRight');
    await expect(title(page)).toContainText('循環第 1–8 小節');
    await start(page).focus();
    for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowRight');
    await expect(title(page)).toContainText('循環第 8 小節');
    await expect(page.locator('.pf-where')).toContainText(/第 8 \//);
    await page.keyboard.press('ArrowLeft');
    await expect(title(page)).toContainText('循環第 7–8 小節');
    await page.keyboard.press('Home');
    await expect(title(page)).toContainText('循環第 1–8 小節');
    await clear(page).press('Enter');
    await expect(title(page)).not.toContainText('循環');

    await page.locator('.staff-view .roll-scroll').evaluate((el) => (el.scrollLeft = 0));
    await expect.poll(() => settled(page)).toBe(true);
    const where = await page.locator('.pf-where').innerText();
    const x = await inBar(page, 2, 40);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 200, y, { steps: 5 });
    await expect(band(page)).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(band(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(title(page)).not.toContainText('循環');
    expect(await page.locator('.pf-where').innerText()).toBe(where); // 放開那一下也不當成點譜面
    await expect(page.getByTestId('practice-stage')).toBeVisible();
    await expect(page.getByRole('region', { name: '暫停' })).toHaveCount(0);
  });

  test('滾輪可以往前看譜', async ({ page }) => {
    await openPractice(page);
    const scroller = page.locator('.staff-view .roll-scroll');
    await page.mouse.move(await inBar(page, 1), await staffY(page));
    await page.mouse.wheel(0, 300);
    await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(80);
    await expect(band(page)).toHaveCount(0);
  });
});

test.describe('考（節奏）：譜一直往左流', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('手指停著不動，選的開頭還是第 1 小節，結尾跟著流過來的譜', async ({ page }) => {
    await mockPianoApi(page);
    await startAsPiano(page);
    await page.goto('/midi');
    await page.getByTestId('continue-song').click();
    await testButton(page).click();
    const scroller = page.locator('.staff-view .roll-scroll');
    await expect.poll(() => scroller.evaluate((el) => el.scrollLeft), { timeout: 15_000 }).toBeGreaterThan(5);
    const y = await staffY(page);
    const c = (await page.locator('.staff-cursor').boundingBox())!;
    await page.mouse.move(c.x + 20, y);
    await page.mouse.down();
    await page.mouse.move(c.x + 60, y, { steps: 3 });
    const label = page.locator('.staff-loop-tools output');
    await expect(label).toHaveText('第 1 小節');
    await expect(label).toHaveText('第 1–2 小節', { timeout: 6000 });
    await page.mouse.up();
    await expect(title(page)).toContainText('循環第 1–2 小節');
    // 播放沒有停、也沒有跳走
    const at = await scroller.evaluate((el) => el.scrollLeft);
    await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).not.toBe(at);
  });
});

test.describe('觸控的其他手勢', () => {
  test.use({ viewport: { width: 1180, height: 746 }, hasTouch: true });

  test('兩指左右滑是看譜，不選；系統搶走手指（touchcancel）也不選', async ({ page }) => {
    await openPractice(page);
    const cdp = await page.context().newCDPSession(page);
    const scroller = page.locator('.staff-view .roll-scroll');
    const y = await staffY(page);
    const two = (x: number) => [{ x, y, id: 0 }, { x: x + 120, y: y + 40, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [two(800)[0]] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: two(800) });
    for (let x = 780; x >= 500; x -= 20) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: two(x) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    // 手指移 300 px，譜在畫面上也移大約 300 px
    const zoom = await page.locator('.focus-staff-zoom').evaluate((el) => Number(getComputedStyle(el).zoom));
    const moved = (await scroller.evaluate((el) => el.scrollLeft)) * zoom;
    expect(moved).toBeGreaterThan(240);
    expect(moved).toBeLessThan(330);
    await expect(band(page)).toHaveCount(0);
    await expect(title(page)).not.toContainText('循環');

    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 500, y }] });
    for (let x = 520; x <= 700; x += 20) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    await expect(band(page)).toHaveCount(1);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await expect(band(page)).toHaveCount(0);
    await expect(title(page)).not.toContainText('循環');
  });
});

/** 沒給 onLoop 的譜：class、樣式、內容都和以前一樣，手指左右滑還是捲譜 */
async function expectPlainStaff(page: Page) {
  const scroller = page.locator('.staff-view .roll-scroll');
  await expect(page.locator('.staff-svg svg').first()).toBeVisible();
  const look = await scroller.evaluate((el) => ({ cls: el.className, style: el.getAttribute('style'), touch: getComputedStyle(el).touchAction, kids: [...el.firstElementChild!.children].map((k) => k.getAttribute('class')) }));
  expect(look).toEqual({ cls: 'roll-scroll', style: null, touch: 'auto', kids: ['staff-svg', 'staff-hit'] });
  await scroller.scrollIntoViewIfNeeded();
  const r = (await scroller.boundingBox())!;
  const f = touchFinger(await page.context().newCDPSession(page));
  const y = r.y + r.height / 2;
  await f.down(r.x + r.width - 60, y);
  await f.move(r.x + r.width - 360, y, 15);
  await f.up();
  await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(100);
  await expect(page.locator('.staff-loop-band, .staff-loop-handle, .staff-loop-tools')).toHaveCount(0);
}

test.describe('其他頁的譜不變', () => {
  test.use({ viewport: { width: 1180, height: 746 }, hasTouch: true });

  test('歌曲頁的預覽', async ({ page }) => {
    await mockPianoApi(page);
    await startAsPiano(page);
    await page.goto('/midi');
    await page.getByTestId('midi-file').setInputFiles({ name: 'two-hands.mid', mimeType: 'audio/midi', buffer: midiFixture() });
    await expect(page.getByTestId('song-title')).toHaveText('two-hands');
    await expectPlainStaff(page);
  });

  test('轉譜頁（真的跑模型）', { tag: ['@slow', '@model'] }, async ({ page }) => {
    test.slow();
    await mockPianoApi(page);
    await startAsPiano(page);
    await page.addInitScript(() => localStorage.setItem('yt2midi.previewViews', JSON.stringify(['staff'])));
    await page.goto('/transcribe');
    await page.locator('input[type=file]').first().setInputFiles({ name: 'a4.wav', mimeType: 'audio/wav', buffer: wavFixture(12) });
    await expect(page.locator('.staff-view')).toBeVisible({ timeout: 60_000 });
    await expectPlainStaff(page);
  });
});
