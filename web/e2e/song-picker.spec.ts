/**
 * 「換一首」選單（components/SongPicker.tsx）：/tab、/midi、/chords/play 共用。
 * 電腦從右邊、手機從下面打開；Esc、背景、關閉鈕只關選單，練習停在原地，焦點回到打開它的按鈕；
 * 選一首就載好等你開始（不出聲、不開麥克風）。設定 PICKER_SHOTS=<資料夾> 會順便存截圖。
 */
import { expect, test, type Page } from '@playwright/test';
import ToneMidi from '@tonejs/midi';
import { continueSong, learnButton, midiFixture, mockPianoApi, openMidiFile, pauseMenu, practiceStage, startAsPiano } from './piano-helpers';

const SHOTS = process.env.PICKER_SHOTS;
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 740 };
const LANDSCAPE = { width: 780, height: 360 };
const IPAD = { width: 1024, height: 768 };

const picker = (page: Page) => page.getByRole('dialog', { name: '換一首' });
const song = (page: Page, name: string | RegExp) => picker(page).getByRole('button', { name }).first();

async function shots(page: Page, name: string) {
  if (!SHOTS) return;
  for (const [size, viewport] of Object.entries({ desktop: DESKTOP, phone: PHONE, landscape: LANDSCAPE, ipad: IPAD }))
    for (const theme of ['light', 'dark']) {
      await page.setViewportSize(viewport);
      await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
      await page.waitForTimeout(350);
      await page.screenshot({ path: `${SHOTS}/${name}-${size}-${theme}.png` });
    }
}

/** 選單的位置：電腦貼右邊、手機貼下緣，整個在視窗裡，沒有橫向捲動，按鈕都夠大 */
async function expectPlaced(page: Page) {
  const vp = page.viewportSize()!;
  // 滑進來的動畫跑完：右下角貼齊視窗
  await expect
    .poll(async () => {
      const b = (await picker(page).boundingBox())!;
      return [Math.round(b.x + b.width), Math.round(b.y + b.height)];
    })
    .toEqual([vp.width, vp.height]);
  const b = (await picker(page).boundingBox())!;
  if (vp.width <= 640) {
    expect(b.width).toBe(vp.width);
    expect(b.y).toBeGreaterThan(vp.height * 0.1);
  } else {
    expect(b.width).toBeLessThanOrEqual(420);
    expect(b.height).toBe(vp.height);
  }
  const small = await picker(page).evaluate((d) => [
    ...(d.scrollWidth > d.clientWidth ? ['overflow'] : []),
    ...[...d.querySelectorAll<HTMLElement>('button, a, input:not([hidden])')].filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.outerHTML.slice(0, 90)),
  ]);
  expect(small).toEqual([]);
}

/** 打開、用三種方法關掉：焦點都回到原來的按鈕 */
async function openAndClose(page: Page, button: ReturnType<Page['locator']>) {
  // 用畫面上固定的一塊當尺：開關選單前後，後面的東西一格都不動
  const at = () => page.locator('.preview, .cp-paper, .cp-stage').first().boundingBox();
  await button.scrollIntoViewIfNeeded();
  const before = await at();
  for (const how of ['esc', 'backdrop', 'button'] as const) {
    await button.click();
    await expect(picker(page)).toBeVisible();
    await expectPlaced(page);
    expect(await at()).toEqual(before);
    if (how === 'esc') await page.keyboard.press('Escape');
    else if (how === 'backdrop') await page.mouse.click(5, 5);
    else await picker(page).getByRole('button', { name: '關閉' }).click();
    await expect(picker(page)).toHaveCount(0);
    await expect(button).toBeFocused();
    expect(await at()).toEqual(before);
  }
}

function tinyMidi(pitches: number[]): Buffer {
  const midi = new ToneMidi.Midi();
  const track = midi.addTrack();
  pitches.forEach((p, i) => track.addNote({ midi: p, time: i, duration: 0.8 }));
  return Buffer.from(midi.toArray());
}

