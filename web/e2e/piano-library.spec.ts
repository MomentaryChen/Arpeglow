/** 練習前的兩個畫面：曲庫（接著練、全部、備份）與歌曲頁（手、速度、學／考都在第一眼） */
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test, dropFile, midiFixture, mockPianoApi, startAsPiano, sustainMidiFixture } from './piano-helpers';

const TWO = { name: 'two-hands.mid', mimeType: 'audio/midi', buffer: midiFixture() };
const SUSTAIN = { name: 'sustain.mid', mimeType: 'audio/midi', buffer: sustainMidiFixture() };

const library = (page: Page) => page.getByTestId('piano-library');
const songs = (page: Page) => page.getByRole('region', { name: '全部' });
const card = (page: Page, name: string) => songs(page).getByRole('listitem').filter({ has: page.getByTitle(`開啟 ${name}`) });

async function openLibrary(page: Page, input: 'midi' | 'mic' | 'screen' = 'screen') {
  await mockPianoApi(page);
  await startAsPiano(page, { input });
  await page.goto('/midi');
  // 開發伺服器第一次載入要現編，比較久
  await expect(page.getByTestId('continue-song')).toContainText('歡樂頌', { timeout: 20_000 });
}

/** 開一個檔案（到歌曲頁），再回曲庫等它出現在我的曲子 */
async function addSong(page: Page, file: typeof TWO) {
  await page.getByTestId('midi-file').setInputFiles(file);
  await expect(page.getByTestId('song-title')).toHaveText(file.name.replace('.mid', ''));
  await page.getByRole('button', { name: '回曲庫' }).click();
  await expect(card(page, file.name)).toBeVisible();
}

/** 真的往右捲捲看：scrollWidth 會被 scrollbar-gutter 留的位置蓋掉十幾像素的超出 */
const noSidewaysScroll = async (page: Page) =>
  expect(
    await page.evaluate(() => {
      scrollTo(500, scrollY);
      const wide = [...document.querySelectorAll('.pf-page *')].filter((el) => !el.closest('.roll, .kbd-scroll, .shelf-strip, .shelf-pile, .shelf-tabs') && el.getBoundingClientRect().right > document.body.clientWidth + 0.5);
      return { x: scrollX, wide: wide.map((el) => el.className) };
    }),
  ).toEqual({ x: 0, wide: [] });

test('開檔後回曲庫，點卡片任何地方都能再打開', async ({ page }) => {
  await openLibrary(page);
  await expect(library(page)).toContainText('這裡還沒有曲子');
  await addSong(page, TWO);
  await addSong(page, SUSTAIN);
  await expect(page.getByTestId('continue-song')).toContainText('sustain');
  // 點卡片左下角的日期，不是曲名
  await card(page, TWO.name).scrollIntoViewIfNeeded();
  const box = (await card(page, TWO.name).boundingBox())!;
  await page.mouse.click(box.x + 30, box.y + box.height - 20);
  await expect(page.getByTestId('song-title')).toHaveText('two-hands');
});

test('檔案拖到曲庫上：看得到提示，放開就打開', async ({ page }) => {
  await openLibrary(page);
  const files = await page.evaluateHandle(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['x'], 'x.mid'));
    return dt;
  });
  await page.dispatchEvent('[data-testid=piano-library]', 'dragover', { dataTransfer: files });
  await expect(page.getByText('放開就開啟這個 MIDI 檔')).toBeVisible();
  await page.dispatchEvent('[data-testid=piano-library]', 'dragleave', { dataTransfer: files });
  await expect(page.getByText('放開就開啟這個 MIDI 檔')).toHaveCount(0);
  await dropFile(page, '[data-testid=continue-song]', TWO);
  await expect(page.getByTestId('song-title')).toHaveText('two-hands');
});

