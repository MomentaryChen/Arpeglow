/**
 * 吉他、烏克麗麗模式的轉譜：鋼琴是鋼琴、吉他是吉他，不用先換到鋼琴模式。一律無視窗。
 * - /tab 的「從音檔或 YouTube 轉譜」→ /transcribe：沒有模式提示，「影片裡的樂器」預設吉他（不讀鋼琴模式記住的選擇）。
 * - 貼上 YouTube 影片網址 → /transcribe?yt=<影片 ID> 的錄影片聲音卡片（YouTube 的網域一律用 route 回假內容）。
 *   還沒同意隱私權政策時先顯示同意步驟（跟首頁搜尋同一份同意），同意前不嵌入影片、不連 YouTube。
 * - 真的跑模型（跟 yt-capture.spec.ts 一樣，無視窗 Chromium 用軟體 WebGL）：轉一段合成的撥弦聲音，
 *   存到我的曲子後到 /tab?song=<key>，TAB 跑道是 6 弦（吉他）或 4 弦（烏克麗麗）。
 * 設定 TRANSCRIBE_SHOTS=<資料夾> 會順便存截圖。
 */
import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.TRANSCRIBE_SHOTS;
/** 後續修正的截圖（同意步驟）：設定 FOLLOWUP_SHOTS=<資料夾> */
const FOLLOWUP_SHOTS = process.env.FOLLOWUP_SHOTS;
const MODEL = '**/models/basic-pitch/**';
const VIDEO_ID = 'dQw4w9WgXcQ';

// 截圖用深色主題（預設跟隨系統）
if (SHOTS || FOLLOWUP_SHOTS) test.use({ colorScheme: 'dark' });

const INSTRUMENTS = [
  { id: 'guitar', name: '吉他', strings: 6, guitarLabel: '吉他' },
  { id: 'ukulele', name: '烏克麗麗', strings: 4, guitarLabel: '吉他、烏克麗麗' },
] as const;

async function setup(page: Page, instrument: string, extra: Record<string, string> = {}) {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  // YouTube 的網域：嵌入頁回空白 HTML，iframe_api 回空的（這裡只看卡片有沒有開，不錄音）
  await page.route(/^https:\/\/([a-z0-9-]+\.)*(youtube|youtube-nocookie|ytimg|googlevideo)\.com\//, (route) =>
    route.fulfill({ status: 200, contentType: route.request().url().includes('iframe_api') ? 'text/javascript' : 'text/html', body: '' }),
  );
  await page.addInitScript(
    ({ inst, values }) => {
      if (!sessionStorage.getItem('e2e-init')) {
        sessionStorage.setItem('e2e-init', '1');
        localStorage.setItem('yt2midi.instrument', inst);
        for (const [k, v] of Object.entries(values)) localStorage.setItem(k, v);
      }
    },
    { inst: instrument, values: extra },
  );
}

const gate = (page: Page) => page.getByRole('complementary', { name: '練習模式提示' });
const consentStep = (page: Page) => page.getByRole('region', { name: '使用前請先同意' });
const CONSENTED = { 'yt2midi.consent': '1' };

/** 記下連到 YouTube 網域的請求（同意之前不應該有） */
function youTubeRequests(page: Page) {
  const urls: string[] = [];
  page.on('request', (r) => {
    if (/^https:\/\/([a-z0-9-]+\.)*(youtube|youtube-nocookie|ytimg|googlevideo)\.com\//.test(r.url())) urls.push(r.url());
  });
  return urls;
}
const sourceGroup = (page: Page) => page.getByRole('radiogroup', { name: '影片裡的樂器' });

/** 合成的撥弦聲：C4 E4 G4 C5 E4 G4，每個音 0.5 秒、起音後衰減（單聲道 22050 Hz 的 WAV） */
function pluckedWav(rate = 22050): Buffer {
  const freqs = [261.63, 329.63, 392.0, 523.25, 329.63, 392.0];
  const noteSec = 0.5;
  const n = Math.round(freqs.length * noteSec * rate) + rate / 2;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  const per = Math.round(noteSec * rate);
  for (let i = 0; i < n; i++) {
    const k = Math.min(Math.floor(i / per), freqs.length - 1);
    const t = (i - k * per) / rate;
    const f = freqs[k];
    const env = Math.min(1, t / 0.005) * Math.exp(-t * 4);
    const v = env * (0.6 * Math.sin(2 * Math.PI * f * t) + 0.15 * Math.sin(4 * Math.PI * f * t));
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 0.8 * 32767), 44 + i * 2);
  }
  return buf;
}

