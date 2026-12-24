/**
 * 音檔轉 MIDI 的三個畫面：選音檔 → 結果 → 修正，存到我的曲子就到練習頁打開。一律無視窗。
 * 不跑真的模型：轉譜 worker 換成回固定結果的假 worker（transcribe-helpers.ts）。
 */
import { readFile } from 'node:fs/promises';
import tonejs from '@tonejs/midi';
import { expect, mockPianoApi, songTitle, startAsPiano, test } from './piano-helpers';
import { chooseAudio, expectStep, fakeModel, noteCount, openFix, saveButton } from './transcribe-helpers';
import type { Page } from '@playwright/test';

const PITCHES = [60, 61, 62, 63, 64, 65, 66, 67, 68, 72];

async function open(page: Page, instrument = 'piano', prefs: Record<string, string> = {}, path = '/transcribe') {
  await fakeModel(page);
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.addInitScript(
    ([inst, values]) => {
      localStorage.setItem('yt2midi.instrument', inst);
      if (sessionStorage.getItem('e2e-prefs')) return;
      sessionStorage.setItem('e2e-prefs', '1');
      for (const [k, v] of Object.entries(values)) localStorage.setItem(k, v);
    },
    [instrument, prefs] as const,
  );
  await page.goto(path);
}

async function openResult(page: Page, instrument = 'piano', prefs: Record<string, string> = {}, path?: string) {
  await open(page, instrument, prefs, path);
  await chooseAudio(page);
  await expectStep(page, '結果');
  await expect(noteCount(page)).toHaveText('10 個音符');
}

const listen = (page: Page) => page.getByRole('region', { name: '試聽' });
const title = (page: Page) => page.getByTestId('tx-title');

async function downloaded(page: Page) {
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: '下載 MIDI' }).click();
  const d = await waiting;
  const notes = new tonejs.Midi(await readFile(await d.path())).tracks.flatMap((t) => t.notes);
  return { name: d.suggestedFilename(), pitches: notes.map((n) => n.midi).sort((a, b) => a - b), ticks: notes.map((n) => n.ticks) };
}

