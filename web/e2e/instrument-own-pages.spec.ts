/**
 * 各樂器有自己的練習頁：鋼琴在 /midi（只練鋼琴，沒有「練習樂器」），吉他、烏克麗麗在 TAB 指彈（/tab，有示範曲與我的曲子）。
 * 以前在 /midi 選過吉他、烏克麗麗的人，/midi 提示一次「搬家了」。一律無視窗，不需要後端。
 */
import { devices, expect, test, type Page } from '@playwright/test';
import ToneMidi from '@tonejs/midi';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
});

/** 第一次載入時設定 localStorage（之後的切換要留著，不能每次載入都蓋掉） */
async function seed(page: Page, values: Record<string, string>) {
  await page.addInitScript((v) => {
    if (sessionStorage.getItem('e2e.seeded')) return;
    sessionStorage.setItem('e2e.seeded', '1');
    for (const [k, val] of Object.entries(v)) localStorage.setItem(k, val);
  }, values);
}

const gate = (page: Page) => page.getByRole('complementary', { name: '練習模式提示' });
const nav = (page: Page) => page.getByRole('navigation', { name: '主要功能' });
const moved = (page: Page) => page.getByRole('region', { name: '練習搬家了' });
const oldKey = (page: Page) => page.evaluate(() => localStorage.getItem('yt2midi.practiceInstrument'));

const STRINGS = [
  { id: 'guitar', label: '吉他', strings: 6 },
  { id: 'ukulele', label: '烏克麗麗', strings: 4 },
] as const;

for (const inst of STRINGS) {
  test(`${inst.label}模式：從「練習」進 TAB 指彈，/tab 先玩示範曲、跟彈練習有 TAB 跑道（${inst.strings} 弦），沒有模式提示`, async ({ page }) => {
    await seed(page, { 'yt2midi.instrument': inst.id });
    await page.goto('/');
    const practiceLink = nav(page).getByRole('link', { name: '練習', exact: true });
    await expect(practiceLink).toHaveAttribute('href', '/chords');
    // TAB 指彈不在導覽列：從練習頁的 TAB 指彈卡片進去，導覽列的「練習」維持使用中
    await expect(nav(page).getByRole('link', { name: /TAB/ })).toHaveCount(0);
    await practiceLink.click();
    await page.getByTestId('practice-path-tab').getByRole('link', { name: '開自己的譜' }).click();
    await expect(page).toHaveURL(/\/tab$/);
    await expect(practiceLink).toHaveClass(/active/);
    await expect(gate(page)).toHaveCount(0);

    // 示範曲在最前面，按一下就能玩
    await page.getByRole('button', { name: '先玩示範曲' }).click();
    await expect(page).toHaveURL(/\/tab\?demo=1$/);
    await expect(page.locator('.song-stage .count')).toHaveText(/歡樂頌/);
    await expect(page.getByRole('radiogroup', { name: '練習方式' }).getByRole('radio', { name: '旋律' })).toBeChecked();
    await expect(page.getByRole('radiogroup', { name: '練習樂器' })).toHaveCount(0);
    await page.getByTestId(/^(prepare-start|tab-start)$/).click();
    const lane = page.locator('.tab-lane');
    await expect(lane).toBeVisible();
    await expect(lane).toHaveClass(new RegExp(inst.id));
    await expect(lane).toHaveAttribute('data-strings', String(inst.strings));
    await expect(page.locator('.practice-hint')).toBeVisible();
    await expect(gate(page)).toHaveCount(0);

    // 重新整理：還是示範曲
    await page.reload();
    await expect(page.locator('.song-stage .count')).toHaveText(/歡樂頌/, { timeout: 20_000 });
    await expect(page.locator('.tab-lane')).toHaveAttribute('data-strings', String(inst.strings));
  });
}

test('鋼琴模式：/midi 沒有「練習樂器」，導覽列沒有 TAB', async ({ page }) => {
  await seed(page, { 'yt2midi.instrument': 'piano' });
  await page.goto('/midi');
  await expect(page.locator('.fall canvas')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('radiogroup', { name: '練習哪隻手' })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: '練習樂器' })).toHaveCount(0);
  await expect(page.locator('.tab-lane')).toHaveCount(0);
  await expect(nav(page).getByRole('link', { name: /TAB/ })).toHaveCount(0);
  await expect(moved(page)).toHaveCount(0);
});

for (const inst of STRINGS) {
  test(`以前在 /midi 選過${inst.label}：提示一次搬家，切換後到 ${inst.label}模式的 /tab，舊設定刪掉`, async ({ page }) => {
    await seed(page, { 'yt2midi.instrument': 'piano', 'yt2midi.practiceInstrument': inst.id });
    await page.goto('/midi');
    await expect(moved(page)).toContainText(`${inst.label}的練習搬到${inst.label}模式了`);
    // 提示只是提示：/midi 照樣是鋼琴
    await expect(page.getByRole('radiogroup', { name: '練習哪隻手' })).toBeVisible({ timeout: 20_000 });
    await moved(page).getByRole('button', { name: `換到${inst.label}模式，去 TAB 指彈` }).click();
    await expect(page).toHaveURL(/\/tab$/);
    await expect(page.locator('.app')).toHaveAttribute('data-instrument', inst.id);
    await expect(page.locator('.app')).toHaveAttribute('data-mode', 'chords');
    await expect(nav(page).getByRole('link', { name: '練習', exact: true })).toHaveClass(/active/);
    await expect(gate(page)).toHaveCount(0);
    expect(await oldKey(page)).toBeNull();

    await page.reload();
    await expect(page.locator('.app')).toHaveAttribute('data-instrument', inst.id);
    expect(await oldKey(page)).toBeNull();
    // 回到 /midi（現在是另一個模式的頁面）：只有模式提示，不再提示搬家
    await page.goto('/midi');
    await expect(gate(page)).toBeVisible();
    await expect(moved(page)).toHaveCount(0);
  });
}

