/**
 * TAB 指彈的練習台（/tab）：播放鍵不用捲就在畫面裡、弦把練習台填滿、少用的設定收在一塊面板、
 * 跟彈時鋪滿整個畫面、下一小節是淡藍底、換深淺色會重畫，而且這一頁的 CSS 不影響鋼琴練習頁（/midi）。
 */
import { expect, test, type Page } from '@playwright/test';
import { mockPianoApi, startAsPiano } from './piano-helpers';

const SIZES = [
  { width: 1440, height: 900 },
  { width: 1180, height: 746 },
  { width: 820, height: 1106 },
  { width: 375, height: 812 },
];
const INSTRUMENTS = [
  { id: 'guitar', strings: 6 },
  { id: 'ukulele', strings: 4 },
] as const;

async function openDemo(page: Page, inst: string, prepared = true) {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.addInitScript(
    ([i, ok]) => {
      localStorage.setItem('yt2midi.instrument', i as string);
      if (ok) localStorage.setItem('yt2midi.stringPrepare', JSON.stringify({ [i as string]: { passedAt: 1, tune: 'in' } }));
    },
    [inst, prepared] as const,
  );
  await page.goto('/tab?demo=1');
  await expect(page.locator('.tab-lane canvas')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('prepare-card')).toHaveCount(prepared ? 0 : 1);
}

const play = (page: Page) => page.locator('.player-bar .play');

/** 播放鍵整顆在視窗裡、沒有被別的東西蓋住、頁面沒有捲過 */
async function expectPlayReachable(page: Page) {
  const r = await play(page).evaluate((el) => {
    const b = el.getBoundingClientRect();
    const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
    return { top: b.top, bottom: b.bottom, w: b.width, h: b.height, view: innerHeight, scroll: scrollY, hit: !!top && el.contains(top) };
  });
  expect(r.scroll).toBe(0);
  expect(r.top).toBeGreaterThanOrEqual(0);
  expect(r.bottom).toBeLessThanOrEqual(r.view);
  expect(Math.min(r.w, r.h)).toBeGreaterThanOrEqual(44);
  expect(r.hit).toBe(true);
}

/** 弦的位置：跑道把每一根弦的 y 寫在 data-line-top（1 弦）、data-line-gap（弦距） */
async function lines(page: Page) {
  return page.locator('.tab-lane').evaluate((el) => {
    const c = el.querySelector('canvas')!.getBoundingClientRect();
    const d = (el as HTMLElement).dataset;
    return { n: Number(d.strings), top: Number(d.lineTop), gap: Number(d.lineGap), left: c.left, w: c.width, h: c.height, view: innerWidth };
  });
}

for (const inst of INSTRUMENTS) {
  for (const size of SIZES) {
    test(`${inst.id} ${size.width}×${size.height}：播放鍵不用捲就按得到，跟彈時 ${inst.strings} 根弦填滿練習台`, async ({ page }) => {
      await page.setViewportSize(size);
      await openDemo(page, inst.id);
      await expectPlayReachable(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

      await page.getByTestId('tab-start').click();
      await expect(page.locator('.practice-bar')).toBeVisible();
      await expect.poll(async () => (await lines(page)).w).toBe(size.width);
      const l = await lines(page);
      expect(l.n).toBe(inst.strings);
      expect(l.left).toBe(0);
      // 第一根到最後一根弦佔滿跑道：上下剩下的不到一個弦距加固定留白
      expect(l.top).toBeLessThan(l.gap / 2 + 40);
      expect(l.h - (l.top + l.gap * (l.n - 1))).toBeLessThan(l.gap / 2 + 40);
      // 跑道是畫面上最大的一塊
      expect(l.h).toBeGreaterThan(size.height * 0.3);
      await expectPlayReachable(page);
    });
  }

  test(`${inst.id}：第一次來、準備卡開著時播放鍵也不用捲`, async ({ page }) => {
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await openDemo(page, inst.id, false);
      await expectPlayReachable(page);
    }
  });
}

test('少用的設定平常收著，按「更多設定」全部都在', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDemo(page, 'guitar');
  const btn = page.getByTestId('tab-tools');
  const rare = [
    page.getByRole('button', { name: '設 A 點' }).or(page.locator('.loop-marks button').first()).first(),
    page.locator('.semi-step'),
    page.locator('.preview > .view-bar > .toggle-group'),
    page.locator('.stage-controls.fall-speed'),
    page.locator('.stage-step[aria-label="譜面大小"]'),
    page.getByRole('button', { name: '滿版' }),
  ];
  await expect(btn).toHaveAttribute('aria-expanded', 'false');
  for (const l of rare) await expect(l).toBeHidden();
  const closed = await page.locator('.tab-stage :is(button, input, select, a):visible').count();
  expect(closed).toBeLessThanOrEqual(24);
  // 常用的一直都在
  await expect(page.locator('.stage-step[aria-label="播放速度"]')).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: '跟彈模式' })).toBeVisible();

  await btn.click();
  await expect(btn).toHaveAttribute('aria-expanded', 'true');
  for (const l of rare) await expect(l).toBeVisible();
  await btn.click();
  for (const l of rare) await expect(l).toBeHidden();
});

