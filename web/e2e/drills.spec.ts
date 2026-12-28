/**
 * 小練習（/drills）：認音用假琴（?midimock）與螢幕鍵盤作答、用鍵盤打拍子、每種樂器有自己的練習、手機不會橫向捲動。
 * ?drillquick（只有開發模式）把一輪縮短：認音 5 題；打拍子一題、拍一遍、120 BPM，真實時間約 6 秒。
 */
import { devices, type Page } from '@playwright/test';
import { expect, sendMock, test } from './piano-helpers';

test.beforeEach(async ({ page, consoleGuard }) => {
  consoleGuard.allow(/Failed to load resource/);
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
});

async function startAs(page: Page, instrument: string) {
  await page.addInitScript((id) => {
    if (sessionStorage.getItem('e2e.seeded')) return;
    sessionStorage.setItem('e2e.seeded', '1');
    localStorage.setItem('yt2midi.instrument', id);
  }, instrument);
}

const say = (page: Page) => page.getByTestId('drill-say');
const progress = (page: Page) => page.getByTestId('drill-progress');
const asked = async (page: Page) => Number(await page.getByTestId('note-question').getAttribute('data-pitch'));
const records = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('yt2midi.drills') ?? '{"best":{},"misses":{}}'));
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('鋼琴認音：用 MIDI 琴答完一輪，看錯的音列出來，成績留在這台裝置', async ({ page }) => {
  await startAs(page, 'piano');
  await page.goto('/drills?d=notes&l=treble&midimock&drillquick');
  await page.getByRole('button', { name: '連接鋼琴' }).click();
  await expect(page.locator('.drill-input')).toContainText('模擬鋼琴');
  await page.getByTestId('drill-start').click();
  const play = async (pitch: number) => {
    await sendMock(page, [0x90, pitch, 90]);
    await sendMock(page, [0x80, pitch, 0]);
  };
  // 第一題故意按錯：說出按到什麼、答案是什麼，要按到對的才會往下
  await expect(progress(page)).toHaveText('第 1 / 5 題');
  const first = await asked(page);
  await play(first === 60 ? 62 : 60);
  await expect(say(page)).toHaveAttribute('data-kind', 'wrong');
  await expect(say(page)).toContainText(`你按的是 ${first === 60 ? 'D4' : 'C4'}`);
  await play(first);
  for (let n = 2; n <= 5; n++) {
    await expect(progress(page)).toHaveText(`第 ${n} / 5 題`);
    await play(await asked(page));
    await expect(say(page)).toHaveAttribute('data-kind', 'right');
  }
  await expect(page.getByTestId('drill-score')).toHaveText('80');
  await expect(page.locator('.drill-missed li')).toHaveCount(1);
  const saved = await records(page);
  expect(saved.best['piano/notes/treble/device'].score).toBe(80);

  await page.getByRole('link', { name: '換一個練習' }).click();
  await expect(page.getByTestId('drills-notes').getByRole('listitem').first()).toContainText('最佳 80 分');
});

test('鋼琴認音：螢幕鍵盤可以作答，電腦鍵盤自動換到彈得到的八度', async ({ page }) => {
  await startAs(page, 'piano');
  await page.goto('/drills');
  await page.getByRole('link', { name: /低音譜 C3 到 C4/ }).click();
  await expect(page).toHaveURL(/d=notes&l=bass/);
  await page.getByTestId('drill-start').click();
  await expect(progress(page)).toHaveText('第 1 / 20 題');
  await page.getByRole('button', { name: new RegExp(`^MIDI ${await asked(page)}(，|$)`) }).click();
  await expect(say(page)).toHaveAttribute('data-kind', 'right');
  await expect(progress(page)).toHaveText('第 2 / 20 題');
  // 琴鍵上標的字母就是要按的鍵
  const label = page.getByRole('button', { name: new RegExp(`^MIDI ${await asked(page)}，電腦鍵盤`) }).locator('.kbd-hint');
  await page.keyboard.press((await label.textContent())!);
  await expect(say(page)).toHaveAttribute('data-kind', 'right');
  await expect(progress(page)).toHaveText('第 3 / 20 題');
  // 瀏覽器的上一頁回到清單
  await page.goBack();
  await expect(page.getByTestId('drills-home')).toBeVisible();
});

