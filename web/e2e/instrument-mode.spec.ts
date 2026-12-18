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
const instrumentButton = (page: Page) => page.getByRole('button', { name: /^樂器：/ });

async function expectNoMidi(page: Page) {
  await expect(page.locator('body')).not.toContainText('MIDI');
  expect(await page.title()).not.toContain('MIDI');
}

/** 鋼琴：練習、找曲子（導覽列第二個，跟吉他、烏克麗麗的「找譜」同一個位置）、練習紀錄、音檔轉 MIDI */
async function expectPianoNav(page: Page) {
  const links = nav(page).getByRole('link');
  await expect(links.nth(0)).toHaveText('練習');
  await expect(links.nth(1)).toHaveText('找曲子');
  await expect(nav(page).getByRole('link', { name: '找曲子' })).toHaveAttribute('href', '/');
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
  await expect(instrumentButton(page)).toHaveAccessibleName('樂器：鋼琴，切換樂器');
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
  await expect(instrumentButton(page)).toHaveAccessibleName('樂器：吉他，切換樂器');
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

test('頂部選單：鍵盤可操作，換成烏克麗麗再換回鋼琴', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '吉他' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /拿起吉他/ })).toBeVisible();

  // Esc 關閉並回到按鈕
  await instrumentButton(page).click();
  const menu = page.getByRole('menu', { name: '選擇樂器' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('group', { name: '鍵盤' })).toBeVisible();
  await expect(menu.getByRole('group', { name: '撥弦' })).toBeVisible();
  await expect(menu.getByRole('menuitemradio', { name: '吉他' })).toHaveAttribute('aria-checked', 'true');
  await expect(menu.getByRole('menuitemradio', { name: '吉他' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(instrumentButton(page)).toBeFocused();

  // 下鍵打開，移到烏克麗麗按 Enter
  await page.keyboard.press('ArrowDown');
  await expect(menu).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitemradio', { name: '烏克麗麗' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: /拿起烏克麗麗，\s*邊彈邊唱/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /烏克麗麗 C 和弦/ })).toBeVisible();
  // 烏克麗麗：主要按鈕直接開示範曲，TAB 指彈只在下面提一行
  await expect(page.getByRole('link', { name: '開始練示範曲〈小星星〉' })).toHaveClass(/primary/);
  await expect(page.getByRole('link', { name: '試試 TAB 指彈 →' })).toHaveAttribute('href', '/tab?demo=1');
  await expectNoMidi(page);

  // 換回鋼琴：原本的首頁回來了，不再問「你彈什麼？」
  await instrumentButton(page).click();
  await page.getByRole('menuitemradio', { name: '鋼琴' }).click();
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
  await instrumentButton(page).click();
  await page.getByRole('menuitemradio', { name: '吉他' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: /拿起吉他/ })).toBeVisible();
});

test('在練習紀錄換成吉他：兩種模式都有這一頁，留在 /practice 改看吉他的紀錄', async ({ page }) => {
  await page.goto('/practice');
  await instrumentButton(page).click();
  await page.getByRole('menuitemradio', { name: '吉他' }).click();
  await expect(page).toHaveURL(/\/practice$/);
  await expect(page.locator('.string-log')).toHaveAttribute('data-instrument', 'guitar');
  await expect(page.getByRole('complementary', { name: '練習模式提示' })).toHaveCount(0);
});

test('手機寬度 360px：選單整個在畫面內，選項至少 44px 高', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');
  await instrumentButton(page).click();
  const menu = page.getByRole('menu', { name: '選擇樂器' });
  const box = (await menu.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  for (const item of await menu.getByRole('menuitemradio').all()) {
    expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  // 點選單外面就關閉
  await page.mouse.click(180, 600);
  await expect(menu).toHaveCount(0);
});