test('跟彈時鋪滿整個畫面、頁面不能捲；結束後回到頁面', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 746 });
  await openDemo(page, 'guitar');
  await page.getByTestId('tab-start').click();
  const preview = page.locator('.tab-stage .preview');
  await expect(preview).toHaveCSS('position', 'fixed');
  await expect(preview).toHaveCSS('z-index', '200');
  expect(await preview.boundingBox()).toEqual({ x: 0, y: 0, width: 1180, height: 746 });
  await page.mouse.move(600, 400);
  await page.mouse.wheel(0, 600);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.getByRole('button', { name: '結束練習' }).click();
  await expect(preview).not.toHaveCSS('position', 'fixed');
  await expect(page.locator('html')).not.toHaveCSS('overflow-y', 'hidden');
});

test('跑道：下一小節是淡藍底、用說的寫現在和再來；換深淺色會重畫', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDemo(page, 'guitar');
  await expect(page.getByTestId('tab-lane-say')).toContainText('1 弦空弦');
  await expect(page.getByTestId('tab-lane-say')).toContainText('再來');

  /** 跑道右緣最下面的顏色（沒有弦、沒有字），和 --sc-next 實際的顏色 */
  const wash = () =>
    page.locator('.tab-lane').evaluate((el) => {
      const c = el.querySelector('canvas')!;
      const px = c.getContext('2d')!.getImageData(c.width - 3, c.height - 3, 1, 1).data;
      const probe = document.createElement('i');
      probe.style.color = 'var(--sc-next)';
      el.append(probe);
      const want = getComputedStyle(probe).color.match(/\d+/g)!.slice(0, 3).map(Number);
      probe.remove();
      return Math.max(...want.map((v, i) => Math.abs(v - px[i])));
    });
  await expect.poll(wash).toBeLessThanOrEqual(2);
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  const before = await theme();
  await page.locator('.topbar').getByRole('button', { name: /切換為.*主題/ }).click();
  await expect.poll(theme).not.toBe(before);
  await expect.poll(wash).toBeLessThanOrEqual(2);
});

test('TAB 頁的 CSS 不影響鋼琴練習頁：從 /tab 切過去和直接打開，樣式一模一樣', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockPianoApi(page);
  await startAsPiano(page);
  const PROPS = ['display', 'position', 'width', 'height', 'color', 'backgroundColor', 'borderTopWidth', 'borderTopColor', 'borderRadius', 'fontSize', 'fontFamily', 'padding', 'margin', 'zIndex', 'gridRowStart', 'overflowY', 'boxShadow'];
  const styles = () =>
    page.evaluate((props) => {
      const out: Record<string, string> = {};
      const els = [document.documentElement, document.body, ...document.querySelectorAll('.pf-page, .pf-page *')];
      els.forEach((el, i) => {
        if (el.closest('svg') && el.tagName !== 'svg') return;
        const cs = getComputedStyle(el) as unknown as Record<string, string>;
        out[`${i} ${el.tagName}.${el.getAttribute('class') ?? ''}`] = props.map((p) => cs[p]).join(' | ');
      });
      return out;
    }, PROPS);
  const ready = async () => {
    // 曲庫是空的：先放示範曲。量歌曲頁，試聽的譜和鍵盤都在上面
    await expect(page.getByTestId('continue-song')).toContainText('歡樂頌', { timeout: 20_000 });
    await page.getByRole('button', { name: /練這首/ }).click();
    await expect(page.locator('.pf-song .staff-svg svg').first()).toBeVisible();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(800);
  };

  await page.goto('/midi');
  await ready();
  const fresh = await styles();
  expect(Object.keys(fresh).length).toBeGreaterThan(40);

  await page.goto('/tab');
  await expect(page.getByRole('heading', { level: 1, name: 'TAB 指彈' })).toBeVisible();
  await page.evaluate(() => {
    history.pushState(null, '', '/midi');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page).toHaveURL(/\/midi$/);
  expect(await page.evaluate(() => [...document.styleSheets].some((s) => [...s.cssRules].some((r) => r.cssText.includes('.tab-page'))))).toBe(true);
  await ready();
  expect(await styles()).toEqual(fresh);
});
