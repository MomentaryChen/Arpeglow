/**
 * 找不到 MIDI 時的備案入口：影片詳細裡「錄下這部影片的聲音，轉成 MIDI」連到 /transcribe?yt=<id>&title=<曲名>。
 * 一律無視窗；/api 全部用 page.route 擋掉。
 * 無視窗 Chromium 的 userAgentData.brands 含 Chromium、有 getDisplayMedia，本來就算「支援」；
 * 這裡仍用 addInitScript 明確設定兩種環境，結果不受瀏覽器版本影響。
 */
import { expect, test, mockPianoApi, startAsPiano, video } from './piano-helpers';
import type { Page } from '@playwright/test';

const NO_LINKS = video('aBcDeFgHiJ0', 'Moonlight Sonata & Friends', {});
const WITH_MIDI = video('kLmNoPqRsT1', 'Canon in D MIDI', {
  hasMidiLink: true,
  links: [{ url: 'https://example.com/canon.mid', host: 'example.com', label: 'MIDI 下載', kind: 'midi' }],
});

function hrefFor(id: string, title: string) {
  return `/transcribe?${new URLSearchParams({ yt: id, title }).toString()}`;
}

/** 設定瀏覽器看起來能不能錄分頁聲音 */
async function captureSupport(page: Page, supported: boolean) {
  await page.addInitScript((ok) => {
    const brands = ok ? [{ brand: 'Google Chrome', version: '130' }, { brand: 'Chromium', version: '130' }] : [{ brand: 'Firefox', version: '130' }];
    Object.defineProperty(Navigator.prototype, 'userAgentData', { configurable: true, get: () => ({ brands, mobile: false }) });
    if (ok && navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      Object.defineProperty(MediaDevices.prototype, 'getDisplayMedia', { configurable: true, value: async () => new MediaStream() });
    }
  }, supported);
}

async function openVideo(page: Page, title: string) {
  const box = page.getByRole('searchbox', { name: '搜尋歌名' }).first();
  await box.fill('moonlight');
  await box.press('Enter');
  await page.locator('.results > ul.list .card', { hasText: title }).click();
  const dialog = page.getByRole('dialog', { name: '影片詳細資訊' });
  await expect(dialog).toBeVisible();
  return dialog.getByRole('complementary', { name: 'MIDI 與下載連結' });
}

test('沒有連結的影片：顯示「錄下這部影片的聲音，轉成 MIDI」，點了到轉譜頁', async ({ page }) => {
  await mockPianoApi(page, { search: () => ({ items: [NO_LINKS] }) });
  await captureSupport(page, true);
  await startAsPiano(page);
  await page.goto('/find');
  const side = await openVideo(page, NO_LINKS.title);

  const cta = side.getByRole('link', { name: '錄下這部影片的聲音，轉成 MIDI' });
  await expect(cta).toBeVisible();
  await expect(cta).toHaveAttribute('href', hrefFor(NO_LINKS.id, NO_LINKS.title));
  await expect(side).toContainText('不會上傳；僅供個人練習');
  await expect(cta.locator('.badge-beta')).toHaveText('Beta');
  await expect(side).toContainText('Beta 功能：要播完整首影片才能轉');
  await expect(side.locator('.capture-note')).toHaveCount(0);

  await cta.click();
  await expect(page).toHaveURL(new RegExp(`/transcribe\\?yt=${NO_LINKS.id}&title=`));
  expect(new URL(page.url()).searchParams.get('title')).toBe(NO_LINKS.title);
  await expect(page.getByRole('dialog', { name: '影片詳細資訊' })).toHaveCount(0);
});

test('有 MIDI 連結的影片：連結清單下方有次要的錄音轉譜連結', async ({ page }) => {
  await mockPianoApi(page, { search: () => ({ items: [NO_LINKS, WITH_MIDI] }) });
  await captureSupport(page, true);
  await startAsPiano(page);
  await page.goto('/find');
  const side = await openVideo(page, WITH_MIDI.title);

  await expect(side.locator('.dl-item')).toHaveCount(1);
  await expect(side).toContainText('找不到能用的 MIDI？');
  const alt = side.getByRole('link', { name: '錄下影片聲音轉成 MIDI' });
  await expect(alt).toHaveAttribute('href', hrefFor(WITH_MIDI.id, WITH_MIDI.title));
  await expect(side.locator('.capture-alt .badge-beta')).toHaveText('Beta');
  await expect(side.getByRole('link', { name: /錄下這部影片的聲音/ })).toHaveCount(0);
});

test('錄不到分頁聲音的瀏覽器（Firefox 等）：一樣顯示錄音入口，並說明會改用麥克風', async ({ page }) => {
  await mockPianoApi(page, { search: () => ({ items: [NO_LINKS] }) });
  await captureSupport(page, false);
  await startAsPiano(page);
  await page.goto('/find');
  const side = await openVideo(page, NO_LINKS.title);

  const cta = side.getByRole('link', { name: '錄下這部影片的聲音，轉成 MIDI' });
  await expect(cta).toHaveAttribute('href', hrefFor(NO_LINKS.id, NO_LINKS.title));
  await expect(side).toContainText('這個瀏覽器會改用麥克風錄下喇叭播出的聲音');
  await expect(side.locator('.capture-note')).toHaveCount(0);
});

test('完全不能錄音的瀏覽器（沒有麥克風與分頁錄音）：不顯示錄音，說明並可上傳音檔', async ({ page }) => {
  await mockPianoApi(page, { search: () => ({ items: [NO_LINKS] }) });
  await captureSupport(page, false);
  await page.addInitScript(() => {
    Object.defineProperty(MediaDevices.prototype, 'getUserMedia', { configurable: true, value: undefined });
    Object.defineProperty(MediaDevices.prototype, 'getDisplayMedia', { configurable: true, value: undefined });
  });
  await startAsPiano(page);
  await page.goto('/find');
  const side = await openVideo(page, NO_LINKS.title);

  await expect(side.getByRole('link', { name: /錄下/ })).toHaveCount(0);
  const note = side.locator('.capture-note');
  await expect(note).toContainText('這個瀏覽器不能錄音');
  await note.getByRole('link', { name: '上傳音檔' }).click();
  await expect(page).toHaveURL(/\/transcribe$/);
});

test('手機 360px：錄音按鈕換行顯示，不會撐出橫向捲動', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await mockPianoApi(page, { search: () => ({ items: [NO_LINKS] }) });
  await captureSupport(page, true);
  await startAsPiano(page);
  await page.goto('/find');
  const side = await openVideo(page, NO_LINKS.title);
  const cta = side.getByRole('link', { name: '錄下這部影片的聲音，轉成 MIDI' });
  await expect(cta).toBeVisible();
  const [ctaBox, sideBox] = await Promise.all([cta.boundingBox(), side.boundingBox()]);
  expect(ctaBox!.x + ctaBox!.width).toBeLessThanOrEqual(sideBox!.x + sideBox!.width + 0.5);
  const overflow = await page.evaluate(() => {
    const body = document.querySelector('.sheet-body');
    return body ? body.scrollWidth - body.clientWidth : 0;
  });
  expect(overflow).toBeLessThanOrEqual(0);
});
