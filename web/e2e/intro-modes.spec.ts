/**
 * 介紹頁跟著樂器模式換內容：鋼琴是原本的介紹（找 MIDI、轉譜、練習）；吉他、烏克麗麗講和弦模式，
 * 除了明確講鋼琴模式的「彈鋼琴？」和全站共用的「原始碼公開」兩段，都不出現 MIDI。
 * 一律透過畫面操作選樂器，不直接寫 localStorage。
 */
import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
});

/** 明確講鋼琴模式或全站共用（第三方元件、技術架構）的段落，可以出現 MIDI */
const MIDI_OK_SECTIONS = ['#piano', '#open-source'];

async function pickOnHome(page: Page, button: string) {
  await page.goto('/');
  await page.getByRole('button', { name: button }).click();
}

/** 整頁文字（含收起來的 <details>），去掉允許提到 MIDI 的段落 */
async function textOutsideMidiSections(page: Page) {
  return page.evaluate((skip) => {
    const clone = document.body.cloneNode(true) as HTMLElement;
    for (const sel of skip) clone.querySelectorAll(sel).forEach((el) => el.remove());
    return clone.textContent ?? '';
  }, MIDI_OK_SECTIONS);
}

test('吉他模式的介紹頁：講和弦模式，段落外沒有 MIDI', async ({ page }) => {
  await pickOnHome(page, '吉他');
  await expect(page.getByRole('heading', { level: 1, name: /拿起吉他/ })).toBeVisible();
  await page.goto('/intro');

  const intro = page.locator('article.intro');
  await expect(intro.getByRole('heading', { level: 1, name: /^認識/ })).toBeVisible();
  await expect(intro.getByText(/拿起吉他，跟著刷/)).toBeVisible();
  for (const h of ['和弦跟彈', '和弦圖、移調夾與簡化', '調音器']) {
    await expect(intro.getByRole('heading', { level: 3, name: h })).toBeVisible();
  }
  await expect(intro.getByRole('heading', { level: 2, name: /怎麼開始/ })).toBeVisible();
  await expect(intro.getByRole('heading', { level: 2, name: /和弦譜怎麼寫/ })).toBeVisible();
  await expect(intro.locator('#tab')).toContainText('節奏');
  await expect(intro.getByRole('link', { name: /TAB 指彈/ }).first()).toHaveAttribute('href', '/tab?demo=1');
  await expect(intro.locator('#chord-sheet')).toContainText('{title: 小星星}');
  await expect(intro.locator('#chord-sheet')).toContainText('[C]一閃一閃');
  await expect(intro.locator('#privacy')).toContainText('和弦譜只存在這台裝置');
  // 頁尾、關於本站連到 /intro#open-source，和弦模式也要有
  await expect(intro.locator('#open-source')).toHaveCount(1);
  await expect(intro.getByRole('link', { name: /開始練習/ }).first()).toHaveAttribute('href', '/chords');
  await expect(intro.getByRole('link', { name: /調音器/ }).first()).toHaveAttribute('href', '/tuner');

  expect(await textOutsideMidiSections(page)).not.toContain('MIDI');
  expect(await page.title()).not.toContain('MIDI');
  // 鋼琴模式的段落不見了
  await expect(intro.locator('#search, #transcribe, #preview')).toHaveCount(0);
});

test('烏克麗麗模式的介紹頁：跟著換成烏克麗麗', async ({ page }) => {
  await pickOnHome(page, '烏克麗麗');
  await page.goto('/intro');
  await expect(page.getByText(/拿起烏克麗麗，邊彈邊唱/)).toBeVisible();
  await expect(page.locator('#start')).toContainText('4 根弦');
  expect(await textOutsideMidiSections(page)).not.toContain('MIDI');
});

test('鋼琴模式的介紹頁：維持原本的內容', async ({ page }) => {
  await pickOnHome(page, '先不用');
  await page.goto('/intro');
  const intro = page.locator('article.intro');
  await expect(intro.getByText(/找 MIDI/).first()).toBeVisible();
  await expect(intro.getByRole('link', { name: /開始練習/ }).first()).toHaveAttribute('href', '/midi');
  for (const id of ['features', 'search', 'transcribe', 'preview', 'privacy', 'faq', 'open-source']) {
    await expect(intro.locator(`section#${id}`)).toHaveCount(1);
  }
  await expect(intro.getByRole('heading', { level: 2, name: /和弦譜怎麼寫/ })).toHaveCount(0);
  await expect(intro.locator('#preview')).toContainText('TAB 指彈');
});