async function setupStrings(page: Page, instrument: 'guitar' | 'ukulele' = 'guitar') {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.addInitScript((inst) => {
    const w = window as unknown as { gum: number };
    w.gum = 0;
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { w.gum++; throw new DOMException('denied', 'NotAllowedError'); };
    if (sessionStorage.getItem('e2e-init')) return;
    sessionStorage.setItem('e2e-init', '1');
    localStorage.setItem('yt2midi.instrument', inst);
    localStorage.setItem('yt2midi.showFretboard', '1');
    localStorage.setItem('yt2midi.stringPrepare', JSON.stringify({ [inst]: { passedAt: 1, tune: 'in' } }));
  }, instrument);
}
const gum = (page: Page) => page.evaluate(() => (window as unknown as { gum: number }).gum);
const tabTitle = (page: Page) => page.locator('.song-stage .count');
const openTabFile = (page: Page, name: string, buffer: Buffer) => page.getByTestId('tab-file-input').setInputFiles({ name, mimeType: 'audio/midi', buffer });

for (const [size, viewport] of [['電腦', DESKTOP], ['手機', PHONE], ['手機橫放', LANDSCAPE]] as const) {
  test.describe(size, () => {
    test.use({ viewport });

    test('/tab：練習台下面沒有選曲區；開關選單不動練習台，Esc 只關選單', async ({ page }) => {
      await setupStrings(page);
      await page.goto('/tab?demo=1');
      await expect(tabTitle(page)).toHaveText(/歡樂頌/, { timeout: 20_000 });
      await expect(page.locator('.tab-pick')).toHaveCount(0);
      await openAndClose(page, page.getByTestId('change-song'));

      // 練習中按暫停：全螢幕的那一層也能換，Esc 關掉選單還是停在暫停
      await page.getByTestId('tab-start').click();
      const preview = page.locator('.preview');
      await expect(preview).toHaveAttribute('data-string-phase', 'play', { timeout: 10_000 });
      await page.locator('.player-bar .play').click();
      const pause = page.getByRole('region', { name: '暫停' });
      await openAndClose(page, pause.getByRole('button', { name: '換一首' }));
      await expect(preview).toHaveAttribute('data-string-phase', 'pause');
    });

    test('/midi：歌曲頁與練習的暫停選單都能換，Esc 只關選單', async ({ page }) => {
      await mockPianoApi(page);
      await startAsPiano(page);
      await page.goto('/midi');
      await expect(page.getByTestId('continue-song')).toBeVisible({ timeout: 20_000 });
      await continueSong(page, '歡樂頌');
      await expect(page.locator('.staff-svg svg').first()).toBeVisible({ timeout: 20_000 });
      await openAndClose(page, page.getByTestId('change-song'));
      await learnButton(page).click();
      await page.getByRole('button', { name: '暫停練習' }).click();
      await openAndClose(page, pauseMenu(page).getByRole('button', { name: '換一首' }));
      await expect(pauseMenu(page)).toBeVisible();
      await expect(practiceStage(page)).toBeVisible();
    });

    test('/chords/play：譜上與暫停的練習畫面都能換，Esc 只關選單', async ({ page }) => {
      await setupStrings(page);
      await page.goto('/chords/play?demo=twinkle');
      await openAndClose(page, page.getByTestId('change-song'));
      await page.getByTestId('cp-play').click();
      await expect(page.getByTestId('chord-play')).toHaveAttribute('data-playing', 'true');
      await expect(page.getByTestId('cp-stage-change')).toHaveCount(0);
      await page.getByTestId('cp-play').click();
      const change = page.getByTestId('cp-stage-change');
      // 浮在控制列上緣，整顆在畫面裡
      const b = (await change.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(viewport.width);
      expect(b.height).toBeGreaterThanOrEqual(44);
      await openAndClose(page, change);
      await expect(page.getByTestId('cp-stage')).toBeVisible();
      await expect(page.getByTestId('chord-play')).toHaveAttribute('data-playing', 'false');
    });
  });
}

test('/tab：暫停時換一首，載好等你開始；檔案、我的曲子、刪除、釘選、找譜、轉譜都在選單裡', async ({ page }) => {
  await setupStrings(page);
  // 先在鋼琴頁開一首，存進我的曲子
  await page.goto('/midi');
  await page.getByTestId('midi-file').setInputFiles({ name: 'mine.mid', mimeType: 'audio/midi', buffer: tinyMidi([60, 62, 64]) });
  await expect(page.getByTestId('song-title')).toHaveText('mine');
  await page.goBack();
  await expect(page.getByTestId('continue-song')).toContainText('mine');

  await page.goto('/tab');
  await expect(page.getByRole('region', { name: '開自己的譜' })).toBeVisible();
  await openTabFile(page, 'first.mid', tinyMidi([60, 64]));
  await expect(tabTitle(page)).toHaveText('first');
  await openTabFile(page, 'second.mid', tinyMidi([62, 65]));
  await expect(tabTitle(page)).toHaveText('second');
  await expect(page).toHaveURL(/\?file=/);

  await page.getByTestId('tab-start').click();
  await expect(page.locator('.preview')).toHaveAttribute('data-string-phase', 'play', { timeout: 10_000 });
  await page.locator('.player-bar .play').click();
  await page.getByRole('region', { name: '暫停' }).getByRole('button', { name: '換一首' }).click();
  await expect(page.getByTestId('song-picker-now')).toContainText('second');
  await expect(picker(page).locator('[aria-current]')).toHaveCount(1);
  await expect(picker(page).locator('[aria-current]')).toContainText('second');
  await shots(page, 'tab');
  await page.setViewportSize(DESKTOP);

  await song(page, /^first/).click();
  await expect(picker(page)).toHaveCount(0);
  await expect(tabTitle(page)).toHaveText('first');
  await expect(tabTitle(page)).toBeFocused();
  // 載好等你開始：沒有在播、沒有開麥克風
  await expect(page.locator('.preview')).toHaveAttribute('data-string-phase', 'ready');
  await expect(page.locator('.player-bar .play')).toHaveAttribute('aria-label', '播放');
  expect(await gum(page)).toBe(0);
  await page.reload();
  await expect(tabTitle(page)).toHaveText('first');

  // 我的曲子：釘選、打開、網址；選正在練的那一首只關選單
  await page.getByTestId('change-song').click();
  const pin = picker(page).getByRole('button', { name: '釘選「mine」' });
  await pin.click();
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  await expect(picker(page).getByRole('button', { name: '匯出備份' })).toBeVisible();
  await song(page, /^mine/).click();
  await expect(tabTitle(page)).toHaveText('mine');
  await expect(page).toHaveURL(/\?song=/);
  await page.getByTestId('change-song').click();
  await picker(page).locator('[aria-current]').click();
  await expect(picker(page)).toHaveCount(0);

  // 刪掉最近開過的檔案；其他入口
  await page.getByTestId('change-song').click();
  page.once('dialog', (d) => void d.accept());
  await picker(page).getByRole('button', { name: '刪除「second」' }).click();
  await expect(picker(page).getByRole('button', { name: /second/ })).toHaveCount(0);
  await expect(picker(page).getByRole('link', { name: '從音檔或 YouTube 轉譜' })).toHaveAttribute('href', '/transcribe');
  await expect(picker(page).getByTestId('tab-find-link')).toHaveAttribute('href', '/chords/find?q=mine');
  await expect(picker(page)).toContainText('請只開你有權使用的檔案');

  await expect(picker(page)).toContainText('只存在這個瀏覽器，不會上傳');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), picker(page).getByRole('button', { name: '開檔案' }).click()]);
  await chooser.setFiles([]);
  await expect(picker(page)).toBeVisible();

  // 打不開的檔案：原因寫在選單裡，原來的曲子還在
  await openTabFile(page, 'broken.gp5', Buffer.from('not a tab'));
  await expect(picker(page).getByRole('alert')).toBeVisible();
  await expect(tabTitle(page)).toHaveText('mine');
  // 示範曲
  await song(page, /歡樂頌/).click();
  await expect(page).toHaveURL(/\?demo=1$/);
  await expect(tabTitle(page)).toHaveText(/歡樂頌/);
});

