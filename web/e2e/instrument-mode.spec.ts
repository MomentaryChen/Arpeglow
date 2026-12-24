/**
 * 樂器模式：沒選過的人看到原本的鋼琴首頁；選了吉他整個網站換成和弦模式（不出現 MIDI），重新整理後還在；換回鋼琴就恢復。
 * 一律透過畫面操作來選，不直接寫 localStorage，才測得到「存起來、重新整理還在」。
 */
import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  // 不需要後端：/api 一律回 503，網站設定拿不到時前端會用內建的預設值
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
});

const nav = (page: Page) => page.getByRole('navigation', { name: '主要功能' });
/** 右上角的樂器切換：每種樂器一格，都直接看得到 */
const switcher = (page: Page) => page.getByRole('banner').getByRole('menubar', { name: '樂器' });
const segment = (page: Page, name: string) => switcher(page).getByRole('menuitemradio', { name, exact: true });
/** 放不下三格時才出現的選單按鈕 */
const instrumentButton = (page: Page) => page.getByRole('button', { name: /^樂器：/ });

/** 三格都在，而且只有目前的樂器是選取的 */
async function expectCurrent(page: Page, current: string) {
  await expect(switcher(page).getByRole('menuitemradio')).toHaveText(['鋼琴', '吉他', '烏克麗麗']);
  for (const name of ['鋼琴', '吉他', '烏克麗麗']) await expect(segment(page, name)).toHaveAttribute('aria-checked', String(name === current));
}

async function expectNoMidi(page: Page) {
  await expect(page.locator('body')).not.toContainText('MIDI');
  expect(await page.title()).not.toContain('MIDI');
}

/** 鋼琴：練習、找曲子（導覽列第二個，跟吉他、烏克麗麗的「找譜」同一個位置）、練習紀錄、音檔轉 MIDI */
async function expectPianoNav(page: Page) {
  const links = nav(page).getByRole('link');
  await expect(links.nth(0)).toHaveText('練習');
  await expect(links.nth(1)).toHaveText('找曲子');
  await expect(nav(page).getByRole('link', { name: '找曲子' })).toHaveAttribute('href', '/find');
  await expect(nav(page).getByRole('link', { name: '音檔轉 MIDI' })).toHaveAttribute('href', '/transcribe');
  await expect(nav(page).getByText('取得曲子')).toHaveCount(0);
}

async function expectChordNav(page: Page) {
  await expect(nav(page).getByRole('link').nth(1)).toHaveText('找譜');
  await expect(nav(page).getByRole('link', { name: '練習', exact: true })).toHaveAttribute('href', '/chords');
  await expect(nav(page).getByRole('link', { name: '調音器' })).toHaveAttribute('href', '/tuner');
  await expect(nav(page).getByRole('link', { name: '紀錄', exact: true })).toHaveAttribute('href', '/practice');
  // TAB 指彈在「練習」裡面，不另外放導覽列項目
  await expect(nav(page).getByRole('link', { name: /TAB/ })).toHaveCount(0);
  await expect(nav(page).getByText('取得曲子')).toHaveCount(0);
}

test('沒選過：看到原本的鋼琴首頁，加上「你彈什麼？」', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: /打開琴，\s*跟著彈/ })).toBeVisible();
  await expectCurrent(page, '鋼琴');
  await expect(nav(page).getByRole('link', { name: '練習', exact: true })).toHaveAttribute('href', '/midi');
  await expect(nav(page).getByRole('link', { name: '練習紀錄' })).toBeVisible();
  await expectPianoNav(page);
  await expect(page.getByText('用歌名找 MIDI')).toBeVisible();
  await expect(page.getByRole('heading', { name: '你彈什麼？' })).toBeVisible();
  await expect(page.locator('.app')).toHaveAttribute('data-mode', 'notes');
});

test('「先不用」：留在鋼琴，問題不再出現', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '先不用' }).click();
  await expect(page.getByRole('heading', { name: '你彈什麼？' })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: /打開琴/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: /打開琴/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: '你彈什麼？' })).toHaveCount(0);
});