test('結果：檔名、音符數、速度、試聽與三個動作；沒有練習的控制', async ({ page }) => {
  await openResult(page);
  await expect(title(page)).toHaveText('my-song');
  await expect(title(page)).toBeFocused();
  await expect(page.getByTestId('tx-result')).toContainText('♩ =');
  await expect(saveButton(page)).toBeEnabled();
  await expect(page.getByRole('button', { name: '下載 MIDI' })).toBeEnabled();
  await expect(page.getByText('轉出的 MIDI 僅限個人練習，請勿公開散布')).toBeVisible();
  // 選音檔的東西不在這個畫面
  await expect(page.locator('.dropzone')).toHaveCount(0);
  await expect(page.getByRole('radiogroup', { name: '影片裡的樂器' })).toHaveCount(0);
  // 只聽：播放、進度、音量、轉譜結果／原音、全譜；預設看五線譜
  await expect(listen(page).locator('.staff-svg svg').first()).toBeVisible();
  await expect(listen(page).getByRole('slider', { name: '播放位置' })).toBeVisible();
  await expect(listen(page).getByRole('slider', { name: '音量' })).toBeVisible();
  await expect(listen(page).getByRole('checkbox', { name: '轉譜結果' })).toBeChecked();
  await expect(listen(page).getByRole('checkbox', { name: '原音' })).not.toBeChecked();
  await expect(page.getByText(/跟彈練習|循環|節拍器|移調|預備拍|滿版/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /放大|縮小|放慢|加快/ })).toHaveCount(0);

  await listen(page).getByRole('button', { name: '播放', exact: true }).click();
  await expect(listen(page).getByRole('button', { name: '暫停', exact: true })).toBeVisible();
  await expect.poll(async () => Number(await listen(page).getByRole('slider', { name: '播放位置' }).inputValue())).toBeGreaterThan(0.2);
  await listen(page).getByRole('button', { name: '暫停', exact: true }).click();

  await listen(page).getByRole('button', { name: '全譜' }).click();
  await expect(page.getByRole('dialog', { name: '全譜' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.score-overlay')).toHaveCount(0);
  await expectStep(page, '結果');
});

test('返回鍵一次退一步，?yt= 留在網址；改過的音回結果還在，回選音檔也不會丟掉結果', async ({ page }) => {
  await openResult(page, 'piano', {}, '/transcribe?yt=dQw4w9WgXcQ');
  await expect(page).toHaveURL(/\?yt=dQw4w9WgXcQ$/);

  await openFix(page, '改音符');
  await expect(page.getByRole('button', { name: '刪除' })).toBeDisabled();
  // 第一個音（C4）：0.23–0.70 秒。卷簾左邊音名 36px、每秒 80px，音域 58–74 分 320px
  await listen(page).locator('.roll-scroll').click({ position: { x: 68, y: 273 } });
  await expect(listen(page)).toContainText('已選 C4');
  await page.keyboard.press('Delete');
  await expect(noteCount(page)).toContainText('9 個音符（已修改）');
  await expect(page).toHaveURL(/\?yt=dQw4w9WgXcQ$/);

  await page.goBack();
  await expectStep(page, '結果');
  await expect(title(page)).toBeFocused();
  await expect(noteCount(page)).toHaveText('9 個音符（已修改）');
  expect((await downloaded(page)).pitches).toEqual(PITCHES.slice(1));

  await page.goBack();
  await expectStep(page, '選音檔');
  await expect(page).toHaveURL(/\?yt=dQw4w9WgXcQ$/);
  await expect(page.getByRole('heading', { level: 1, name: /音檔轉 MIDI/ })).toBeFocused();
  // 換「影片裡的樂器」是給下一個檔案用的，不會重算留著的結果
  await page.getByRole('radio', { name: '吉他' }).check();
  const kept = page.getByRole('region', { name: '上一個結果' });
  await expect(kept).toContainText('my-song');
  await kept.getByRole('button', { name: '回到結果' }).click();
  await expectStep(page, '結果');
  await expect(noteCount(page)).toHaveText('9 個音符（已修改）');

  // 「換一個音檔」跟返回鍵一樣；瀏覽器的下一頁也回得來
  await page.getByRole('button', { name: '換一個音檔' }).click();
  await expectStep(page, '選音檔');
  await page.goForward();
  await expectStep(page, '結果');
  await expect(noteCount(page)).toHaveText('9 個音符（已修改）');
});

test('選了新的音檔才換掉結果；轉失敗時按下一頁不會到空的結果', async ({ page, consoleGuard }) => {
  consoleGuard.allow(/.*/);
  await openResult(page);
  await page.goBack();
  await expectStep(page, '選音檔');
  await page.locator('.dropzone input[type=file]').setInputFiles({ name: 'broken.wav', mimeType: 'audio/wav', buffer: Buffer.from('not audio') });
  await expect(page.locator('.tx-file .error')).toBeVisible();
  await expect(page.getByRole('region', { name: '上一個結果' })).toHaveCount(0);
  await page.goForward();
  await expectStep(page, '選音檔');
  // 再選一個好的：結果是新的，返回一次就回到選音檔
  await chooseAudio(page, 'second.wav');
  await expect(title(page)).toHaveText('second');
  await page.goBack();
  await expectStep(page, '選音檔');
});

test('取消下載範例：上一個結果還在', async ({ page }) => {
  await openResult(page);
  await page.goBack();
  await page.route('**/samples/examples/**', () => {});
  await page.getByRole('button', { name: '用範例試試' }).click();
  await expect(page.locator('.progress-row')).toContainText('下載範例…');
  await page.getByRole('button', { name: '取消' }).click();
  await page.getByRole('button', { name: '回到結果' }).click();
  await expect(title(page)).toHaveText('my-song');
  await expect(noteCount(page)).toHaveText('10 個音符');
});

test('重新整理從選音檔開始', async ({ page }) => {
  await openResult(page);
  await openFix(page, '速度');
  await page.reload();
  await expectStep(page, '選音檔');
  await expect(page.locator('.dropzone')).toContainText('點此選擇檔案');
});

test('修正：改速度、量化、調門檻，回結果都保留', async ({ page }) => {
  await openResult(page);
  const before = await downloaded(page);
  await openFix(page, '速度');
  const bpm = page.getByRole('spinbutton', { name: /速度/ });
  await bpm.fill('96');
  await bpm.press('Enter');
  await page.getByRole('checkbox', { name: /對齊節拍/ }).check();
  await page.getByRole('button', { name: '完成' }).click();
  await expectStep(page, '結果');
  await expect(page.getByTestId('tx-result')).toContainText('♩ = 96（手動設定）');
  const after = await downloaded(page);
  expect(after.pitches).toEqual(before.pitches);
  // 480 PPQ 的十六分音符是 120 ticks
  expect(before.ticks.some((t) => t % 120 !== 0)).toBe(true);
  expect(after.ticks.every((t) => t % 120 === 0)).toBe(true);

  await openFix(page, '轉譜設定');
  await page.locator('.slider input').first().fill('0.5');
  await expect(noteCount(page)).toContainText('11 個音符');
  await page.goBack();
  await expect(noteCount(page)).toHaveText('11 個音符');
});

test('存到我的曲子並練習：直接在 /midi 打開這一首，音高是試聽聽到的；練習頁記住的設定不套用也不改掉', async ({ page }) => {
  const prefs = { 'yt2midi.transpose': '2', 'yt2midi.listenHand': 'right', 'yt2midi.previewViews': '["staff"]' };
  await openResult(page, 'piano', prefs);
  const file = await downloaded(page);
  expect(file.name).toBe('my-song.mid');
  expect(file.pitches).toEqual(PITCHES);
  await openFix(page, '改音符');
  await page.goBack();
  expect(await page.evaluate((keys) => Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k)])), Object.keys(prefs))).toEqual(prefs);

  await saveButton(page).click();
  await expect(page).toHaveURL(/\/midi\?song=[^&]+$/);
  await expect(songTitle(page)).toHaveText('my-song');
  await expect(page.getByRole('button', { name: /^學（等待）/ })).toBeVisible();
  await expect(page.locator('.pf-song-name p')).toContainText('10 個音符');
});

