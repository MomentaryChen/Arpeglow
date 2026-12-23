/**
 * 示範曲（歡樂頌，C 大調）的調號：五線譜與全譜都沒有調號，F 前面也沒有還原記號；移調後調號跟著移。
 * 以前猜成 G 大調：譜號旁多一個升記號，每個 F 都帶還原記號。
 */
import { expect, test, mockPianoApi, startAsPiano } from './piano-helpers';
import type { Locator } from '@playwright/test';

/**
 * 譜上畫出的臨時記號數。VexFlow 把符頭、臨時記號、附點畫在同一個 vf-notehead 裡：
 * 附點是圓弧（路徑有 A 指令），扣掉附點與符頭本身，剩下的就是臨時記號
 */
const accidentals = (root: Locator) =>
  root.evaluate((el) =>
    [...el.querySelectorAll('.vf-notehead')].reduce((sum, head) => sum + [...head.querySelectorAll('path')].filter((p) => !/A/.test(p.getAttribute('d') ?? '')).length - 1, 0),
  );

test.use({ viewport: { width: 1280, height: 900 } });

test('示範曲是 C 大調：沒有調號、F 沒有還原記號；移調後調號跟著移', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.goto('/midi');
  await expect(page.locator('.song-stage .midi-info .count')).toContainText('歡樂頌');
  await page.getByRole('group', { name: '顯示方式（可以多選）' }).getByLabel('五線譜').check();
  const staff = page.locator('.roll.staff');
  await expect(staff.locator('.vf-stavenote').first()).toBeAttached();
  await expect(staff).toHaveAttribute('data-fifths', '0');
  expect(await accidentals(staff)).toBe(0);

  await page.getByRole('button', { name: '🎼 全譜' }).click();
  const score = page.getByRole('dialog', { name: '全譜' });
  await expect(score.locator('.vf-stavenote').first()).toBeAttached();
  await expect(score.locator('.vf-keysignature path')).toHaveCount(0);
  expect(await accidentals(score)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(score).toHaveCount(0);

  // 升兩個半音：D 大調（兩個升記號），一樣不需要臨時記號
  const up = page.getByRole('button', { name: '升一個半音' });
  await up.click();
  await up.click();
  await expect(staff).toHaveAttribute('data-fifths', '2');
  await expect(staff.locator('.vf-stavenote').first()).toBeAttached();
  expect(await accidentals(staff)).toBe(0);
});
