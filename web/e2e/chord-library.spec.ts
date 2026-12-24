/**
 * 和弦練習入口（/chords）與和弦譜編輯（/chords/edit）。一律無視窗。
 * 先從畫面選吉他（和弦模式），再操作；每個測試都是全新的瀏覽器環境，IndexedDB 是空的。
 * 設定 CHORD_SHOTS=<資料夾> 會順便存截圖。
 */
import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.CHORD_SHOTS;

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.goto('/');
  await page.getByRole('button', { name: '吉他' }).click();
  await expect(page.locator('.app')).toHaveAttribute('data-mode', 'chords');
});

async function openHub(page: Page) {
  await page.getByRole('navigation', { name: '主要功能' }).getByRole('link', { name: '練習', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: '練習', exact: true })).toBeVisible();
}

async function expectNoMidi(page: Page) {
  await expect(page.locator('body')).not.toContainText('MIDI');
}

/** 編輯頁上方的「練習 / 新增和弦譜」：回練習頁（/chords） */
const crumb = (page: Page) => page.locator('.chord-crumb').getByRole('link', { name: '練習', exact: true });
const sheetBox = (page: Page) => page.getByRole('textbox', { name: '和弦譜' });

test('空的入口：示範曲、說明與新增按鈕，沒有 MIDI', async ({ page }) => {
  await openHub(page);
  await expect(page.getByRole('link', { name: '開始練示範曲' })).toHaveAttribute('href', '/chords/play?demo=twinkle');
  await expect(page.getByRole('link', { name: '試聽示範曲〈小星星〉' })).toHaveAttribute('href', '/chords/play?demo=twinkle&listen=1');
  await expect(page.getByText('還沒有和弦譜')).toBeVisible();
  await expect(page.getByText('[C]一閃一閃[F]亮晶晶')).toBeVisible();
  await expect(page.getByRole('link', { name: '新增和弦譜' })).toHaveAttribute('href', '/chords/edit');
  await expect(page.getByRole('navigation', { name: '練習' }).getByRole('link', { name: '貼上和弦譜' })).toHaveAttribute('href', '/chords/edit');
  await expectNoMidi(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/hub-empty-1280.png`, fullPage: true });
});

test('新增、預覽（含看不懂的和弦）、儲存、出現在清單、編輯、刪除與復原', async ({ page }) => {
  await openHub(page);
  await page.getByRole('link', { name: /新增和弦譜/ }).first().click();
  await expect(page).toHaveURL(/\/chords\/edit$/);
  await expect(page.getByRole('heading', { level: 1, name: '新增和弦譜' })).toBeVisible();
  await expect(page.getByText('只貼上你有權使用的和弦譜')).toBeVisible();

  await page.getByRole('textbox', { name: '歌名' }).fill('晚風小站');
  await sheetBox(page).fill(['{key: C}', '{capo: 2}', '主歌:', '[C]晚風吹過[G]小小的窗', '[Am]燈光[Xyz]亮著', '| F | G C |'].join('\n'));

  const preview = page.getByTestId('sheet-preview');
  await expect(preview.locator('.pv-chord').filter({ hasText: /^G$/ }).first()).toBeVisible();
  await expect(preview.locator('.pv-section')).toHaveText('主歌');
  await expect(preview.locator('.pv-bar')).toHaveCount(2);
  const bad = preview.locator('[data-invalid="true"]');
  await expect(bad).toHaveCount(1);
  await expect(bad).toContainText('Xyz');
  // 編輯頁由「檢查」列出，預覽下面不再重複列一次
  await expect(page.getByTestId('sheet-check-checks').getByRole('listitem').filter({ hasText: '看不懂「Xyz」' })).toContainText('第 5 行');
  await expect(page.getByTestId('invalid-chords')).toHaveCount(0);
  await expect(page.getByTestId('chord-summary')).toContainText('用到 4 個和弦');
  await expect(page.getByText('有還沒儲存的修改')).toBeVisible();
  await expectNoMidi(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/editor-1280.png`, fullPage: true });

  // 移調：直接改原文
  await page.getByRole('button', { name: '升半音' }).click();
  await expect(sheetBox(page)).toHaveValue(/\{key: C#\}|\{key: Db\}/);
  await page.getByRole('button', { name: '降半音' }).click();
  await expect(sheetBox(page)).toHaveValue(/\[C\]晚風吹過\[G\]小小的窗/);

  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(page.getByText('已儲存在這台裝置上')).toBeVisible();
  await expect(page).toHaveURL(/\/chords\/edit\?id=/);
  await expect(page.getByRole('heading', { level: 1, name: '編輯和弦譜' })).toBeVisible();

  // 重新整理：從 IndexedDB 讀回來
  await page.reload();
  await expect(page.getByRole('textbox', { name: '歌名' })).toHaveValue('晚風小站');
  await expect(sheetBox(page)).toHaveValue(/\[Am\]燈光\[Xyz\]亮著/);

  await crumb(page).click();
  const item = page.getByTestId('sheet-item');
  await expect(item).toHaveCount(1);
  await expect(item).toContainText('晚風小站');
  await expect(item).toContainText('C 調');
  await expect(item).toContainText('移調夾 2');
  await expect(item).toContainText('C G Am F');
  await expect(item).toContainText('編輯於 剛剛');
  const id = new URL((await item.getByTitle('開啟 晚風小站').getAttribute('href'))!, 'http://x').searchParams.get('id');
  expect(id).toBeTruthy();
  await expect(item.getByTitle('開啟 晚風小站')).toHaveAttribute('href', `/chords/play?id=${id}`);
  await item.getByRole('button', { name: '晚風小站 的其他動作' }).click();
  await expect(item.getByRole('link', { name: /^試聽〈/ })).toHaveAttribute('href', `/chords/play?id=${id}&listen=1`);
  await expectNoMidi(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/hub-list-1280.png`, fullPage: true });

  // 編輯
  await item.getByRole('link', { name: '編輯〈晚風小站〉' }).click();
  await expect(page).toHaveURL(new RegExp(`/chords/edit\\?id=${id}$`));
  await page.getByRole('textbox', { name: '歌名' }).fill('晚風小站（改）');
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(page.getByText('已儲存在這台裝置上')).toBeVisible();
  await crumb(page).click();
  await expect(page.getByTestId('sheet-item')).toHaveCount(1);
  await expect(page.getByTestId('sheet-item')).toContainText('晚風小站（改）');

  // 刪除 → 復原 → 再刪除
  const more = page.getByRole('button', { name: '晚風小站（改） 的其他動作' });
  await more.click();
  await page.getByRole('button', { name: '刪除〈晚風小站（改）〉' }).click();
  await expect(page.getByTestId('sheet-item')).toHaveCount(0);
  await expect(page.getByText('已刪除〈晚風小站（改）〉')).toBeVisible();
  await page.getByRole('button', { name: '復原' }).click();
  await expect(page.getByTestId('sheet-item')).toHaveCount(1);
  if (!(await page.getByRole('button', { name: '刪除〈晚風小站（改）〉' }).isVisible())) await more.click();
  await page.getByRole('button', { name: '刪除〈晚風小站（改）〉' }).click();
  await expect(page.getByText('還沒有和弦譜')).toBeVisible();
  await page.reload();
  await expect(page.getByText('還沒有和弦譜')).toBeVisible();
});

test('貼上和弦在歌詞上一行的譜：先預覽，確定才轉換；也可以保持原樣', async ({ page }) => {
  await page.goto('/chords/edit');
  const src = ['Capo 2', 'C           G', '晚風吹過　小小的窗'].join('\n');
  const box = sheetBox(page);
  // 模擬貼上：先送 paste 事件，再填入內容
  await box.dispatchEvent('paste');
  await box.fill(src);
  const offer = page.getByTestId('convert-offer');
  await expect(offer).toBeVisible();
  await expect(page.getByText('轉換後的樣子（還沒套用）')).toBeVisible();
  await expect(page.getByTestId('sheet-preview').locator('.pv-chord')).toHaveText(['C', 'G']);
  await expect(box).toHaveValue(src);

  await offer.getByRole('button', { name: '保持原樣' }).click();
  await expect(offer).toHaveCount(0);
  await expect(box).toHaveValue(src);

  await box.dispatchEvent('paste');
  await box.fill(src + '\n');
  await page.getByRole('button', { name: '轉換成和弦譜格式' }).click();
  await expect(box).toHaveValue('{capo: 2}\n[C]晚風吹過　小[G]小的窗\n');
  await expect(page.getByTestId('convert-offer')).toHaveCount(0);
});

test('匯入 .cho 檔、匯出 .txt', async ({ page }) => {
  await page.goto('/chords/edit');
  await page.getByTestId('import-input').setInputFiles({
    name: '自編小曲.cho',
    mimeType: 'text/plain',
    buffer: Buffer.from('[G]我們[D]一起唱\n| Em | C |\n', 'utf-8'),
  });
  await expect(sheetBox(page)).toHaveValue('[G]我們[D]一起唱\n| Em | C |\n');
  await expect(page.getByRole('textbox', { name: '歌名' })).toHaveValue('自編小曲');
  await expect(page.getByTestId('convert-offer')).toHaveCount(0);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '匯出 .txt' }).click();
  expect((await download).suggestedFilename()).toBe('自編小曲.txt');
});

test('取消：有沒存的修改要先確認', async ({ page }) => {
  await page.goto('/chords/edit');
  await sheetBox(page).fill('[C]啦');
  page.once('dialog', (d) => void d.dismiss());
  await page.getByRole('button', { name: '取消' }).click();
  await expect(page).toHaveURL(/\/chords\/edit$/);
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: '取消' }).click();
  await expect(page).toHaveURL(/\/chords$/);
});

test('找不到的 id：說明並給回去的路', async ({ page }) => {
  await page.goto('/chords/edit?id=missing');
  await expect(page.getByText('找不到這份和弦譜')).toBeVisible();
  await expect(page.getByRole('link', { name: '回練習' })).toHaveAttribute('href', '/chords');
});

test('360px 手機版：不會橫向捲動，按鈕至少 44px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/chords');
  await expect(page.getByRole('heading', { level: 1, name: '練習', exact: true })).toBeVisible();
  const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(await noOverflow()).toBe(true);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/hub-empty-360.png`, fullPage: true });

  await page.getByRole('link', { name: /新增和弦譜/ }).first().click();
  await page.getByRole('textbox', { name: '歌名' }).fill('手機測試');
  await sheetBox(page).fill('{key: G}\n副歌:\n[G]很長很長很長的一行歌詞[D]一直寫下去[Em]還沒結束[C]最後\n| G | D | Em | C |\n[Bad]錯');
  await expect(page.getByTestId('sheet-check-summary')).toContainText('1 個地方要確認');
  expect(await noOverflow()).toBe(true);
  const crumbBox = await crumb(page).boundingBox();
  expect(crumbBox!.height).toBeGreaterThanOrEqual(44);
  for (const name of ['取消', '儲存', '儲存並練習', '升半音', '降半音', '匯入檔案']) {
    const box = await page.getByRole('button', { name, exact: true }).boundingBox();
    expect(box!.height, name).toBeGreaterThanOrEqual(44);
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/editor-360.png`, fullPage: true });

  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(page.getByText('已儲存在這台裝置上')).toBeVisible();
  await crumb(page).click();
  await expect(page.getByTestId('sheet-item')).toHaveCount(1);
  expect(await noOverflow()).toBe(true);
  const item = page.getByTestId('sheet-item');
  await item.getByRole('button', { name: '手機測試 的其他動作' }).click();
  for (const target of [
    item.getByTitle('開啟 手機測試'),
    item.getByRole('link', { name: '編輯〈手機測試〉' }),
    item.getByRole('button', { name: '刪除〈手機測試〉' }),
  ]) {
    const box = await target.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/hub-list-360.png`, fullPage: true });
});

test('深色主題截圖（只在設定 CHORD_SHOTS 時）', async ({ page }) => {
  test.skip(!SHOTS, '只用來存截圖');
  await page.getByRole('button', { name: /切換為(深色|淺色)主題/ }).click();
  await page.goto('/chords/edit');
  await sheetBox(page).fill('{key: G}\n{capo: 2}\n主歌:\n[G]晚風吹過[D]小小的窗\n[Em]燈光[Q7]亮著\n| C | D G |');
  await page.screenshot({ path: `${SHOTS}/editor-theme2-1280.png`, fullPage: true });
  await page.getByRole('button', { name: '儲存', exact: true }).click();
  await crumb(page).click();
  await page.screenshot({ path: `${SHOTS}/hub-theme2-1280.png`, fullPage: true });
});