for (const inst of INSTRUMENTS) {
  test(`${inst.name}模式：/tab 的轉譜入口打開 /transcribe，沒有模式提示，預設吉他`, async ({ page }) => {
    // 鋼琴模式記住的是「鋼琴」：吉他、烏克麗麗模式不讀它
    await setup(page, inst.id, { 'yt2midi.transcribeSource': 'piano' });
    await page.goto('/tab');
    const entry = page.getByRole('link', { name: '🎙 從音檔或 YouTube 轉譜' });
    await expect(entry).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/transcribe-entry-tab-${inst.id}.png`, fullPage: true });
    await entry.click();
    await expect(page).toHaveURL(/\/transcribe$/);
    await expect(page.locator('.app')).toHaveAttribute('data-instrument', inst.id);
    await expect(page.getByRole('heading', { level: 1, name: /音檔轉譜/ })).toBeVisible();
    await expect(gate(page)).toHaveCount(0);
    await expect(sourceGroup(page).getByRole('radio', { name: inst.guitarLabel })).toBeChecked();
    // 鋼琴的說明與連結不出現：已經有檔案的人去 TAB 指彈
    await expect(page.locator('.tx-head')).not.toContainText('鋼琴');
    await expect(page.locator('.tx-head .cross').getByRole('link', { name: 'TAB 指彈' })).toHaveAttribute('href', '/tab');
    await expect(page.locator('.tx-head').getByRole('link', { name: '練習', exact: true })).toHaveCount(0);

    // 換成「其他」不寫進鋼琴模式記住的選擇；重新整理後又從吉他開始
    await sourceGroup(page).getByRole('radio', { name: /其他/ }).check();
    expect(await page.evaluate(() => localStorage.getItem('yt2midi.transcribeSource'))).toBe('piano');
    await page.reload();
    await expect(sourceGroup(page).getByRole('radio', { name: inst.guitarLabel })).toBeChecked();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/transcribe-${inst.id}.png`, fullPage: true });
  });
}

test('鋼琴模式的轉譜頁不變：標題、來源樂器照上次的選擇、沒有貼網址的欄位', async ({ page }) => {
  await setup(page, 'piano', { 'yt2midi.transcribeSource': 'other' });
  await page.goto('/transcribe');
  await expect(page.getByRole('heading', { level: 1, name: /音檔轉 MIDI/ })).toBeVisible();
  await expect(sourceGroup(page).getByRole('radio', { name: /其他/ })).toBeChecked();
  await expect(page.getByRole('form', { name: '從 YouTube 影片轉譜' })).toHaveCount(0);
});

test('在轉譜頁用頂部選單換樂器：留在這一頁，來源樂器換成新模式的預設', async ({ page }) => {
  await setup(page, 'guitar', { 'yt2midi.transcribeSource': 'other' });
  await page.goto('/transcribe');
  await expect(sourceGroup(page).getByRole('radio', { name: '吉他' })).toBeChecked();
  const instrumentButton = page.getByRole('button', { name: /^樂器：/ });

  // 吉他 → 鋼琴：換回鋼琴模式記住的選擇
  await instrumentButton.click();
  await page.getByRole('menuitemradio', { name: '鋼琴' }).click();
  await expect(page).toHaveURL(/\/transcribe$/);
  await expect(page.getByRole('heading', { level: 1, name: /音檔轉 MIDI/ })).toBeVisible();
  await expect(sourceGroup(page).getByRole('radio', { name: /其他/ })).toBeChecked();
  await expect(gate(page)).toHaveCount(0);

  // 鋼琴 → 烏克麗麗：又從吉他開始
  await instrumentButton.click();
  await page.getByRole('menuitemradio', { name: '烏克麗麗' }).click();
  await expect(page).toHaveURL(/\/transcribe$/);
  await expect(page.getByRole('heading', { level: 1, name: /音檔轉譜/ })).toBeVisible();
  await expect(sourceGroup(page).getByRole('radio', { name: '吉他、烏克麗麗' })).toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.transcribeSource'))).toBe('other');
});

