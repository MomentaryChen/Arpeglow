/**
 * 吉他練 MIDI：指板圓點裡有程式推算的手指、把位標記，TAB 捲軸的「顯示手指」開關（旋律預設開，重新整理後記得）。
 * 用練習頁的示範曲，不需要後端。設定 FINGERING_SHOTS=資料夾 時順便存 1280 與 360 寬的截圖。
 */
import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.FINGERING_SHOTS;

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
});

async function openGuitarPractice(page: Page) {
  await page.goto('/midi');
  const instruments = page.getByRole('radiogroup', { name: '練習樂器' });
  await expect(instruments).toBeVisible({ timeout: 20_000 });
  await instruments.getByRole('radio', { name: '吉他' }).check();
  await expect(page.locator('.tab-lane')).toBeVisible();
  // 有 TAB 捲軸時指板預設收起來：打開（打開過會記住，重新整理後已經是開的）
  const fold = page.getByRole('button', { name: '顯示指板' });
  if ((await fold.getAttribute('aria-pressed')) === 'false') await fold.click();
  await expect(page.getByRole('group', { name: '吉他指板' })).toBeVisible();
}

for (const width of [1280, 360]) {
  test(`吉他旋律：指板有手指與把位，TAB 預設顯示手指，開關記得（${width}px）`, async ({ page }) => {
    await page.setViewportSize({ width, height: width > 400 ? 900 : 780 });
    await openGuitarPractice(page);
    await expect(page.getByRole('radiogroup', { name: '練習方式' }).getByRole('radio', { name: '旋律' })).toBeChecked();

    // 開始跟彈，在指板上一格一格彈（點亮的那格），直到要彈的那格是按弦的音：圓點裡寫 1–4
    const board = page.getByRole('group', { name: '吉他指板' });
    await page.getByRole('button', { name: /跟彈練習/ }).first().click();
    const target = board.locator('.fretboard-cell.target');
    const fingered = board.locator('.fretboard-cell.target .fret-finger');
    for (let i = 0; i < 8 && !(await fingered.count()); i++) {
      await expect(target.first()).toBeVisible();
      await target.first().click();
    }
    await expect(fingered.first()).toHaveText(/^[1-4]$/);
    await expect(board).toContainText('指法由程式推算');
    await expect(board.locator('.fretboard-position')).toContainText(/第 \d+ 把位/);

    // TAB：旋律預設顯示手指
    const lane = page.locator('.tab-lane');
    const toggle = lane.getByRole('button', { name: '顯示手指' });
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(lane).toHaveAttribute('data-fingers', 'on');
    await expect(lane).toContainText('程式推算');
    // 開關在畫面內、不被裁掉
    const box = await toggle.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);

    if (SHOTS) {
      // 截圖用：頁首不要黏在上面蓋住捲軸
      await page.addStyleTag({ content: '.topbar { position: static !important; }' });
      await lane.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${SHOTS}/guitar-melody-${width}.png`, fullPage: true });
      await board.screenshot({ path: `${SHOTS}/fretboard-${width}.png` });
      await lane.screenshot({ path: `${SHOTS}/tab-lane-${width}.png` });
    }

    // 關掉：重新整理後還是關的
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(lane).toHaveAttribute('data-fingers', 'off');
    await expect(lane).toContainText('數字＝第幾品');
    await page.reload();
    await openGuitarPractice(page);
    await expect(page.locator('.tab-lane').getByRole('button', { name: '顯示手指' })).toHaveAttribute('aria-pressed', 'false');
  });
}

test('吉他和弦練法：TAB 預設不顯示手指，指板照樣有手指', async ({ page }) => {
  await openGuitarPractice(page);
  await page.getByRole('radiogroup', { name: '練習方式' }).getByRole('radio', { name: '和弦' }).check();
  await expect(page.locator('.tab-lane')).toHaveAttribute('data-fingers', 'off');
  await expect(page.getByRole('group', { name: '吉他指板' }).locator('.fret-finger').first()).toHaveText(/^[1-4]$/);
  if (SHOTS) {
    await page.locator('.tab-lane').getByRole('button', { name: '顯示手指' }).click();
    await page.addStyleTag({ content: '.topbar { position: static !important; }' });
    await page.locator('.tab-lane').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/guitar-chords-1280.png` });
  }
});

test('有 TAB 捲軸時指板預設收起來，「顯示指板」打開後可以點格子彈，重新整理後記得', async ({ page }) => {
  await page.goto('/midi');
  const instruments = page.getByRole('radiogroup', { name: '練習樂器' });
  await expect(instruments).toBeVisible({ timeout: 20_000 });
  await instruments.getByRole('radio', { name: '吉他' }).check();
  await expect(page.locator('.tab-lane')).toBeVisible();
  const board = page.getByRole('group', { name: '吉他指板' });
  const fold = page.getByRole('button', { name: '顯示指板' });
  await expect(fold).toHaveAttribute('aria-pressed', 'false');
  await expect(board).toHaveCount(0);
  // 收起來時寫出點格子是沒有麥克風時的彈法；跟彈的提示也叫人先打開指板
  await expect(page.locator('.fretboard-fold')).toContainText('打開指板就能點格子彈');
  await page.getByRole('button', { name: /跟彈練習/ }).first().click();
  await expect(page.locator('.practice-hint')).toContainText('按「顯示指板」點格子');

  await fold.click();
  await expect(fold).toHaveAttribute('aria-pressed', 'true');
  await expect(board).toBeVisible();
  await expect(page.locator('.practice-hint')).toContainText('或點指板');
  await board.locator('.fretboard-cell.target').first().click();
  await expect(page.locator('.tab-lane-stats')).toContainText('×1');

  await page.reload();
  await expect(page.getByRole('radiogroup', { name: '練習樂器' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.tab-lane')).toBeVisible();
  await expect(page.getByRole('button', { name: '顯示指板' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('group', { name: '吉他指板' })).toBeVisible();
});