test('選吉他：導覽列與首頁換成和弦模式，沒有任何 MIDI，重新整理後還在', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '吉他' }).click();

  await expect(page.getByRole('heading', { level: 1, name: /拿起吉他，\s*跟著刷/ })).toBeVisible();
  await expectCurrent(page, '吉他');
  await expect(page.locator('.app')).toHaveAttribute('data-mode', 'chords');
  await expectChordNav(page);
  await expect(page.getByRole('img', { name: /吉他 C 和弦/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /吉他 F 和弦/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /吉他 G 和弦/ })).toBeVisible();
  await expect(page.locator('main').getByRole('link', { name: '開始練習', exact: true })).toHaveAttribute('href', '/chords');
  await expect(page.locator('main').getByRole('link', { name: '開始練習', exact: true })).toHaveClass(/primary/);
  await expect(page.getByRole('link', { name: '開始練示範曲〈小星星〉' })).toHaveAttribute('href', '/chords/play?demo=twinkle');
  await expect(page.getByRole('link', { name: '先調音' })).toHaveAttribute('href', '/tuner');
  // 練習頁已經有的入口（和弦跟彈、我的和弦譜、TAB 指彈）不在首頁再放一次卡片
  await expect(page.getByRole('heading', { level: 2, name: 'TAB 指彈' })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2, name: '找譜' })).toBeVisible();
  await expect(page.getByRole('link', { name: '去找譜 →' })).toHaveAttribute('href', '/chords/find');
  await expect(page.getByText('製作中')).toHaveCount(0);
  await expect(page.getByRole('link', { name: '調音器' }).first()).toHaveAttribute('href', '/tuner');
  await expect(page.getByRole('search')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '你彈什麼？' })).toHaveCount(0);
  await expectNoMidi(page);

  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: /拿起吉他/ })).toBeVisible();
  await expectChordNav(page);
  await expectNoMidi(page);

  // 練習連到 /chords 的和弦練習入口，也沒有 MIDI、也沒有找 MIDI 的搜尋框
  await nav(page).getByRole('link', { name: '練習', exact: true }).click();
  await expect(page).toHaveURL(/\/chords$/);
  await expect(page.getByRole('heading', { level: 1, name: '練習', exact: true })).toBeVisible();
  await expect(page.getByRole('search')).toHaveCount(0);
  await expectNoMidi(page);
});

test('右上角的樂器切換：鍵盤可操作，換成烏克麗麗再換回鋼琴', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '吉他' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /拿起吉他/ })).toBeVisible();

  // Tab 只停在目前的樂器；左右鍵移動焦點，還不切換；頭尾相接
  await expect(segment(page, '吉他')).toHaveAttribute('tabindex', '0');
  await expect(segment(page, '鋼琴')).toHaveAttribute('tabindex', '-1');
  await segment(page, '吉他').focus();
  await page.keyboard.press('ArrowRight');
  await expect(segment(page, '烏克麗麗')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(segment(page, '鋼琴')).toBeFocused();
  await page.keyboard.press('End');
  await expect(segment(page, '烏克麗麗')).toBeFocused();
  await expectCurrent(page, '吉他');

  // 按 Enter 才換，焦點留在這一格
  await page.keyboard.press('Enter');
  await expectCurrent(page, '烏克麗麗');
  await expect(segment(page, '烏克麗麗')).toBeFocused();
  await expect(page.getByRole('heading', { level: 1, name: /拿起烏克麗麗，\s*邊彈邊唱/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /烏克麗麗 C 和弦/ })).toBeVisible();
  // 烏克麗麗：主要按鈕直接開示範曲，TAB 指彈只在下面提一行
  await expect(page.getByRole('link', { name: '開始練示範曲〈小星星〉' })).toHaveClass(/primary/);
  await expect(page.getByRole('link', { name: '試試 TAB 指彈 →' })).toHaveAttribute('href', '/tab?demo=1');
  await expectNoMidi(page);

  // 換回鋼琴：原本的首頁回來了，不再問「你彈什麼？」
  await segment(page, '鋼琴').click();
  await expect(page.getByRole('heading', { level: 1, name: /打開琴，\s*跟著彈/ })).toBeVisible();
  await expect(nav(page).getByRole('link', { name: '練習', exact: true })).toHaveAttribute('href', '/midi');
  await expectPianoNav(page);
  await expect(page.getByText('用歌名找 MIDI')).toBeVisible();
  await expect(page.locator('.app')).toHaveAttribute('data-mode', 'notes');
  await expect(page.getByRole('heading', { name: '你彈什麼？' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: /打開琴/ })).toBeVisible();
});

