/**
 * 和弦跟彈（/chords/play）。一律無視窗。
 * - 示範曲〈小星星〉：預備拍、和弦往前走、暫停。
 * - 360px 手機版面：不會橫向捲動、按鈕至少 44px。
 * - ?id=：先在 IndexedDB 放一份和弦譜（跟「我的和弦譜」同一個格式），再打開。
 * 設定 CHORD_PLAY_SHOTS=<資料夾> 會順便存截圖。
 */
import { expect, test, type Page } from '@playwright/test';
import { closeDialog, leaveStage, openSettings, player } from './chord-page';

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
  // 第一個和弦 4 拍：下一個是 G，剩幾拍跟播放位置對得上
  await expect(page.getByTestId('cp-next')).toHaveText('G');
  const [left, at] = await page.evaluate(() => [
    document.querySelector('[data-testid="cp-countdown"]')?.textContent,
    Number(document.querySelector('[data-testid="chord-play"]')?.getAttribute('data-beat')),
  ]);
  expect(left).toBe(`再 ${4 - Number(at)} 拍`);
  await expect(player(page)).toHaveAttribute('data-event', '1', { timeout: 6000 });
  await expect(page.getByTestId('cp-current')).toHaveText('G');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/play-desktop-playing.png` });

  // 點過「快一點」之後，空白鍵還是暫停（不是再按一次那顆按鈕）
  await page.getByRole('button', { name: '快一點' }).click();
  await expect(page.getByTestId('cp-tempo')).toContainText('125');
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
  // 點完譜，空白鍵就是播放 / 暫停
  await page.keyboard.press('Space');
  await expect(player(page)).toHaveAttribute('data-playing', 'true');
  await page.keyboard.press('Space');
  await expect(player(page)).toHaveAttribute('data-playing', 'false');
  await leaveStage(page);
  await page.getByRole('button', { name: /滿天/ }).first().click();
  await openSettings(page);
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

test('360px 手機：第一次先看到開始前準備；之後和弦與播放鍵在第一個畫面裡', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  // 第一次：狀態燈在第一個畫面裡，準備卡在播放鍵前面
  await page.goto('/chords/play?demo=twinkle');
  await expect(page.getByTestId('prepare-status')).toBeInViewport();
  const cardY = (await page.getByTestId('prepare-card').boundingBox())!.y;
  expect(cardY).toBeLessThan((await page.getByTestId('cp-play').boundingBox())!.y);
  const smallInCard = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.pc-card button, .pc-card a, .pc-status button')]
      .filter((el) => el.offsetParent !== null)
      .map((el) => ({ text: el.textContent?.trim().slice(0, 20), w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height }))
      .filter((r) => r.w < 44 || r.h < 44),
  );
  expect(smallInCard).toEqual([]);
  // 通過過準備以後（只留一行狀態燈）
  await page.evaluate(() => localStorage.setItem('yt2midi.stringPrepare', JSON.stringify({ guitar: { passedAt: 1, tune: 'in' } })));
  await page.reload();
  await expect(page.getByTestId('cp-current')).toHaveText('C');
  await expect(page.getByTestId('prepare-card')).toHaveCount(0);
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
    await openSettings(page);
    await page.screenshot({ path: `${SHOTS}/play-360-settings.png`, fullPage: true });
    // 深色主題
    await page.evaluate(() => localStorage.setItem('yt2midi.theme', 'dark'));
    await page.reload();
    await expect(page.getByTestId('cp-current')).toHaveText('C');
    await page.screenshot({ path: `${SHOTS}/play-360-dark.png` });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({ path: `${SHOTS}/play-desktop-dark.png` });
    await page.getByTestId('cp-play').click();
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
  // 吉他模式：和弦圖跟著網站的樂器（吉他）
  await expect(page.getByRole('img', { name: /^吉他 Am 和弦：/ }).first()).toBeVisible();
  await openSettings(page);
  await page.getByRole('radio', { name: '烏克麗麗' }).click();
  await expect(page.getByRole('img', { name: /^烏克麗麗 Am 和弦：/ }).first()).toBeVisible();

  // 預備拍關掉：直接開始，Am → Dm（跳過 Xyz）
  await page.getByRole('button', { name: /預備拍/ }).click();
  await closeDialog(page);
  await page.getByTestId('cp-play').click();
  // 3/4 拍：舞台上三拍
  await expect(page.locator('.cp-beat')).toHaveCount(3);
  await expect(player(page)).toHaveAttribute('data-event', '1', { timeout: 4000 });
  await expect(page.getByTestId('cp-current')).toHaveText('Dm');
  // 彈完會停下來
  await expect(page.getByTestId('cp-status')).toHaveText(/彈完了/, { timeout: 8000 });
  // 彈完：再練一次、放慢再練（慢一格速度，直接開始）
  await expect(page.getByTestId('cp-again')).toBeVisible();
  await expect(page.getByTestId('cp-slower')).toContainText('195 BPM');
  await page.getByTestId('cp-slower').click();
  await expect(page.getByTestId('cp-tempo')).toContainText('195');
  await expect(player(page)).toHaveAttribute('data-playing', 'true');
  await expect(page.getByTestId('cp-after')).toHaveCount(0);
  await expect(page.getByTestId('cp-status')).toHaveText(/彈完了/, { timeout: 8000 });
  await page.getByTestId('cp-again').click();
  await expect(player(page)).toHaveAttribute('data-playing', 'true');
  await expect(page.getByTestId('cp-tempo')).toContainText('195');
  await expectNoMidi(page);
});

test('?id= 的譜裡沒有和弦：說明怎麼寫', async ({ page }) => {
  await seedSheet(page, { id: 'e2e-empty', title: '空的', text: '只有歌詞\n沒有和弦', createdAt: 1, updatedAt: 1 });
  await page.goto('/chords/play?id=e2e-empty');
  await expect(page.getByTestId('cp-empty')).toBeVisible();
  await expect(page.getByRole('link', { name: '編輯這份和弦譜' })).toHaveAttribute('href', '/chords/edit?id=e2e-empty');
});

test('360px 播放中：長的譜自動捲動，目前這一行一直在畫面裡', { tag: '@slow' }, async ({ page }) => {
  const lines = Array.from({ length: 30 }, (_, i) => `[C]第 ${i + 1} 行[G]歌詞`).join('\n');
  await seedSheet(page, { id: 'e2e-long', title: '很長的歌', text: `{tempo: 240}\n{beats: 1}\n${lines}`, createdAt: 1, updatedAt: 1 });
  await page.evaluate(() => localStorage.setItem('yt2midi.chordPlay', JSON.stringify({ countIn: false, stageView: { guitar: 'full' } })));
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/chords/play?id=e2e-long');
  await page.getByTestId('cp-play').click();
  await expect(player(page)).toHaveAttribute('data-view', 'stage');
  const inView = async () =>
    page.evaluate(() => {
      const line = document.querySelector('.cp-line.is-now')?.getBoundingClientRect();
      const box = document.querySelector('.cp-full-sheet')?.getBoundingClientRect();
      if (!line || !box) return false;
      return line.top >= box.top - 1 && line.bottom <= box.bottom + 1 && line.bottom <= innerHeight && line.top >= 0;
    });
  for (const target of [10, 30, 50]) {
    await expect(player(page)).toHaveAttribute('data-event', new RegExp(`^(${target}|${target + 1}|${target + 2}|${target + 3})$`), { timeout: 10000 });
    // 平滑捲動需要一點時間
    await expect.poll(inView, { timeout: 2000 }).toBe(true);
  }
  await expect(page.getByTestId('cp-play')).toBeInViewport();
  await expect(page.getByTestId('cp-current')).toBeInViewport();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/play-360-compact.png` });
  await page.getByTestId('cp-play').click();
  await leaveStage(page);
  await expect(player(page)).toHaveAttribute('data-view', 'song');
});

