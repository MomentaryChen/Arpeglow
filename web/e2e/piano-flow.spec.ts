/** 鋼琴練習的流程：曲庫、歌曲頁、整頁練習、成績各佔一個畫面，網址都是 /midi（pianoFlow.ts） */
import { continueSong, expect, learnButton, midiFixture, mockPianoApi, practiceStage, startAsPiano, test } from './piano-helpers';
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

test('成績卡的錯音點一下：關掉成績、只循環那裡、直接等你彈', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.goto('/midi');
  await expect(page.getByTestId('continue-song')).toBeVisible();
  await page.getByTestId('midi-file').setInputFiles({ name: 'two-hands.mid', mimeType: 'audio/midi', buffer: midiFixture() });
  await page.getByLabel('右手').check({ force: true });
  await learnButton(page).tap();
  const caption = page.locator('.practice-caption');
  const press = (p: number) => page.getByRole('button', { name: new RegExp(`^MIDI ${p}(\\D|$)`) }).tap({ force: true });
  await expect(caption).toContainText('等你彈：C4', { timeout: 10000 });
  await press(60);
  await expect(caption).toContainText('等你彈：D4', { timeout: 10000 });
  await press(61); // 錯音
  await press(62);
  await expect(caption).toContainText('等你彈：E4', { timeout: 10000 });
  await press(64);
  await expect(caption).toContainText('等你彈：G4', { timeout: 10000 });
  await press(67);
  const result = page.locator('.practice-result');
  await expect(result).toContainText('練習完成', { timeout: 10000 });
  await result.locator('.practice-misses button').first().tap();
  await expect(result).toHaveCount(0);
  await expect(page.locator('.pf-title')).toContainText('循環');
  await expect(caption).toContainText('等你彈', { timeout: 10000 });
});

test('小節數和譜上畫的一樣：歡樂頌是 8 小節', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.goto('/midi');
  await continueSong(page, '歡樂頌');
  await learnButton(page).tap();
  await expect(practiceStage(page)).toContainText('第 1 / 8 小節');
});

test('錄下自己彈的：停止後在歌曲頁可以下載 .mid', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.goto('/midi');
  await expect(page.getByTestId('continue-song')).toBeVisible();
  await page.getByTestId('piano-library').getByRole('button', { name: /接琴與錄音/ }).tap();
  const dialog = page.getByRole('dialog', { name: '接琴與錄音' });
  await dialog.getByRole('button', { name: /錄下我的彈奏/ }).tap();
  await dialog.getByRole('button', { name: /^MIDI 60(\D|$)/ }).tap();
  const stop = dialog.locator('.rec-btn.on');
  await page.waitForTimeout(400);
  await stop.tap();
  await expect(page.getByTestId('song-title')).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '下載 .mid' }).tap()]);
  expect(file.suggestedFilename()).toMatch(/\.mid$/);
});