test('/tab：試聽中打開選單會先停；檔案拖到練習台上就開啟', async ({ page }) => {
  await setupStrings(page, 'ukulele');
  await page.goto('/tab?demo=1');
  const play = page.locator('.player-bar .play');
  await play.click();
  await expect(play).toHaveAttribute('aria-label', '暫停');
  await page.getByTestId('change-song').click();
  await expect(picker(page)).toBeVisible();
  await expect(play).toHaveAttribute('aria-label', '播放');
  await page.keyboard.press('Escape');
  await expect(play).toHaveAttribute('aria-label', '播放');
  await expect(page.getByTestId('tab-start')).toBeVisible();

  const data = await page.evaluateHandle((bytes) => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(bytes)], 'dropped.mid', { type: 'audio/midi' }));
    return dt;
  }, [...tinyMidi([60, 67])]);
  await page.locator('.tab-stage').dispatchEvent('dragover', { dataTransfer: data });
  await page.locator('.tab-stage').dispatchEvent('drop', { dataTransfer: data });
  await expect(tabTitle(page)).toHaveText('dropped');
});

test('/midi：試聽中打開會先停；暫停時換一首到新的歌曲頁，返回鍵一次就到曲庫', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.goto('/midi');
  await openMidiFile(page, { name: 'two-hands.mid', buffer: midiFixture() });
  const play = page.locator('.pf-song-player').getByRole('button').first();
  await play.click();
  await expect(play).toHaveAttribute('aria-label', '暫停');
  await page.getByTestId('change-song').click();
  await expect(play).toHaveAttribute('aria-label', '播放');
  await shots(page, 'midi-song');
  await page.setViewportSize(DESKTOP);
  await page.keyboard.press('Escape');

  await learnButton(page).click();
  await page.getByRole('button', { name: '暫停練習' }).click();
  await pauseMenu(page).getByRole('button', { name: '換一首' }).click();
  await expect(page.getByTestId('song-picker-now')).toContainText('two-hands');
  await song(page, /歡樂頌/).click();
  await expect(picker(page)).toHaveCount(0);
  await expect(page.getByTestId('song-title')).toHaveText(/歡樂頌/);
  await expect(page.getByTestId('song-title')).toBeFocused();
  await expect(practiceStage(page)).toHaveCount(0);
  await expect(play).toHaveAttribute('aria-label', '播放');

  // 從選單開檔，再換回我的曲子
  await page.getByTestId('change-song').click();
  await page.getByTestId('picker-midi-file').setInputFiles({ name: 'other.mid', mimeType: 'audio/midi', buffer: tinyMidi([60, 62]) });
  await expect(page.getByTestId('song-title')).toHaveText('other');
  await page.getByTestId('change-song').click();
  await song(page, /^two-hands/).click();
  await expect(page.getByTestId('song-title')).toHaveText('two-hands');
  await page.goBack();
  await expect(page.getByTestId('piano-library')).toBeVisible();
});