test('在鋼琴專用的頁面換成吉他：回到吉他首頁，不留在 MIDI 頁面', async ({ page }) => {
  await page.goto('/midi');
  await segment(page, '吉他').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: /拿起吉他/ })).toBeVisible();
});

test('在練習紀錄換成吉他：兩種模式都有這一頁，留在 /practice 改看吉他的紀錄', async ({ page }) => {
  await page.goto('/practice');
  await segment(page, '吉他').click();
  await expect(page).toHaveURL(/\/practice$/);
  await expect(page.locator('.string-log')).toHaveAttribute('data-instrument', 'guitar');
  await expect(page.getByRole('complementary', { name: '練習模式提示' })).toHaveCount(0);
});

for (const width of [375, 360]) {
  test(`手機寬度 ${width}px：三格都在右上角、整個在畫面內、至少 44px，各自的顏色不同`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    for (const path of ['/', '/midi', '/practice', '/privacy']) {
      await page.goto(path);
      await expect(switcher(page)).toBeVisible();
      await expect(instrumentButton(page)).toHaveCount(0);
      const colors = new Set<string>();
      for (const item of await switcher(page).getByRole('menuitemradio').all()) {
        const box = (await item.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.y).toBeLessThan(44);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        colors.add(await item.evaluate((e) => getComputedStyle(e, '::after').backgroundColor));
      }
      expect(colors.size).toBe(3);
      // 整組貼著右邊
      const box = (await switcher(page).boundingBox())!;
      expect(width - (box.x + box.width)).toBeLessThan(40);
    }
  });
}

test('放不下三格時改用選單：鍵盤可操作，整個在畫面內，選項至少 44px 高；放寬後回到三格', async ({ page }) => {
  await page.setViewportSize({ width: 220, height: 740 });
  await page.goto('/practice');
  await expect(instrumentButton(page)).toHaveAccessibleName('樂器：鋼琴，切換樂器');
  await expect(switcher(page)).toHaveCount(0);

  // Esc 關閉並回到按鈕
  await instrumentButton(page).click();
  const menu = page.getByRole('menu', { name: '選擇樂器' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('group', { name: '鍵盤' })).toBeVisible();
  await expect(menu.getByRole('group', { name: '撥弦' })).toBeVisible();
  await expect(menu.getByRole('menuitemradio', { name: '鋼琴' })).toHaveAttribute('aria-checked', 'true');
  await expect(menu.getByRole('menuitemradio', { name: '鋼琴' })).toBeFocused();
  const box = (await menu.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(220);
  for (const item of await menu.getByRole('menuitemradio').all()) {
    expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(instrumentButton(page)).toBeFocused();

  // 點選單外面就關閉
  await instrumentButton(page).click();
  await page.mouse.click(110, 600);
  await expect(menu).toHaveCount(0);

  // 下鍵打開，移到吉他按 Enter
  await instrumentButton(page).focus();
  await page.keyboard.press('ArrowDown');
  await expect(menu).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitemradio', { name: '吉他' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.app')).toHaveAttribute('data-instrument', 'guitar');
  await expect(instrumentButton(page)).toHaveAccessibleName('樂器：吉他，切換樂器');

  await page.setViewportSize({ width: 375, height: 740 });
  await expectCurrent(page, '吉他');
  await expect(instrumentButton(page)).toHaveCount(0);
});
