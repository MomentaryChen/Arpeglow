/** 跟彈頁（/chords/play）的共用動作：設定面板開關、離開練習畫面。 */
import { expect, type Page } from '@playwright/test';

export const player = (page: Page) => page.getByTestId('chord-play');

export async function openSettings(page: Page) {
  await page.getByTestId('cp-settings-open').click();
  await expect(page.getByTestId('cp-settings')).toBeVisible();
}

export async function closeDialog(page: Page) {
  await page.getByRole('dialog').getByRole('button', { name: '關閉' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/** 練習畫面 → 譜（或這一輪的結果） */
export async function leaveStage(page: Page) {
  await page.getByTestId('cp-leave').click();
  await expect(page.getByTestId('cp-stage')).toHaveCount(0);
}