test('和弦圖：封閉、起始格與手指都寫在說明裡；移調後換按法', async ({ page }) => {
  await seedSheet(page, { id: 'e2e-shapes', title: '按法', text: '| F |\n| C#m |\n| Bb |', createdAt: 1, updatedAt: 1 });
  await page.goto('/chords/play?id=e2e-shapes');
  await expect(page.getByRole('img', { name: /^吉他 F 和弦：食指封閉第 1 格（6 到 1 弦）/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /^吉他 C#m 和弦：從第 4 格起；/ })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/play-desktop-barre.png` });
  await page.locator('.cp-line', { hasText: 'C#m' }).click();
  await expect(page.getByTestId('cp-current')).toHaveText('C#m');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/play-desktop-basefret.png` });
  await page.goto('/chords/play?demo=twinkle');
  await openSettings(page);
  await page.getByRole('button', { name: '升半音' }).click();
  await expect(page.getByTestId('cp-current')).toHaveText('Db');
  await expect(page.getByRole('img', { name: /^吉他 Db 和弦：/ }).first()).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/play-desktop-db.png` });
});

test('和弦聲開關：預設開著，關掉之後記在 yt2midi.chordPlay，重新整理還是關的', async ({ page }) => {
  await page.goto('/chords/play?demo=twinkle');
  await openSettings(page);
  const toggle = page.getByRole('button', { name: /^和弦聲/ });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  // 開關在節拍器旁邊
  await expect(page.locator('.cp-settings .cp-toggle').nth(1)).toContainText('節拍器聲音');
  await expect(page.locator('.cp-settings .cp-toggle').nth(2)).toContainText('和弦聲');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('yt2midi.chordPlay') ?? '{}'));
  expect(saved.chordSound).toBe(false);
  expect(saved.metronome).toBe(true);
  await page.reload();
  await openSettings(page);
  await expect(page.getByRole('button', { name: /^和弦聲/ })).toHaveAttribute('aria-pressed', 'false');
  await closeDialog(page);
  // 關著也能照常播放、暫停
  await page.getByTestId('cp-play').click();
  await expect(player(page)).toHaveAttribute('data-playing', 'true');
  await page.getByTestId('cp-play').click();
  await expect(player(page)).toHaveAttribute('data-playing', 'false');
});

