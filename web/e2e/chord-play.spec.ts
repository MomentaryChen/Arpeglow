/**
 * 和弦跟彈（/chords/play）。一律無視窗。
 * - 示範曲〈小星星〉：預備拍、和弦往前走、暫停。
 * - 360px 手機版面：不會橫向捲動、按鈕至少 44px。
 * - ?id=：先在 IndexedDB 放一份和弦譜（跟「我的和弦譜」同一個格式），再打開。
 * 設定 CHORD_PLAY_SHOTS=<資料夾> 會順便存截圖。
 */
import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.CHORD_PLAY_SHOTS;

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  // 吉他模式（和弦模式）：跟從首頁選吉他一樣
  await page.addInitScript(() => {
    try {
      if (!localStorage.getItem('yt2midi.instrument')) localStorage.setItem('yt2midi.instrument', 'guitar');
    } catch {}
  });
});

const player = (page: Page) => page.getByTestId('chord-play');

async function expectNoMidi(page: Page) {
  await expect(page.locator('body')).not.toContainText('MIDI');
  expect(await page.title()).not.toContain('MIDI');
}

async function seedSheet(page: Page, record: Record<string, unknown>) {
  await page.goto('/tuner');
  await page.evaluate(
    (rec) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('arpeglow-chord-sheets', 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains('sheets')) req.result.createObjectStore('sheets', { keyPath: 'id' });
        };
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('sheets', 'readwrite');
          tx.objectStore('sheets').put(rec);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    record,
  );
}