for (const [instrument, strings] of [['guitar', 6], ['ukulele', 4]] as const) {
  test(`${instrument}：看 TAB 不看譜與鍵盤，沒有「改音符」，存了到 /tab`, async ({ page }) => {
    // 鋼琴頁選了只看卷簾，也不會讓 TAB 不見
    await openResult(page, instrument, { 'yt2midi.previewViews': '["roll"]' });
    await expect(page.locator('.tab-lane')).toHaveAttribute('data-strings', String(strings));
    await expect(page.locator('.staff-view, .kbd, .roll')).toHaveCount(0);
    await openFix(page, '轉譜設定');
    await expect(page.getByRole('tab')).toHaveText(['轉譜設定', '速度', 'AI 校正']);
    await expect(page.locator('.tab-lane')).toBeVisible();
    await page.getByRole('button', { name: '完成' }).click();
    await saveButton(page).click();
    await expect(page).toHaveURL(/\/tab\?song=[^&]+$/);
    await expect(page.locator('.song-stage .count')).toHaveText('my-song', { timeout: 20_000 });
  });
}

test('修正到一半換樂器：結果留著，改看 TAB，「改音符」換成「轉譜設定」；換回鋼琴又看得到', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openResult(page);
  await openFix(page, '改音符');
  await listen(page).locator('.roll-scroll').click({ position: { x: 68, y: 273 } });
  await expect(listen(page)).toContainText('已選 C4');
  await page.getByRole('menuitemradio', { name: '吉他' }).click();
  await expect(page.locator('.tab-lane')).toBeVisible();
  await expect(page.locator('.staff-view, .kbd, .roll')).toHaveCount(0);
  await expect(page.getByRole('tab')).toHaveText(['轉譜設定', '速度', 'AI 校正']);
  await expect(page.getByRole('tab', { selected: true })).toHaveText('轉譜設定');
  await expect(page.getByRole('tabpanel')).toBeVisible();
  await expect(noteCount(page)).toContainText('10 個音符');
  await page.goBack();
  await expectStep(page, '結果');
  await page.getByRole('menuitemradio', { name: '鋼琴' }).click();
  await expect(listen(page).locator('.staff-svg svg').first()).toBeVisible();
  await expect(page.locator('.tab-lane')).toHaveCount(0);
  await openFix(page, '改音符');
  await expect(listen(page).locator('.roll-scroll')).toBeVisible();
  expect(errors).toEqual([]);
});