test('釘選排到最前面、可以取消；刪除要先確認', async ({ page }) => {
  await openLibrary(page);
  await addSong(page, TWO);
  await addSong(page, SUSTAIN);
  const first = songs(page).getByRole('listitem').first();
  await expect(first).toContainText('sustain');

  await page.getByRole('button', { name: '釘選 two-hands.mid', exact: true }).click();
  await expect(first).toContainText('two-hands');
  await expect(first.getByRole('button', { name: '取消釘選 two-hands.mid' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '取消釘選 two-hands.mid' }).click();
  await expect(first).toContainText('sustain');
  await expect(page.getByRole('button', { name: /^取消釘選/ })).toHaveCount(0);

  const remove = page.getByRole('button', { name: '刪除 two-hands.mid' });
  for (const name of ['釘選 two-hands.mid', '刪除 two-hands.mid']) {
    const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  page.once('dialog', (d) => void d.dismiss());
  await remove.click();
  await expect(card(page, TWO.name)).toBeVisible();
  page.once('dialog', (d) => {
    expect(d.message()).toContain('two-hands.mid');
    void d.accept();
  });
  await remove.click();
  await expect(card(page, TWO.name)).toHaveCount(0);
  await expect(card(page, SUSTAIN.name)).toBeVisible();
  await expect(library(page)).toBeVisible();
});

test('備份在「更多」裡：匯出後刪掉，匯入就回來；壞掉的檔案會說明', async ({ page }) => {
  await openLibrary(page);
  await addSong(page, TWO);
  await expect(page.getByRole('button', { name: '匯出備份' })).toBeHidden();
  await library(page).getByText('更多', { exact: true }).click();
  await expect(page.getByRole('button', { name: '匯入備份' })).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '匯出備份' }).click()]);
  expect(download.suggestedFilename()).toBe('Arpeglow-我的曲子.json');
  await expect(library(page).getByRole('status')).toHaveText('已匯出 1 首。');
  const backup = await readFile(await download.path());

  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: '刪除 two-hands.mid' }).click();
  await expect(library(page)).toContainText('這裡還沒有曲子');

  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '匯入備份' }).click()]);
  await chooser.setFiles({ name: 'b.json', mimeType: 'application/json', buffer: backup });
  await expect(card(page, TWO.name)).toBeVisible();

  await page.getByLabel('選擇曲子備份檔').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('nope') });
  await expect(library(page).getByRole('status')).toContainText('無法讀取備份檔');
});

for (const [width, height] of [
  [1180, 746],
  [820, 1106],
]) {
  test(`歌曲頁 ${width}×${height}：開始要用的都在第一眼`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openLibrary(page);
    await page.getByTestId('midi-file').setInputFiles(TWO);
    await expect(page.locator('.staff-svg svg').first()).toBeVisible();
    expect(await page.evaluate(() => scrollY)).toBe(0);
    const start = page.getByRole('group', { name: '開始練習' });
    for (const el of [
      page.getByTestId('song-title'),
      start.getByRole('radiogroup', { name: '練習哪隻手' }),
      start.getByRole('group', { name: '開始速度' }),
      start.getByRole('button', { name: /^學（等待）/ }),
      start.getByRole('button', { name: /^考（節奏）/ }),
      start.getByRole('button', { name: /輸入：/ }),
    ]) {
      await expect(el).toBeInViewport({ ratio: 1 });
      expect((await el.boundingBox())!.y).toBeGreaterThanOrEqual(await page.locator('.topbar').evaluate((t) => t.getBoundingClientRect().bottom));
    }
    for (const el of await start.locator('button, label').all()) expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await noSidewaysScroll(page);
  });
}

test('用麥克風時「考」不能按，說明原因', async ({ page }) => {
  await openLibrary(page, 'mic');
  await page.getByTestId('continue-song').click();
  const exam = page.getByRole('button', { name: /^考（節奏）/ });
  await expect(exam).toBeDisabled();
  await expect(exam).toContainText('要接 MIDI 琴才能考');
  await expect(page.getByRole('button', { name: /^學（等待）/ })).toBeEnabled();
});

test('手機直放 375×740：曲庫與歌曲頁都不會左右捲動', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await openLibrary(page);
  await addSong(page, { ...TWO, name: 'A-very-long-file-name-without-any-space-to-break-at-all-1234567890.mid' });
  await library(page).getByText('更多', { exact: true }).click();
  await noSidewaysScroll(page);
  await page.getByTestId('continue-song').click();
  await expect(page.locator('.staff-svg svg').first()).toBeVisible();
  await noSidewaysScroll(page);
});