test('/tab：成績上打開選單，關掉後成績還在；換一首載好等你開始', async ({ page }) => {
  await setupStrings(page);
  await page.goto('/tab');
  await openTabFile(page, 'two.mid', tinyMidi([60, 64]));
  await page.getByTestId('tab-start').click();
  const result = page.locator('.practice-result');
  await expect(async () => {
    const target = page.locator('.fretboard-cell.target');
    if (!(await result.count()) && (await target.count())) await target.first().click({ force: true, timeout: 500 });
    await expect(result).toContainText('練習完成', { timeout: 250 });
  }).toPass({ timeout: 15_000 });
  await openAndClose(page, page.getByTestId('change-song'));
  await expect(result).toContainText('練習完成');
  await expect(page.locator('.preview')).toHaveAttribute('data-string-phase', 'done');
  await page.getByTestId('change-song').click();
  await song(page, /歡樂頌/).click();
  await expect(tabTitle(page)).toHaveText(/歡樂頌/);
  await expect(page.locator('.preview')).toHaveAttribute('data-string-phase', 'ready');
  await expect(page.locator('.player-bar .play')).toHaveAttribute('aria-label', '播放');
});

test('/chords/play：彈完之後換一首', async ({ page }) => {
  await setupStrings(page);
  await seedSheets(page, 1);
  await page.goto('/chords/play?demo=twinkle');
  await page.getByTestId('cp-play').click();
  // 跳到最後一拍，等它彈完
  await page.getByTestId('cp-seek').press('End');
  await expect(page.getByTestId('cp-again')).toBeVisible({ timeout: 15_000 });
  await openAndClose(page, page.getByTestId('change-song'));
  await expect(page.getByTestId('cp-again')).toBeVisible();
  await page.getByTestId('change-song').click();
  await song(page, /練習曲 1/).click();
  await expect(page.locator('.cp-title')).toHaveText('練習曲 1');
  await expect(page.getByTestId('chord-play')).toHaveAttribute('data-playing', 'false');
});