/** 數刷了幾根弦：每根弦是一個 AudioBufferSourceNode（節拍器用的是 OscillatorNode，不算在內） */
async function countStrings(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __strings: number };
    w.__strings = 0;
    const orig = AudioContext.prototype.createBufferSource;
    AudioContext.prototype.createBufferSource = function (this: AudioContext) {
      w.__strings++;
      return orig.call(this);
    };
  });
  return () => page.evaluate(() => (window as unknown as { __strings: number }).__strings);
}

test('試聽（?listen=1）：不數預備拍、和弦聲一定開、節拍器預設關，畫面一樣跟著走；切回練習照平常設定', async ({ page }) => {
  const strings = await countStrings(page);
  // 平常把和弦聲關掉：試聽還是要有聲音
  await page.addInitScript(() => localStorage.setItem('yt2midi.chordPlay', JSON.stringify({ chordSound: false, metronome: true })));
  await page.goto('/chords/play?demo=twinkle&listen=1');
  await expect(player(page)).toHaveAttribute('data-mode', 'listen');
  await expect(page.getByTestId('cp-listen-note')).toHaveText('試聽中：只會彈出和弦伴奏，沒有旋律');
  await expect(page.getByRole('radio', { name: '試聽' })).toHaveAttribute('aria-checked', 'true');
  await openSettings(page);
  const chordSound = page.getByRole('button', { name: /^和弦聲/ });
  await expect(chordSound).toHaveAttribute('aria-pressed', 'true');
  await expect(chordSound).toBeDisabled();
  await expect(page.getByRole('button', { name: /^節拍器聲音/ })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: /^預備拍/ })).toBeDisabled();
  await closeDialog(page);

  for (let i = 0; i < 8; i++) await page.getByRole('button', { name: '快一點' }).click();
  await page.getByTestId('cp-play').click();
  await expect(player(page)).toHaveAttribute('data-playing', 'true');
  // 沒有預備拍：馬上就是第一個和弦
  await expect(page.getByTestId('cp-countin')).toHaveCount(0);
  await expect(page.getByTestId('cp-status')).toHaveText('試聽中');
  await expect(player(page)).toHaveAttribute('data-event', '1', { timeout: 4000 });
  await expect(page.getByTestId('cp-current')).toHaveText('G');
  // 真的有刷弦（C 五根弦起跳）
  expect(await strings()).toBeGreaterThanOrEqual(5);

  // 切回練習：停下來，設定回到平常（和弦聲關、節拍器開），試聽本身不存
  await openSettings(page);
  await page.getByRole('radio', { name: '練習', exact: true }).click();
  await expect(player(page)).toHaveAttribute('data-mode', 'practice');
  await expect(player(page)).toHaveAttribute('data-playing', 'false');
  await expect(page.getByTestId('cp-listen-note')).toHaveCount(0);
  await expect(chordSound).toHaveAttribute('aria-pressed', 'false');
  await expect(chordSound).toBeEnabled();
  await expect(page.getByRole('button', { name: /^節拍器聲音/ })).toHaveAttribute('aria-pressed', 'true');
  const saved = await page.evaluate(() => localStorage.getItem('yt2midi.chordPlay') ?? '');
  expect(saved).not.toContain('listen');
});