test('吉他模式貼上 YouTube 網址（已同意）：認不出來時提示；認得出來就開錄影片聲音的卡片', async ({ page }) => {
  await setup(page, 'guitar', CONSENTED);
  await page.goto('/transcribe');
  const form = page.getByRole('form', { name: '從 YouTube 影片轉譜' });
  const input = form.getByRole('textbox');
  await input.fill('https://example.com/watch?v=abc');
  await form.getByRole('button', { name: '開啟影片' }).click();
  await expect(form.getByRole('alert')).toContainText('認不出這個網址');
  await expect(page).toHaveURL(/\/transcribe$/);

  // 沒寫 https:// 也收（不能被瀏覽器的網址格式檢查擋掉）
  await input.fill(`youtu.be/${VIDEO_ID}?si=share`);
  await expect(form.getByRole('alert')).toHaveCount(0);
  await form.getByRole('button', { name: '開啟影片' }).click();
  await expect(page).toHaveURL(new RegExp(`/transcribe\\?yt=${VIDEO_ID}$`));
  await expect(page.locator('.yt-capture-title')).toContainText('YouTube 影片');
  await expect(page.getByRole('button', { name: '🎙 開始錄音' })).toBeVisible();
  // 卡片開了就不再顯示貼網址的欄位；還是吉他、沒有模式提示
  await expect(form).toHaveCount(0);
  await expect(gate(page)).toHaveCount(0);
  await expect(sourceGroup(page).getByRole('radio', { name: '吉他' })).toBeChecked();
});

