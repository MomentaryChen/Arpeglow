/** 鋼琴練習的設定彈窗（四頁）與暫停選單：手機與平板的大小、鍵盤操作、改了有效果而且留著 */
import type { Locator, Page } from '@playwright/test';
import { expect, test, mockPianoApi, startAsPiano, sendMock, midiFixture } from './piano-helpers';

const SHOTS = process.env.SHOTS;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

test.use({ viewport: { width: 1180, height: 746 }, hasTouch: true });

const dialog = (page: Page) => page.getByRole('dialog', { name: '練習設定' });
const pause = (page: Page) => page.getByRole('region', { name: '暫停' });
const tab = (page: Page, name: string) => dialog(page).getByRole('tab', { name, exact: true });
const row = (page: Page, name: string) => dialog(page).getByRole('group', { name, exact: true });

async function openSong(page: Page, { input = 'screen', url = '/midi' }: { input?: 'midi' | 'mic' | 'screen'; url?: string } = {}) {
  await mockPianoApi(page);
  await startAsPiano(page, { input });
  await page.goto(url);
  await expect(page.getByTestId('continue-song')).toContainText('歡樂頌');
  await page.getByTestId('midi-file').setInputFiles({ name: 'two-hands.mid', mimeType: 'audio/midi', buffer: midiFixture() });
  await expect(page.getByTestId('song-title')).toHaveText('two-hands');
}

/** 開始學（等待），停在第一組，再按暫停 */
async function startAndPause(page: Page) {
  await page.getByRole('button', { name: /^學（等待）/ }).tap();
  await expect(page.locator('.practice-caption')).toContainText('等你彈', { timeout: 10_000 });
  await page.getByRole('button', { name: '暫停練習' }).tap();
  await expect(pause(page)).toBeVisible();
}

/** 沒有左右捲動：整頁，和指定的盒子 */
async function noSideways(page: Page, box: Locator) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect(await box.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
}

