/** 鋼琴練習的流程：曲庫、歌曲頁、整頁練習、成績各佔一個畫面，網址都是 /midi（pianoFlow.ts） */
import { expect, test, mockPianoApi, startAsPiano, midiFixture } from './piano-helpers';
test.use({ viewport: { width: 1180, height: 746 }, hasTouch: true });
test('選歌 → 整頁練習 → 暫停與設定 → 成績 → 返回鍵一步步退', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.goto('/midi');
  await expect(page.getByTestId('continue-song')).toContainText('歡樂頌');
  await page.getByTestId('midi-file').setInputFiles({ name: 'two-hands.mid', mimeType: 'audio/midi', buffer: midiFixture() });
  await expect(page.getByTestId('song-title')).toHaveText('two-hands');
  await expect(page.locator('.staff-svg svg').first()).toBeVisible();
  await page.getByLabel('右手').check({ force: true });
  await page.getByRole('button', { name: /^學（等待）/ }).tap();
  await expect(page.locator('.practice-caption')).toContainText('等你彈', { timeout: 10000 });
  await page.getByRole('button', { name: '暫停練習' }).tap();
  await expect(page.getByRole('region', { name: '暫停' })).toBeVisible();
  await page.getByRole('region', { name: '暫停' }).getByLabel('雙手').check({ force: true });
  await page.waitForTimeout(300);
  await expect(page.getByRole('region', { name: '暫停' })).toBeVisible();
  await page.getByRole('region', { name: '暫停' }).getByLabel('右手').check({ force: true });
  await page.getByRole('button', { name: '設定', exact: true }).tap();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('region', { name: '暫停' })).toBeVisible();
  await page.getByRole('region', { name: '暫停' }).getByRole('button', { name: '繼續練習' }).tap();
  for (const p of [60, 62, 64, 67]) {
    await expect(page.locator('.practice-caption')).toContainText('等你彈', { timeout: 10000 });
    await page.getByRole('button', { name: new RegExp('^MIDI ' + p + '(\\D|$)') }).tap({ force: true });
    await page.waitForTimeout(150);
  }
  await expect(page.locator('.practice-result')).toContainText('練習完成', { timeout: 10000 });
  await page.getByTestId('practice-again').tap();
  await expect(page.locator('.practice-caption')).toContainText('等你彈', { timeout: 10000 });
  await page.goBack();
  await expect(page.getByTestId('song-title')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('piano-library')).toBeVisible();
  expect(page.url()).toContain('/midi');
});