test('照「試聽時顯示」：選了瀑布就畫瀑布', async ({ page }) => {
  await openResult(page, 'piano', { 'yt2midi.previewViews': '["fall","staff"]' });
  await expect(listen(page).locator('.fall')).toBeVisible();
  await expect(listen(page).locator('.staff-view')).toBeVisible();
});

test('不能用 IndexedDB：說明原因，下載照樣可以', async ({ page, consoleGuard }) => {
  consoleGuard.allow(/IndexedDB|indexedDB|\[songs\]|\[sync\]/);
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { configurable: true, value: undefined }));
  await openResult(page);
  await expect(page.getByTestId('tx-result').getByRole('status')).toContainText('這個瀏覽器現在不能儲存曲子');
  await expect(saveButton(page)).toHaveCount(0);
  expect((await downloaded(page)).pitches).toEqual(PITCHES);
});

test('我的曲子滿了：說明原因、留在結果，下載照樣可以', async ({ page }) => {
  await openResult(page);
  await expect(saveButton(page)).toBeEnabled();
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('yt2midi');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const tx = db.transaction('songs', 'readwrite');
    for (let i = 0; i < 200; i++) tx.objectStore('songs').put({ key: `fill-${i}`, name: `fill ${i}.mid`, source: 'upload', size: 1, noteCount: 1, duration: 1, addedAt: i, openedAt: i });
    await new Promise((r) => (tx.oncomplete = r));
    db.close();
  });
  await saveButton(page).click();
  await expect(page.getByTestId('tx-result').getByRole('alert')).toContainText('已經存滿 200 首');
  await expectStep(page, '結果');
  expect((await downloaded(page)).pitches).toEqual(PITCHES);
});

for (const viewport of [{ width: 1440, height: 900 }, { width: 820, height: 1106 }, { width: 375, height: 812 }, { width: 844, height: 390 }]) {
  test(`${viewport.width}×${viewport.height}：主要按鈕不用捲動就看得到，按鈕夠大，不會橫向捲動`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await open(page);
    const check = async (primary: ReturnType<Page['locator']>, where: string) => {
      await expect(primary).toBeInViewport({ ratio: 1 });
      const bad = await page.evaluate(() => {
        const out: string[] = [];
        for (const e of document.querySelectorAll('.tx-page :is(button, input, select, [role=button])')) {
          if (!e.checkVisibility() || e.closest('.kbd, .fretboard')) continue;
          const r = (e.closest('label') ?? e).getBoundingClientRect();
          if (r.width < 43.5 || r.height < 43.5) out.push(`${e.getAttribute('aria-label') ?? e.textContent} ${r.width}×${r.height}`);
        }
        const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
        return over > 0 ? [...out, `overflow ${over}`] : out;
      });
      expect(bad, where).toEqual([]);
    };
    await check(page.getByRole('button', { name: '用範例試試' }), '選音檔');
    await chooseAudio(page);
    await expectStep(page, '結果');
    await check(saveButton(page), '結果');
    for (const tab of ['改音符', '轉譜設定', '速度', 'AI 校正'] as const) {
      if (tab === '改音符') await openFix(page, tab);
      else await page.getByRole('tab', { name: tab }).click();
      await page.evaluate(() => scrollTo(0, 0));
      await check(page.getByRole('button', { name: '完成' }), tab);
    }
  });
}