test('四頁都能用點的和方向鍵換，彈窗大小不變', async ({ page }) => {
  await openSong(page);
  await page.getByRole('button', { name: '練習設定' }).tap();
  const size = await dialog(page).boundingBox();
  const inside = { 聲音: '節拍器', 畫面: '指法', 練法: '自動加速', 琴與麥克風: '換輸入' };
  for (const [name, text] of Object.entries(inside)) {
    await tab(page, name).tap();
    await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
    const panel = dialog(page).getByRole('tabpanel', { name, exact: true });
    await expect(panel.getByText(text, { exact: true })).toBeVisible();
    expect(await tab(page, name).getAttribute('aria-controls')).toBe(await panel.getAttribute('id'));
    expect(await dialog(page).boundingBox()).toEqual(size);
  }
  // 方向鍵：下一頁、頭尾相接；只有選到的分頁在 Tab 鍵的順序裡
  await tab(page, '琴與麥克風').press('ArrowDown');
  await expect(tab(page, '聲音')).toBeFocused();
  await expect(tab(page, '聲音')).toHaveAttribute('aria-selected', 'true');
  for (const name of ['畫面', '練法', '琴與麥克風']) {
    await page.keyboard.press('ArrowRight');
    await expect(tab(page, name)).toBeFocused();
    await expect(dialog(page).getByRole('tabpanel', { name, exact: true })).toBeVisible();
  }
  await page.keyboard.press('ArrowUp');
  await expect(tab(page, '練法')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(tab(page, '聲音')).toBeFocused();
  await expect(dialog(page).locator('[role=tab][tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press('End');
  await expect(tab(page, '琴與麥克風')).toBeFocused();
});

test('每一頁改的值馬上有效，關掉再開還在；Esc 只關彈窗、焦點回到設定鍵、仍然暫停', async ({ page }) => {
  await openSong(page, { url: '/midi?midimock', input: 'midi' });
  // 接上假琴
  await page.getByRole('button', { name: '練習設定' }).tap();
  await tab(page, '琴與麥克風').tap();
  await expect(row(page, '現在用')).toContainText('還沒接上琴');
  await dialog(page).getByRole('button', { name: '接琴與錄音' }).tap();
  const devices = page.getByRole('dialog', { name: '接琴與錄音' });
  await devices.getByRole('button', { name: '連接鋼琴 / 電子琴' }).tap();
  await expect(devices.getByLabel('從琴彈進來（輸入）')).toHaveValue('mock-in');
  await page.keyboard.press('Escape');
  await expect(devices).toBeHidden();
  await expect(dialog(page)).toBeVisible();
  await expect(row(page, '現在用')).toContainText('接上的琴');
  await page.keyboard.press('Escape');

  await startAndPause(page);
  const gear = pause(page).getByRole('button', { name: '設定', exact: true });
  await gear.tap();
  await tab(page, '聲音').tap();
  await dialog(page).getByLabel('節拍器').check();
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.metronome'))).toBe('1');
  await tab(page, '畫面').tap();
  await expect(page.locator('.pf-stage .fall')).toHaveCount(0);
  await dialog(page).getByRole('group', { name: '練習時顯示' }).getByRole('button', { name: '兩個都要' }).click();
  await expect(page.locator('.pf-stage .fall')).toHaveCount(1);
  await tab(page, '練法').tap();
  await row(page, '播放速度').getByRole('button', { name: '放慢' }).tap();
  const rate = (await row(page, '播放速度').locator('b').textContent())!;
  expect(rate).toMatch(/^×0\./);
  await expect(page.locator('.pf-title')).toContainText(rate);
  await dialog(page).getByLabel('左手').check({ force: true });
  await expect(page.locator('.pf-title')).toContainText('左手');
  await dialog(page).getByLabel('自動加速').check();
  await expect(dialog(page).getByLabel('練習人')).toBeVisible();
  await tab(page, '琴與麥克風').tap();
  await dialog(page).getByLabel('電腦發聲').uncheck(); // 預設是開著
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.midiMonitor'))).toBe('0');

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(gear).toBeFocused();
  await expect(pause(page)).toBeVisible();
  // 兩份「手」同名：暫停選單上那份不會被彈窗的取消
  await expect(pause(page).getByLabel('左手')).toBeChecked();
  await expect(pause(page).getByRole('group', { name: '速度' })).toContainText(rate);
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.loopCoach'))).toBe('1');

  await page.keyboard.press('Enter');
  await expect(dialog(page).getByLabel('電腦發聲')).not.toBeChecked();
  await tab(page, '聲音').tap();
  await expect(dialog(page).getByLabel('節拍器')).toBeChecked();
  await tab(page, '畫面').tap();
  await expect(dialog(page).getByRole('group', { name: '練習時顯示' }).getByRole('button', { name: '兩個都要' })).toHaveAttribute('aria-pressed', 'true');
  await tab(page, '練法').tap();
  await expect(dialog(page).getByLabel('左手')).toBeChecked();
  await expect(dialog(page).getByLabel('自動加速')).toBeChecked();
  await expect(row(page, '播放速度')).toContainText(rate);

  // 改暱稱時 Esc 只取消改名
  await dialog(page).getByRole('button', { name: '改暱稱' }).tap();
  await dialog(page).getByLabel('練習人暱稱').press('Escape');
  await expect(dialog(page).getByLabel('練習人暱稱')).toHaveCount(0);
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(gear).toBeFocused();
  await expect(pause(page)).toBeVisible();
});

test('彈窗開著時校準延遲：琴按的鍵算得到；關掉彈窗就取消', async ({ page }) => {
  await openSong(page, { url: '/midi?midimock', input: 'midi' });
  await page.getByRole('button', { name: '練習設定' }).tap();
  await tab(page, '琴與麥克風').tap();
  await dialog(page).getByRole('button', { name: '接琴與錄音' }).tap();
  await page.getByRole('dialog', { name: '接琴與錄音' }).getByRole('button', { name: '連接鋼琴 / 電子琴' }).tap();
  await expect(page.getByLabel('從琴彈進來（輸入）')).toHaveValue('mock-in');
  await page.keyboard.press('Escape');
  await tab(page, '練法').tap();
  const latency = dialog(page).getByRole('group', { name: '節奏延遲校準' });
  await latency.getByRole('button', { name: '校準延遲' }).tap();
  const status = latency.locator('.calibration-status');
  await expect(status).toContainText('0 / ');
  await expect(status).toBeInViewport({ ratio: 1 });
  const first = await page.evaluate(() => (window as unknown as { __pianoCalibration: { clicksPerf(): number[] } }).__pianoCalibration.clicksPerf()[0]);
  await page.waitForFunction((t) => performance.now() > t, first);
  await sendMock(page, [0x90, 60, 100]);
  await sendMock(page, [0x80, 60, 0]);
  await expect(status).toContainText('1 / ');
  await shot(page, 'calibrating-1180');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '練習設定' }).tap();
  await expect(latency.getByRole('button', { name: '校準延遲' })).toBeVisible();
  await expect(status).toBeHidden();
});

test('用麥克風時：考的設定換成說明，按一下到琴與麥克風', async ({ page }) => {
  await openSong(page, { input: 'mic' });
  await page.getByRole('button', { name: '練習設定' }).tap();
  await tab(page, '練法').tap();
  await expect(dialog(page).getByRole('heading', { name: '考（節奏）' })).toBeVisible();
  await expect(dialog(page).getByRole('radiogroup', { name: '節奏判定' })).toHaveCount(0);
  await expect(dialog(page)).toContainText('麥克風抓不準早晚');
  for (const [width, height] of [[375, 740], [844, 340]]) {
    await page.setViewportSize({ width, height });
    await dialog(page).getByRole('button', { name: '去換輸入' }).scrollIntoViewIfNeeded();
    await noSideways(page, dialog(page).getByRole('tabpanel'));
    await shot(page, `mic-${width}`);
  }
  await dialog(page).getByRole('button', { name: '去換輸入' }).tap();
  await expect(tab(page, '琴與麥克風')).toBeFocused();
  await expect(row(page, '現在用')).toContainText('麥克風');
});

for (const [width, height] of [[844, 340], [1180, 746], [375, 740], [820, 1106]]) {
  test(`暫停選單 ${width}x${height}：放得下、譜看得到、換手還是停著`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openSong(page);
    await startAndPause(page);
    const panel = pause(page);
    await expect(panel.getByRole('button', { name: '繼續練習' })).toBeFocused();
    // 最寬的狀態：有循環、放慢
    await panel.getByRole('button', { name: '循環這一小節' }).tap();
    await expect(panel.getByRole('button', { name: /^取消循環/ })).toBeVisible();
    await panel.getByRole('button', { name: '放慢' }).tap();
    await panel.getByLabel('右手').check({ force: true });
    await page.waitForTimeout(400);
    await expect(panel).toBeVisible();
    await expect(panel.getByLabel('右手')).toBeChecked();
    await expect(page.locator('.pf-title')).toContainText('右手');
    await expect(page.getByRole('group', { name: '跟彈練習' }).getByRole('button', { name: '繼續練習' })).toBeVisible();

    await noSideways(page, panel);
    const p = (await panel.boundingBox())!;
    expect(p.y + p.height).toBeLessThanOrEqual(height + 0.5);
    for (const b of await panel.locator('button, .toggle-group label').all()) {
      const r = (await b.boundingBox())!;
      expect(r.height, (await b.textContent())!).toBeGreaterThanOrEqual(44);
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(width);
      expect(r.y + r.height).toBeLessThanOrEqual(height);
    }
    // 譜整份在選單上面，沒有被蓋住
    const s = (await page.locator('.focus-staff .staff-view').boundingBox())!;
    expect(s.height).toBeGreaterThan(100);
    expect(s.y + s.height).toBeLessThanOrEqual(p.y + 1);
    expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.focus-staff'), [s.x + s.width / 2, s.y + s.height / 2])).toBe(true);
    await shot(page, `pause-${width}`);

    await panel.getByRole('button', { name: '設定', exact: true }).tap();
    for (const [i, name] of ['聲音', '畫面', '練法', '琴與麥克風'].entries()) {
      await tab(page, name).tap();
      const panelBox = dialog(page).getByRole('tabpanel');
      await noSideways(page, panelBox);
      await shot(page, `set-${width}-${i}`);
      if (SHOTS && name === '練法') {
        await panelBox.evaluate((e) => e.scrollTo(0, 9999));
        await shot(page, `set-${width}-${i}b`);
      }
    }
    const d = (await dialog(page).boundingBox())!;
    expect(d.y + d.height).toBeLessThanOrEqual(height);
    await page.keyboard.press('Escape');
    await panel.getByRole('button', { name: '繼續練習' }).tap();
    await expect(panel).toHaveCount(0);
  });
}