test('示範曲：預備拍、和弦往前走、暫停', async ({ page }) => {
  await page.goto('/chords/play?demo=twinkle');
  await expect(page.getByRole('heading', { level: 1, name: '小星星' })).toBeVisible();
  await expect(page.getByTestId('cp-current')).toHaveText('C');
  await expect(page.getByTestId('cp-next')).toHaveText('G');
  await expect(page.getByTestId('cp-countdown')).toHaveText('4 拍後');
  await expect(page.getByRole('img', { name: /^吉他 C 和弦：/ }).first()).toBeVisible();
  await expect(page.getByTestId('cp-tempo')).toContainText('80');
  await expectNoMidi(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/play-desktop-ready.png`, fullPage: true });

  // 加快一點，測試比較快
  for (let i = 0; i < 8; i++) await page.getByRole('button', { name: '快一點' }).click();
  await expect(page.getByTestId('cp-tempo')).toContainText('120');

  await page.getByTestId('cp-play').click();
  await expect(player(page)).toHaveAttribute('data-playing', 'true');
  // 預備拍：數 4 拍
  await expect(page.getByTestId('cp-countin')).toBeVisible();
  await expect(player(page)).toHaveAttribute('data-countin', /^[1-4]$/);
  await expect(page.getByTestId('cp-countdown')).toContainText('拍後開始');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/play-desktop-countin.png` });

  // 預備拍結束，第一個和弦 C，之後換到 G（第 2 個事件）
  await expect(page.getByTestId('cp-countin')).toHaveCount(0, { timeout: 5000 });
  await expect(player(page)).toHaveAttribute('data-event', '1', { timeout: 6000 });
  await expect(page.getByTestId('cp-current')).toHaveText('G');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/play-desktop-playing.png` });

  // 空白鍵暫停（焦點不在按鈕上）
  await page.locator('body').click({ position: { x: 5, y: 300 } });
  await page.keyboard.press('Space');
  await expect(player(page)).toHaveAttribute('data-playing', 'false');
  const event = await player(page).getAttribute('data-event');
  const beat = await player(page).getAttribute('data-beat');
  await page.waitForTimeout(1200);
  await expect(player(page)).toHaveAttribute('data-event', event!);
  await expect(player(page)).toHaveAttribute('data-beat', beat!);
  await expect(page.getByTestId('cp-status')).toHaveText('已暫停');

  // 播放鍵再按一次就繼續（先數預備拍）
  await page.getByTestId('cp-play').click();
  await expect(player(page)).toHaveAttribute('data-playing', 'true');
  await page.getByTestId('cp-play').click();
  await expect(player(page)).toHaveAttribute('data-playing', 'false');
});

test('示範曲：點一行譜就跳到那裡；移調夾與移調改變按法', async ({ page }) => {
  await page.goto('/chords/play?demo=twinkle');
  // 第二行歌詞「滿天都是小星星」從 F 開始
  await page.getByRole('button', { name: /滿天/ }).first().click();
  await expect(page.getByTestId('cp-current')).toHaveText('F');
  await page.getByRole('button', { name: '升半音' }).click();
  await expect(page.getByTestId('cp-transpose')).toContainText('+1');
  await expect(page.getByTestId('cp-current')).toHaveText('Gb');
  // Db 調；夾第 1 格：按回 C 調的 F
  await page.getByTestId('cp-capo').selectOption('1');
  await expect(page.getByTestId('cp-current')).toHaveText('F');
  await expect(page.locator('.cp-sub')).toContainText('移調夾第 1 格');
});

test('找不到的示範曲：友善訊息與回清單的連結', async ({ page }) => {
  await page.goto('/chords/play?demo=nope');
  await expect(page.getByRole('heading', { name: '找不到這首示範曲' })).toBeVisible();
  await expect(page.getByRole('link', { name: '回和弦譜清單' })).toHaveAttribute('href', '/chords');
  await page.goto('/chords/play?id=does-not-exist');
  await expect(page.getByRole('heading', { name: '找不到這份和弦譜' })).toBeVisible();
});

test('360px 手機：不會橫向捲動，控制按鈕至少 44px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/chords/play?demo=twinkle');
  await expect(page.getByTestId('cp-current')).toHaveText('C');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.cp-root button, .cp-root select, .cp-root summary, .cp-back')]
      .filter((el) => el.offsetParent !== null)
      .map((el) => ({ text: el.textContent?.trim().slice(0, 20), w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height }))
      .filter((r) => r.w < 44 || r.h < 44),
  );
  expect(small).toEqual([]);
  // 現在的和弦圖、播放鍵在第一個畫面裡
  await expect(page.getByTestId('cp-play')).toBeInViewport();
  await expect(page.getByRole('img', { name: /^吉他 C 和弦：/ }).first()).toBeInViewport();
  if (SHOTS) {
    await page.screenshot({ path: `${SHOTS}/play-360-ready.png` });
    await page.getByTestId('cp-play').click();
    await expect(player(page)).toHaveAttribute('data-event', /^[1-9]/, { timeout: 8000 });
    await page.screenshot({ path: `${SHOTS}/play-360-playing.png` });
    await page.getByTestId('cp-play').click();
    await page.locator('.cp-settings > summary').click();
    await page.screenshot({ path: `${SHOTS}/play-360-settings.png`, fullPage: true });
    // 深色主題
    await page.evaluate(() => localStorage.setItem('yt2midi.theme', 'dark'));
    await page.reload();
    await expect(page.getByTestId('cp-current')).toHaveText('C');
    await page.screenshot({ path: `${SHOTS}/play-360-dark.png` });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({ path: `${SHOTS}/play-desktop-dark.png` });
    await page.getByRole('button', { name: '滿版' }).click();
    await page.screenshot({ path: `${SHOTS}/play-desktop-full.png` });
  }
});

test('?id=：讀 IndexedDB 裡的和弦譜；看不懂的和弦顯示但跳過；烏克麗麗按法', async ({ page }) => {
  await seedSheet(page, {
    id: 'e2e-sheet',
    title: '測試的歌',
    text: '{tempo: 200}\n{time: 3/4}\n[Am]第一[Xyz]句[Dm]歌詞\n| E7 | Am |',
    instrument: 'ukulele',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  await page.goto('/chords/play?id=e2e-sheet');
  await expect(page.getByRole('heading', { level: 1, name: '測試的歌' })).toBeVisible();
  await expect(page.getByTestId('cp-invalid')).toContainText('Xyz');
  await expect(page.locator('.cp-chord.is-invalid')).toHaveText('Xyz');
  await expect(page.getByTestId('cp-tempo')).toContainText('200');
  await expect(page.locator('.cp-beat')).toHaveCount(3);
  // 吉他模式：和弦圖跟著網站的樂器（吉他）
  await expect(page.getByRole('img', { name: /^吉他 Am 和弦：/ }).first()).toBeVisible();
  await page.getByRole('radio', { name: '烏克麗麗' }).click();
  await expect(page.getByRole('img', { name: /^烏克麗麗 Am 和弦：/ }).first()).toBeVisible();

  // 預備拍關掉：直接開始，Am → Dm（跳過 Xyz）
  await page.getByRole('button', { name: /預備拍/ }).click();
  await page.getByTestId('cp-play').click();
  await expect(player(page)).toHaveAttribute('data-event', '1', { timeout: 4000 });
  await expect(page.getByTestId('cp-current')).toHaveText('Dm');
  // 彈完會停下來
  await expect(page.getByTestId('cp-status')).toHaveText(/彈完了/, { timeout: 8000 });
  await expectNoMidi(page);
});

test('?id= 的譜裡沒有和弦：說明怎麼寫', async ({ page }) => {
  await seedSheet(page, { id: 'e2e-empty', title: '空的', text: '只有歌詞\n沒有和弦', createdAt: 1, updatedAt: 1 });
  await page.goto('/chords/play?id=e2e-empty');
  await expect(page.getByTestId('cp-empty')).toBeVisible();
  await expect(page.getByRole('link', { name: '編輯這份和弦譜' })).toHaveAttribute('href', '/chords/edit?id=e2e-empty');
});