test('搬家提示按「知道了」：留在鋼琴、刪掉舊設定，重新整理不再出現', async ({ page }) => {
  await seed(page, { 'yt2midi.instrument': 'piano', 'yt2midi.practiceInstrument': 'guitar' });
  await page.goto('/midi');
  await expect(moved(page)).toBeVisible();
  await moved(page).getByRole('button', { name: '知道了' }).click();
  await expect(moved(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/midi$/);
  expect(await oldKey(page)).toBeNull();
  await page.reload();
  await expect(page.getByRole('radiogroup', { name: '練習哪隻手' })).toBeVisible({ timeout: 20_000 });
  await expect(moved(page)).toHaveCount(0);
  await expect(page.locator('.app')).toHaveAttribute('data-instrument', 'piano');
});

test('以前選的是鋼琴：不提示搬家', async ({ page }) => {
  await seed(page, { 'yt2midi.instrument': 'piano', 'yt2midi.practiceInstrument': 'piano' });
  await page.goto('/midi');
  await expect(page.getByRole('radiogroup', { name: '練習哪隻手' })).toBeVisible({ timeout: 20_000 });
  await expect(moved(page)).toHaveCount(0);
});

function midiBytes(): Buffer {
  const midi = new ToneMidi.Midi();
  const track = midi.addTrack();
  [60, 62, 64, 65, 67].forEach((p, i) => track.addNote({ midi: p, time: i * 0.5, duration: 0.4 }));
  return Buffer.from(midi.toArray());
}

for (const inst of STRINGS) {
  test(`我的曲子在${inst.label}模式的 /tab 打開，「最近看過」連到 /tab?song=`, async ({ page }) => {
    // 先在鋼琴模式開一個 MIDI 檔：存進我的曲子
    await seed(page, { 'yt2midi.instrument': 'piano' });
    await page.goto('/midi');
    await expect(page.locator('.fall canvas')).toBeVisible({ timeout: 20_000 });
    await page.locator('.song-picker input[type=file][accept^=".mid"]').setInputFiles({ name: 'scale.mid', mimeType: 'audio/midi', buffer: midiBytes() });
    // 存好了（換曲面板收起來了，按鈕在 DOM 裡）
    await expect(page.locator('.my-song[title="開啟 scale.mid"]')).toHaveCount(1);

    // 換到這把琴：/tab 的我的曲子有這首，點了用這把琴練，網址記住
    await page.evaluate((id) => localStorage.setItem('yt2midi.instrument', id), inst.id);
    await page.goto('/tab');
    await page.locator('.my-song[title="開啟 scale.mid"]').click();
    await expect(page).toHaveURL(/\/tab\?song=/);
    await expect(page.locator('.song-stage .count')).toHaveText('scale');
    await expect(page.locator('.tab-lane')).toHaveAttribute('data-strings', String(inst.strings));
    await expect(gate(page)).toHaveCount(0);

    // 首頁的「最近看過」：我的曲子連到 /tab，不是鋼琴的 /midi（站內換頁，不打斷背景的紀錄寫入）
    await page.locator('a.brand').click();
    const recent = page.locator('.recent-viewed');
    await expect(recent.locator('a[href^="/tab?song="]')).toHaveCount(1);
    await expect(recent.locator('a[href^="/midi"]')).toHaveCount(0);
    await recent.locator('a[href^="/tab?song="]').click();
    await expect(page.locator('.song-stage .count')).toHaveText('scale', { timeout: 20_000 });
    await expect(gate(page)).toHaveCount(0);
  });
}

test.describe('手機 360px', () => {
  // 手機模擬（捲軸不佔寬度），跟 layout-overflow 一樣；defaultBrowserType 不能寫在 describe 裡
  const { defaultBrowserType: _browser, ...pixel7 } = devices['Pixel 7'];
  test.use({ ...pixel7, viewport: { width: 360, height: 780 } });

  for (const inst of STRINGS) {
    test(`${inst.label}模式：導覽列（練習、找譜、調音器、紀錄）一行放得下，沒有橫向捲動`, async ({ page }) => {
      await seed(page, { 'yt2midi.instrument': inst.id });
      await page.goto('/tab');
      await expect(page.getByRole('button', { name: '先玩示範曲' })).toBeVisible({ timeout: 20_000 });
      for (const name of ['練習', '找譜', '調音器', '紀錄']) await expect(nav(page).getByRole('link', { name, exact: true })).toBeVisible();
      await expect(nav(page).getByRole('link', { name: '練習', exact: true })).toHaveClass(/active/);
      // 手機的導覽列是兩行。第一行：標誌、樂器切換在同一行，上緣差不到一行的高度
      const spread = await page.evaluate(() => {
        const tops = [...document.querySelectorAll('.topbar-inner > :not(.nav)')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.getBoundingClientRect().top);
        return Math.max(...tops) - Math.min(...tops);
      });
      expect(spread).toBeLessThan(20);
      // 第二行是各頁的連結，全部排在同一行
      const linkTops = await nav(page).getByRole('link').evaluateAll((l) => l.filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.getBoundingClientRect().top));
      expect(new Set(linkTops).size).toBe(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    });
  }
});
