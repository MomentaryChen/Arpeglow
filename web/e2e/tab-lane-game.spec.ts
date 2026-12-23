/**
 * TAB 跑道（節奏遊戲）：判定區的判定字、分數列。用開發測試頁 /dev/tab-lane-game.html 掛假的練習資料，
 * 不用等吉他接上麥克風判定。設定 TAB_GAME_SHOTS=資料夾 時順便存深淺色、吉他與烏克麗麗的截圖。
 */
import { expect, test } from '@playwright/test';

const SHOTS = process.env.TAB_GAME_SHOTS;

for (const inst of ['guitar', 'ukulele'] as const) {
  for (const theme of ['dark', 'light'] as const) {
    test(`${inst} ${theme}：節奏模式判完一組顯示「準」與時間差，分數列有分數、連擊、準確率`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 520 });
      await page.goto(`/dev/tab-lane-game.html?inst=${inst}&theme=${theme}&mode=rhythm`);
      const lane = page.locator('.tab-lane');
      await expect(lane).toHaveAttribute('data-judge', 'onTime', { timeout: 20_000 });
      // 準、早、晚、漏掉、準：連擊 1（漏掉歸零後又一個），準確率 2/5
      await expect(lane.locator('.tab-lane-stats')).toContainText('×1');
      await expect(lane.locator('.tab-lane-stats')).toContainText('40%');
      await expect(lane.locator('.tab-lane-stats')).toContainText('320');
      // 判定字在自己的紙片上，整塊在判定線左邊：不會蓋到接下來的音
      const plate = lane.locator('.tab-lane-judge');
      await expect(plate).toContainText('準');
      await expect(plate.locator('.v-onTime')).toBeVisible();
      const x0 = (await lane.locator('canvas').boundingBox())!.x;
      const p = (await plate.boundingBox())!;
      expect(p.x + p.width).toBeLessThan(x0 + Number(await lane.getAttribute('data-hit-x')));
      if (SHOTS) await lane.screenshot({ path: `${SHOTS}/rhythm-${inst}-${theme}.png` });
      // 判定字停一下就淡掉
      await expect(lane).toHaveAttribute('data-judge', '', { timeout: 5_000 });
    });
  }
}

test('和弦伴奏：跑道上方標和弦名稱', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 520 });
  await page.goto('/dev/tab-lane-game.html?inst=guitar&theme=dark&mode=rhythm&chords=1');
  await expect(page.locator('.tab-lane')).toHaveAttribute('data-judge', /.+/, { timeout: 20_000 });
  if (SHOTS) await page.locator('.tab-lane').screenshot({ path: `${SHOTS}/rhythm-guitar-chords.png` });
});

test('等待模式：彈完一組只有爆開的圈，不寫「彈對」也沒有時間差', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 520 });
  await page.goto('/dev/tab-lane-game.html?inst=guitar&theme=dark&mode=wait');
  const lane = page.locator('.tab-lane');
  await expect(lane).toHaveAttribute('data-judge', 'done', { timeout: 20_000 });
  await expect(lane.locator('.tab-lane-stats')).toContainText('×5');
  if (SHOTS) await lane.screenshot({ path: `${SHOTS}/wait-guitar-dark.png` });
  await expect(lane).toHaveAttribute('data-judge', '', { timeout: 5_000 });
});

test('等待模式＋減少動態效果：彈完一組在目標圈外面留一圈不動的圈，停完後收掉', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 520 });
  await page.goto('/dev/tab-lane-game.html?inst=guitar&theme=dark&mode=wait');
  const lane = page.locator('.tab-lane');
  await expect(lane).toHaveAttribute('data-judge', 'done', { timeout: 20_000 });
  if (SHOTS) await lane.screenshot({ path: `${SHOTS}/wait-guitar-reduced.png` });
  await expect(lane).toHaveAttribute('data-judge', '', { timeout: 5_000 });
});

test('減少動態效果：判定字照樣顯示，停完後收掉', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 520 });
  await page.goto('/dev/tab-lane-game.html?inst=guitar&theme=dark&mode=rhythm');
  await expect(page.locator('.tab-lane')).toHaveAttribute('data-judge', 'onTime', { timeout: 20_000 });
  if (SHOTS) await page.locator('.tab-lane').screenshot({ path: `${SHOTS}/rhythm-guitar-reduced.png` });
  // 不一格一格淡出，但停完後還是會收掉
  await expect(page.locator('.tab-lane')).toHaveAttribute('data-judge', '', { timeout: 5_000 });
});

test('手機寬（360px）：判定字放得進判定線左邊，開關不被裁掉', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/dev/tab-lane-game.html?inst=guitar&theme=dark&mode=rhythm');
  const lane = page.locator('.tab-lane');
  await expect(lane).toHaveAttribute('data-judge', 'onTime', { timeout: 20_000 });
  const plate = (await lane.locator('.tab-lane-judge').boundingBox())!;
  expect(plate.x + plate.width).toBeLessThan((await lane.locator('canvas').boundingBox())!.x + Number(await lane.getAttribute('data-hit-x')));
  const box = await lane.getByRole('button', { name: '顯示手指' }).boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(360);
  if (SHOTS) await lane.screenshot({ path: `${SHOTS}/rhythm-guitar-360.png` });
});