test('練習模式按「試聽」：直接開始聽，不數預備拍', async ({ page }) => {
  const strings = await countStrings(page);
  await page.goto('/chords/play?demo=twinkle');
  await expect(player(page)).toHaveAttribute('data-mode', 'practice');
  await expect(page.getByTestId('cp-status')).toContainText('試聽');
  await page.getByTestId('cp-listen').click();
  await expect(player(page)).toHaveAttribute('data-mode', 'listen');
  await expect(player(page)).toHaveAttribute('data-playing', 'true');
  await expect(page.getByTestId('cp-countin')).toHaveCount(0);
  await expect(page.getByTestId('cp-listen-note')).toBeVisible();
  await expect.poll(strings, { timeout: 3000 }).toBeGreaterThanOrEqual(5);
  await page.keyboard.press('Space');
  await expect(player(page)).toHaveAttribute('data-playing', 'false');
});

test('360px 試聽中：不會橫向捲動，仍看得到「試聽中」', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/chords/play?demo=twinkle&listen=1');
  await page.getByTestId('cp-play').click();
  await expect(player(page)).toHaveAttribute('data-playing', 'true');
  await expect(page.getByTestId('cp-listen-note')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('首頁：示範曲按鈕打開跟彈；開始練習到練習頁，貼上和弦譜打開編輯器', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: '開始練示範曲〈小星星〉' }).click();
  await expect(page).toHaveURL(/\/chords\/play\?demo=twinkle$/);
  await expect(page.getByRole('heading', { level: 1, name: '小星星' })).toBeVisible();
  await page.goto('/');
  await page.locator('main').getByRole('link', { name: '開始練習', exact: true }).click();
  await expect(page).toHaveURL(/\/chords$/);
  await page.getByRole('link', { name: '貼上和弦譜', exact: true }).click();
  await expect(page).toHaveURL(/\/chords\/edit$/);
});