test('/midi：成績上換一首；選單裡可以回曲庫', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.goto('/midi');
  await openMidiFile(page, { name: 'two.mid', buffer: tinyMidi([60, 62]) });
  await learnButton(page).click();
  for (const p of [60, 62]) {
    await expect(page.locator('.practice-caption')).toContainText('等你彈', { timeout: 10_000 });
    await page.getByRole('button', { name: new RegExp(`^MIDI ${p}(\\D|$)`) }).click({ force: true });
    await page.waitForTimeout(150);
  }
  await expect(page.locator('.practice-result')).toContainText('練習完成', { timeout: 10_000 });
  await openAndClose(page, page.locator('.pf-result').getByRole('button', { name: '換一首' }));
  await expect(page.locator('.practice-result')).toBeVisible();
  await page.locator('.pf-result').getByRole('button', { name: '換一首' }).click();
  await picker(page).getByRole('button', { name: '回曲庫' }).click();
  await expect(picker(page)).toHaveCount(0);
  await expect(page.getByTestId('piano-library')).toBeVisible();
});

async function seedSheets(page: Page, count: number) {
  await page.goto('/chords');
  await page.evaluate(async (n) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('arpeglow-chord-sheets', 1);
      r.onupgradeneeded = () => r.result.objectStoreNames.contains('sheets') || r.result.createObjectStore('sheets', { keyPath: 'id' });
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const tx = db.transaction('sheets', 'readwrite');
    for (let i = 1; i <= n; i++)
      tx.objectStore('sheets').put({ id: `s${i}`, title: `練習曲 ${i}`, text: `{key: G}\n{capo: 2}\n[G]一二[D]三四[Em]五六[C]七八`, createdAt: i, updatedAt: i });
    await new Promise((resolve) => (tx.oncomplete = resolve));
    db.close();
  }, count);
}

test('/chords/play：播放中打開會先停；曲子多時可以找曲名；換過去等你開始，返回鍵回到上一首', async ({ page }) => {
  await setupStrings(page);
  await seedSheets(page, 12);
  await page.goto('/chords/play?demo=twinkle&listen=1');
  const player = page.getByTestId('chord-play');
  await page.getByTestId('cp-play').click();
  await expect(player).toHaveAttribute('data-playing', 'true');
  await page.getByTestId('cp-play').click();
  await page.getByTestId('cp-stage-change').click();
  await expect(page.getByTestId('song-picker-now')).toContainText('小星星');
  await expect(song(page, /練習曲 12/)).toContainText('G 調・移調夾 2・G D Em C');
  await shots(page, 'chords');
  await page.setViewportSize(DESKTOP);
  await picker(page).getByRole('searchbox', { name: '找曲名' }).fill('曲 7');
  await expect(picker(page).locator('.sp-song')).toHaveCount(1);
  await song(page, /練習曲 7/).click();
  await expect(page).toHaveURL(/\/chords\/play\?id=s7$/);
  await expect(page.locator('.cp-title')).toHaveText('練習曲 7');
  await expect(page.locator('.cp-title')).toBeFocused();
  await expect(page.getByTestId('cp-stage')).toHaveCount(0);
  await expect(player).toHaveAttribute('data-playing', 'false');
  await expect(player).toHaveAttribute('data-mode', 'practice');
  expect(await gum(page)).toBe(0);
  await page.goBack();
  await expect(page.locator('.cp-title')).toHaveText('小星星');
});