/** 照題目在對的時間按空白鍵；skip = 第幾下故意不拍 */
async function tapAlong(page: Page, skip: number) {
  await expect.poll(() => page.evaluate(() => '__tapDrill' in window)).toBe(true);
  return page.evaluate((s) => {
    const at = (window as unknown as { __tapDrill: { hitsPerf(): number[] } }).__tapDrill.hitsPerf();
    at.forEach((t, i) => {
      if (i !== s) setTimeout(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' })), t - performance.now());
    });
    return at.length;
  }, skip);
}

for (const [instrument, level] of [
  ['piano', 'quarters'],
  ['ukulele', 'syncopation'],
] as const) {
  test(`打拍子（${instrument}）：空白鍵跟著拍，漏掉的一下判漏掉，結果存起來`, async ({ page }) => {
    await startAs(page, instrument);
    await page.goto(`/drills?d=tap&l=${level}&drillquick`);
    await expect(page.getByTestId('tap-pattern')).toBeVisible();
    // 焦點不在按鈕上時，空白鍵就是開始
    await expect(page.getByTestId('drill-start')).toBeVisible();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('tap-pad')).toBeVisible();
    const total = await tapAlong(page, 1);
    await expect(page.getByTestId('tap-next')).toBeVisible({ timeout: 15_000 });
    await expect(say(page)).toContainText('漏掉 1');
    await expect(page.locator('.tap-marks [data-v]')).toHaveCount(total);
    await expect(page.locator('.tap-marks [data-v="missed"]')).toHaveCount(1);
    await page.getByTestId('tap-next').click();
    await expect(page.getByTestId('drill-result')).toBeVisible();
    const saved = await records(page);
    expect(Object.keys(saved.best)).toEqual([`${instrument}/tap/${level}`]);
  });
}

test('吉他指板找音：點錯說出點到什麼，點對往下一題', async ({ page }) => {
  await startAs(page, 'guitar');
  await page.goto('/drills?d=frets&l=roots');
  await page.getByTestId('drill-start').click();
  const q = page.getByTestId('fret-question');
  const cell = (n: number, f: number) => page.getByRole('button', { name: `第 ${n} 弦，${f === 0 ? '空弦' : `第 ${f} 格`}`, exact: true });
  const [string, fret] = [6 - Number(await q.getAttribute('data-string')), Number(await q.getAttribute('data-fret'))];
  expect([5, 6]).toContain(string);
  // 同一個音名在別根弦上也不算
  await cell(1, fret).click();
  await expect(say(page)).toContainText('你點的是 第 1 弦');
  await cell(string, fret).click();
  await expect(say(page)).toHaveAttribute('data-kind', 'fixed');
  await expect(progress(page)).toHaveText('第 2 / 20 題');
});

const OWN = [
  { id: 'piano', title: '鋼琴', drills: ['認音', '打拍子'], entry: '/', link: '小練習' },
  { id: 'guitar', title: '吉他', drills: ['刷弦拍子', '指板找音'], entry: '/chords', link: '選一個練習' },
  { id: 'ukulele', title: '烏克麗麗', drills: ['刷法拍子', '四根弦找音'], entry: '/chords', link: '選一個練習' },
];

for (const inst of OWN) {
  test(`${inst.title}：從入口進小練習，看到自己的練習，沒有模式提示`, async ({ page }) => {
    await startAs(page, inst.id);
    await page.goto(inst.entry);
    await page.getByRole('main').getByRole('link', { name: inst.link, exact: true }).click();
    await expect(page).toHaveURL(/\/drills$/);
    await expect(page.getByTestId('drills-home').getByRole('heading', { level: 2 })).toHaveText(inst.drills);
    await expect(page.getByRole('complementary', { name: '練習模式提示' })).toHaveCount(0);
  });
}

test('換了樂器：不屬於這個樂器的練習連結顯示清單', async ({ page }) => {
  await startAs(page, 'guitar');
  await page.goto('/drills?d=notes&l=treble');
  await expect(page.getByTestId('drills-home')).toBeVisible();
});

test.describe('手機 360px 直向', () => {
  const { defaultBrowserType: _browser, ...pixel7 } = devices['Pixel 7'];
  test.use({ ...pixel7, viewport: { width: 360, height: 780 } });

  for (const [instrument, paths] of [
    ['piano', ['?d=notes&l=ledger', '?d=tap&l=sixteenths']],
    ['guitar', ['?d=tap&l=sixteenths', '?d=frets&l=open']],
    ['ukulele', ['?d=tap&l=chuck', '?d=frets&l=all']],
  ] as const) {
    test(`${instrument}：清單與練習都不會橫向捲動`, async ({ page }) => {
      await startAs(page, instrument);
      await page.goto('/drills');
      await expect(page.getByTestId('drills-home')).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      for (const p of paths) {
        await page.goto(`/drills${p}`);
        await page.getByTestId('drill-start').tap();
        await expect(page.locator('.note-staff svg, .fret-board, .tap-pad')).toBeVisible();
        expect(await overflow(page), p).toBeLessThanOrEqual(0);
      }
    });
  }

  test('認音：要按的琴鍵已經捲到看得到的地方，點得到', async ({ page }) => {
    await startAs(page, 'piano');
    await page.goto('/drills?d=notes&l=ledger');
    await page.getByTestId('drill-start').tap();
    for (let n = 1; n <= 4; n++) {
      await expect(progress(page)).toHaveText(`第 ${n} / 20 題`);
      const key = page.getByRole('button', { name: new RegExp(`^MIDI ${await asked(page)}(，|$)`) });
      const box = (await key.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(360);
      await key.tap();
      await expect(say(page)).toHaveAttribute('data-kind', 'right');
    }
  });
});