test('首頁的三個和弦圖來自和弦庫（吉他 F 用簡單按法）', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('img', { name: /^吉他 C 和弦：6 弦不彈、5 弦第 3 格無名指/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /^吉他 F 和弦：食指封閉第 1 格（2 到 1 弦）；6 弦不彈、5 弦不彈、4 弦第 3 格無名指/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /^吉他 G 和弦：6 弦第 3 格/ })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/home-guitar.png` });
  await page.evaluate(() => localStorage.setItem('yt2midi.instrument', 'ukulele'));
  await page.reload();
  await expect(page.getByRole('img', { name: /^烏克麗麗 C 和弦：4 弦空弦、3 弦空弦、2 弦空弦、1 弦第 3 格無名指/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /^烏克麗麗 F 和弦：/ })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/home-ukulele.png` });
});

test('這一段每個和弦：改主歌成 2 拍，副歌不變，存回我的和弦譜', async ({ page }) => {
  await seedSheet(page, {
    id: 'e2e-beats',
    title: '分段拍數',
    text: '前奏:\n| C | G |\n\n[Em]主歌[C]一句\n[G]主歌[D]兩句\n\n[G]副歌[Em]一句',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  await page.goto('/chords/play?id=e2e-beats');
  const select = page.getByTestId('cp-block-beats');
  await openSettings(page);
  // 一開始在前奏：小節線寫的，不能改
  await expect(select).toBeDisabled();
  await closeDialog(page);
  await page.locator('[data-line]', { hasText: /主歌.*一句/ }).click();
  await openSettings(page);
  await expect(select).toHaveValue('4');
  await select.selectOption('2');
  await closeDialog(page);
  // 跳回主歌第一句的開頭（前奏 2 小節 = 8 拍）
  await expect(player(page)).toHaveAttribute('data-beat', '8');
  // 主歌前面寫上 2 拍，副歌前面補回 4 拍；副歌從 8 + 2×4 = 16 拍開始
  await expect(page.locator('.cp-beats-mark')).toHaveText(['以下每個和弦 2 拍', '以下每個和弦 4 拍']);
  await page.locator('[data-line]', { hasText: /副歌.*一句/ }).click();
  await expect(player(page)).toHaveAttribute('data-beat', '16');
  await openSettings(page);
  await expect(select).toHaveValue('4');
  // 重新整理：存回去了
  await page.reload();
  await page.locator('[data-line]', { hasText: /主歌.*兩句/ }).click();
  await openSettings(page);
  await expect(select).toHaveValue('2');
  await expect(player(page)).toHaveAttribute('data-beat', '12');
});

test('示範曲沒有「這一段每個和弦」（不能存）', async ({ page }) => {
  await page.goto('/chords/play?demo=twinkle');
  await openSettings(page);
  await expect(page.getByTestId('cp-block-beats')).toHaveCount(0);
});

test('這一行各別的和弦：副歌的 C、D 各 2 拍，其他不變，存回我的和弦譜', async ({ page }) => {
  await seedSheet(page, {
    id: 'e2e-own-beats',
    title: '混合拍數',
    text: '[G]第一句[Em7]開頭\n第二[C]句 有兩[D]個 短的[G]和弦\n[Em]第三句',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  await page.goto('/chords/play?id=e2e-own-beats');
  const second = page.locator('[data-line]', { hasText: '有兩' });
  const third = page.locator('[data-line]', { hasText: '第三句' });
  await second.click();
  await openSettings(page);
  await page.getByLabel('第 1 個和弦 C 幾拍').selectOption('2');
  await page.getByLabel('第 2 個和弦 D 幾拍').selectOption('2');
  await expect(page.getByLabel('第 3 個和弦 G 幾拍')).toHaveValue('4');
  await expect(page.getByTestId('cp-block-beats')).toHaveValue('4');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/own-beats.png` });
  await closeDialog(page);
  await expect(player(page)).toHaveAttribute('data-beat', '8');
  await expect(page.locator('.cp-chord-beats')).toHaveText(['2 拍', '2 拍']);
  await third.click();
  await expect(player(page)).toHaveAttribute('data-beat', '16');
  await page.reload();
  await expect(page.locator('.cp-chord-beats')).toHaveText(['2 拍', '2 拍']);
  await third.click();
  await expect(player(page)).toHaveAttribute('data-beat', '16');
});