test('吉他模式貼上 YouTube 網址（還沒同意）：先顯示同意步驟，同意前不嵌入影片；取消回到貼網址，同意後開卡片', async ({ page }) => {
  const yt = youTubeRequests(page);
  await setup(page, 'guitar');
  await page.goto('/transcribe');
  const form = page.getByRole('form', { name: '從 YouTube 影片轉譜' });
  await form.getByRole('textbox').fill(`https://www.youtube.com/watch?v=${VIDEO_ID}`);
  await form.getByRole('button', { name: '開啟影片' }).click();
  await expect(page).toHaveURL(new RegExp(`/transcribe\\?yt=${VIDEO_ID}$`));

  const step = consentStep(page);
  await expect(step).toBeVisible();
  await expect(step.getByRole('heading', { name: '開啟影片前，請先同意' })).toBeVisible();
  await expect(step).toContainText(`YouTube 影片（${VIDEO_ID}）`);
  await expect(step.getByRole('link', { name: 'YouTube 服務條款' })).toBeVisible();
  await expect(step.getByRole('link', { name: '隱私權政策', exact: true })).toHaveAttribute('href', '/privacy');
  await expect(page.locator('.yt-capture')).toHaveCount(0);
  await expect(page.locator('iframe')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /開始錄音/ })).toHaveCount(0);
  expect(yt).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.consent'))).toBeNull();
  if (FOLLOWUP_SHOTS) await page.screenshot({ path: `${FOLLOWUP_SHOTS}/followup-consent-guitar-transcribe.png`, fullPage: true });

  // 取消：回到沒有影片的轉譜頁，貼網址的欄位又出現
  await step.getByRole('button', { name: '取消' }).click();
  await expect(page).toHaveURL(/\/transcribe$/);
  await expect(form).toBeVisible();
  await expect(consentStep(page)).toHaveCount(0);
  expect(yt).toEqual([]);

  // 再貼一次，這次同意：開錄影片聲音的卡片，同意記下來（跟首頁搜尋同一個）
  await form.getByRole('textbox').fill(VIDEO_ID);
  await form.getByRole('button', { name: '開啟影片' }).click();
  await consentStep(page).getByRole('button', { name: '我同意，開啟影片' }).click();
  await expect(consentStep(page)).toHaveCount(0);
  await expect(page.locator('.yt-capture-title')).toContainText('YouTube 影片');
  await expect(page.getByRole('button', { name: '🎙 開始錄音' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.consent'))).toBe('1');
  await expect.poll(() => yt.length).toBeGreaterThan(0);

  // 重新整理：已經同意過，不再問
  await page.reload();
  await expect(page.locator('.yt-capture-title')).toContainText('YouTube 影片');
  await expect(consentStep(page)).toHaveCount(0);
});

for (const inst of ['piano', 'ukulele'] as const) {
  test(`${inst === 'piano' ? '鋼琴' : '烏克麗麗'}模式打開分享的 /transcribe?yt= 連結（還沒同意）：先同意才開卡片`, async ({ page }) => {
    const yt = youTubeRequests(page);
    await setup(page, inst);
    await page.goto(`/transcribe?yt=${VIDEO_ID}&title=${encodeURIComponent('Romance')}`);
    await expect(consentStep(page)).toContainText('即將開啟：Romance');
    await expect(page.locator('.yt-capture')).toHaveCount(0);
    expect(yt).toEqual([]);
    await consentStep(page).getByRole('button', { name: '我同意，開啟影片' }).click();
    await expect(page.locator('.yt-capture-title')).toContainText('Romance');
  });
}

test('吉他模式從 /transcribe?yt= 連結打開（分享的連結，已同意）：沒有模式提示，預設吉他', async ({ page }) => {
  await page.context().route(MODEL, () => {});
  await setup(page, 'guitar', CONSENTED);
  await page.goto(`/transcribe?yt=${VIDEO_ID}&title=${encodeURIComponent('Romance')}`);
  await expect(page.locator('.yt-capture-title')).toContainText('Romance');
  await expect(gate(page)).toHaveCount(0);
  await expect(sourceGroup(page).getByRole('radio', { name: '吉他' })).toBeChecked();
});

/*
 * 真的跑模型：軟體 WebGL 很吃 CPU，彼此依序執行。
 */
test.describe('真的跑模型', { tag: '@slow' }, () => {
  test.describe.configure({ mode: 'serial' });

  for (const inst of INSTRUMENTS) {
    test(`${inst.name}模式：轉完在這一頁用指板試聽，存到我的曲子就到 TAB 指彈（${inst.strings} 弦）`, async ({ page }) => {
      test.slow();
      await setup(page, inst.id);
      await page.goto('/transcribe');
      const chooser = page.waitForEvent('filechooser');
      await page.locator('.tx-card .dropzone').click();
      await (await chooser).setFiles({ name: 'pluck.wav', mimeType: 'audio/wav', buffer: pluckedWav() });
      await expect(page.locator('.result-bar .count')).toContainText(/轉出 \d+ 個音符/, { timeout: 90_000 });
      // 試聽用這把琴的 TAB 跑道，沒有鋼琴的編輯列與「分左右手兩軌」
      await expect(page.locator('.tab-lane')).toHaveAttribute('data-strings', String(inst.strings));
      await expect(page.locator('.note-edit-bar')).toHaveCount(0);
      await expect(page.locator('.result-bar')).not.toContainText('分左右手兩軌');
      // 轉完就不再顯示貼網址的欄位
      await expect(page.getByRole('form', { name: '從 YouTube 影片轉譜' })).toHaveCount(0);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/transcribe-${inst.id}-result.png`, fullPage: true });
      // 手機寬度：結果列（較長的存檔按鈕）不會撐出橫向捲動
      await page.setViewportSize({ width: 360, height: 800 });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
        .toBeLessThanOrEqual(0);
      await page.setViewportSize({ width: 1280, height: 720 });

      await page.getByRole('button', { name: '🎸 存到我的曲子，用 TAB 練' }).click();
      await expect(page).toHaveURL(/\/tab\?song=[^&]+$/);
      await expect(page.locator('.app')).toHaveAttribute('data-instrument', inst.id);
      // /tab 是另一個 lazy chunk，跟另一個跑模型的測試同時跑時要等久一點
      await expect(page.locator('.song-stage .count')).toHaveText('pluck', { timeout: 20_000 });
      await expect(page.locator('.song-stage')).toContainText('我的曲子');
      await expect(page.locator('.tab-lane')).toHaveAttribute('data-strings', String(inst.strings));
      await expect(gate(page)).toHaveCount(0);
    });
  }
});
