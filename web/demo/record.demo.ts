/**
 * 錄介紹頁（/intro）的三支示範短片：search、transcribe、practice。
 * 每支短片開一個新的瀏覽器 context 錄影（960×540），一邊操作一邊記下要保留的片段（離開始錄影幾秒），
 * 寫到 demo/out/<name>.json；demo/encode.mjs 再用 ffmpeg 剪成 docs/demo/<name>.mp4 與海報 <name>.jpg。
 *
 * - search 要真的搜尋結果（縮圖、作者附的連結），/api 轉給 DEMO_API（預設正式站）；/api/track 不送，不算進統計。
 * - transcribe 真的跑 Basic Pitch：音檔是 Node 端合成的歡樂頌鋼琴旋律。
 * - practice 用內建示範曲歡樂頌：曲庫 → 歌曲頁 → 整頁練習，用螢幕鍵盤試玩，不用接琴。
 */
import { test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'out');
const SIZE = { width: 960, height: 540 };
const API = (process.env.DEMO_API ?? 'https://free-vm.tail0aa9e3.ts.net').replace(/\/$/, '');

interface Clip {
  /** 要保留的片段，秒（從錄影開始算），依序接起來 */
  cuts: [from: number, to: number][];
  /** 海報畫面在剪好的短片裡的秒數 */
  poster: number;
}

/** 開一個錄影的 context；回傳 page、量時間的 now()，以及收尾（關掉、把 webm 和剪輯點存好） */
async function recorder(browser: Browser, name: string, seed: Record<string, string>) {
  mkdirSync(OUT, { recursive: true });
  const context: BrowserContext = await browser.newContext({
    viewport: SIZE,
    deviceScaleFactor: 1,
    colorScheme: 'dark',
    locale: 'zh-TW',
    recordVideo: { dir: OUT, size: SIZE },
    reducedMotion: 'no-preference',
  });
  await context.addInitScript((s) => {
    if (sessionStorage.getItem('demo.seeded')) return;
    sessionStorage.setItem('demo.seeded', '1');
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
  }, seed);
  const page = await context.newPage();
  const t0 = Date.now();
  const now = () => (Date.now() - t0) / 1000;
  const finish = async (clip: Clip) => {
    const video = page.video()!;
    await context.close();
    renameSync(await video.path(), join(OUT, `${name}.webm`));
    writeFileSync(join(OUT, `${name}.json`), JSON.stringify(clip, null, 2));
  };
  return { page, now, finish };
}

const PIANO = { 'yt2midi.instrument': 'piano', 'yt2midi.consent': '1', 'yt2midi.pianoInput': 'screen' };

/** 等畫面上的圖片（縮圖）都載完，最多 8 秒 */
async function imagesLoaded(page: Page) {
  await page
    .waitForFunction(() => [...document.images].every((img) => img.complete), undefined, { timeout: 8000 })
    .catch(() => {});
}

/** 把元素捲到畫面上方（頂端導覽列下面 offset px 處），預設平滑捲動並等它捲完 */
async function scrollTo(page: Page, el: ReturnType<Page['locator']>, behavior: 'smooth' | 'instant' = 'smooth', offset = 68) {
  await el.evaluate(
    (node, { behavior, offset }) => {
      const top = node.getBoundingClientRect().top + window.scrollY - offset;
      window.scrollTo({ top: Math.max(0, top), behavior });
    },
    { behavior, offset },
  );
  await page.waitForTimeout(behavior === 'smooth' ? 700 : 50);
}

/** 慢慢打字，看起來像人在打 */
async function typeSlowly(page: Page, selector: ReturnType<Page['locator']>, text: string) {
  await selector.click();
  for (const ch of text) {
    await page.keyboard.type(ch);
    await page.waitForTimeout(70);
  }
}

test('search', async ({ browser }) => {
  const { page, now, finish } = await recorder(browser, 'search', PIANO);
  // 統計不送；其他 /api 轉給真的伺服器
  await page.route('**/api/track', (r) => r.fulfill({ status: 204, body: '' }));
  await page.route('**/api/**', async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/api/track') return route.fulfill({ status: 204, body: '' });
    const res = await route.fetch({ url: `${API}${u.pathname}${u.search}` });
    return route.fulfill({ response: res });
  });
  // 錄影用的瀏覽器裡 YouTube 嵌入播放器只會顯示「無法播放這部影片」；播放器的位置改放這部影片的縮圖（播放前的畫面）
  await page.route(/youtube-nocookie\.com\/embed\//, (route) => {
    const id = new URL(route.request().url()).pathname.split('/').pop();
    return route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><style>html,body{margin:0;height:100%;background:#000}img{width:100%;height:100%;object-fit:cover}</style><img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt="">`,
    });
  });
  await page.goto('/find');
  const box = page.getByRole('searchbox').first();
  await box.waitFor();
  // 推薦影片載完再開始（搜尋框下面不要拍到「載入中」）
  await page.locator('img[src*="ytimg.com"]').first().waitFor({ timeout: 30_000 });
  await imagesLoaded(page);
  await page.waitForTimeout(800);
  const start = now();
  await page.waitForTimeout(600);
  await typeSlowly(page, box, 'Canon in D');
  await page.waitForTimeout(300);
  await box.press('Enter');
  await page.locator('.results .card').first().waitFor({ timeout: 30_000 });
  await imagesLoaded(page);
  await page.waitForTimeout(1200);
  await page.getByRole('tablist', { name: '篩選' }).getByRole('tab', { name: /^有 MIDI 連結/ }).click();
  await page.waitForTimeout(700);
  // 捲到結果清單，看得到幾張標了「MIDI 連結」的卡片
  await scrollTo(page, page.getByRole('tablist', { name: '篩選' }));
  await page.waitForTimeout(1500);
  await page.locator('.results > ul.list .card').first().click();
  await page.getByRole('dialog').first().waitFor();
  await page.waitForTimeout(2500);
  const posterAt = now();
  await page.waitForTimeout(1500);
  const end = now();
  await finish({ cuts: [[start, end]], poster: posterAt - start });
});

/** 歡樂頌第一句（E E F G G F E D C C D E E. D D）的鋼琴音色合成，16-bit 單聲道 WAV */
function odeToJoyWav(): Buffer {
  const rate = 22050;
  const beat = 0.42;
  const notes: [midi: number, beats: number][] = [
    [64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1],
    [60, 1], [60, 1], [62, 1], [64, 1], [64, 1.5], [62, 0.5], [62, 2],
  ];
  const total = notes.reduce((s, [, b]) => s + b, 0) * beat + 1;
  const n = Math.round(total * rate);
  const pcm = new Float32Array(n);
  let t = 0.3;
  for (const [m, b] of notes) {
    const f = 440 * 2 ** ((m - 69) / 12);
    const len = b * beat * 0.95;
    const i0 = Math.round(t * rate);
    const count = Math.round((len + 0.25) * rate);
    for (let i = 0; i < count && i0 + i < n; i++) {
      const s = i / rate;
      const attack = Math.min(1, s / 0.005);
      const decay = Math.exp(-s * 2.2) * (s > len ? Math.exp(-(s - len) * 25) : 1);
      const v = Math.sin(2 * Math.PI * f * s) + 0.35 * Math.sin(4 * Math.PI * f * s) + 0.12 * Math.sin(6 * Math.PI * f * s);
      pcm[i0 + i] += v * attack * decay * 0.4;
    }
    t += b * beat;
  }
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
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, pcm[i])) * 32767), 44 + i * 2);
  return buf;
}

test('transcribe', async ({ browser }) => {
  const { page, now, finish } = await recorder(browser, 'transcribe', PIANO);
  await page.route('**/api/**', (r) => r.fulfill({ status: 503, json: { error: 'demo: no backend' } }));
  await page.goto('/transcribe');
  const zone = page.locator('.dropzone').first();
  await zone.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  const start = now();
  await page.waitForTimeout(700);
  // 跟使用者從桌面拖進來一樣：dragover → drop
  const wav = odeToJoyWav();
  const dt = await page.evaluateHandle((bytes) => {
    const d = new DataTransfer();
    d.items.add(new File([new Uint8Array(bytes)], 'ode-to-joy.wav', { type: 'audio/wav' }));
    return d;
  }, [...wav]);
  await zone.dispatchEvent('dragover', { dataTransfer: dt });
  await page.waitForTimeout(500);
  await zone.dispatchEvent('drop', { dataTransfer: dt });
  await page.waitForTimeout(2200);
  const progressEnd = now();
  await page.locator('.result-bar .count').waitFor({ timeout: 120_000 });
  // 先看「轉出 n 個音符」與下載按鈕
  await scrollTo(page, page.locator('.result-bar'), 'instant');
  await page.waitForTimeout(300);
  const result = now();
  await page.waitForTimeout(1300);
  // 轉譜結果與原音疊在一起聽
  const original = page.getByRole('checkbox', { name: '原音' }).first();
  await scrollTo(page, page.getByRole('button', { name: '播放' }).first());
  await page.waitForTimeout(700);
  if (!(await original.isChecked())) await original.check({ noWaitAfter: true });
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: '播放' }).first().click();
  await page.waitForTimeout(700);
  // 捲到瀑布與鍵盤
  await scrollTo(page, page.locator('.waterfall, canvas').first());
  await page.waitForTimeout(2600);
  const posterAt = now();
  await page.waitForTimeout(2400);
  const end = now();
  await finish({ cuts: [[start, progressEnd], [result, end]], poster: progressEnd - start + (posterAt - result) });
});

test('practice', async ({ browser }) => {
  const { page, now, finish } = await recorder(browser, 'practice', PIANO);
  await page.route('**/api/**', (r) => r.fulfill({ status: 503, json: { error: 'demo: no backend' } }));
  await page.goto('/midi');
  // 曲庫：最上面是示範曲
  const continueSong = page.getByTestId('continue-song');
  await continueSong.filter({ hasText: '歡樂頌' }).waitFor();
  await page.waitForTimeout(800);
  const start = now();
  await page.waitForTimeout(1200);
  await continueSong.click();
  // 歌曲頁：預設就是五線譜，先聽幾秒
  await page.getByTestId('song-title').waitFor();
  await page.locator('.pf-song .staff-svg svg').first().waitFor();
  await page.waitForTimeout(900);
  // 捲到試聽的譜和鍵盤再播放
  await scrollTo(page, page.getByRole('region', { name: '試聽' }));
  await page.getByRole('button', { name: '播放', exact: true }).first().click();
  await page.waitForTimeout(3000);
  await page.getByRole('button', { name: '暫停', exact: true }).first().click();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  await page.waitForTimeout(500);
  await page.getByLabel('右手').first().check({ force: true });
  await page.waitForTimeout(500);
  // 學（等待）：譜放大到整個畫面，用螢幕鍵盤試玩（PIANO 的 pianoInput 已經選好，不會先問）
  await page.getByRole('button', { name: /^學（等待）/ }).click();
  const caption = page.locator('.practice-caption');
  // 從剛才聽到的地方接著練：照「等你彈：E4」按六個音（右手都是白鍵）
  const WHITE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  for (let i = 0; i < 6; i++) {
    await caption.filter({ hasText: /等你彈：[A-G]\d/ }).waitFor({ timeout: 15_000 });
    await page.waitForTimeout(550);
    const [, letter, octave] = /等你彈：([A-G])(\d)/.exec((await caption.textContent()) ?? '')!;
    const pitch = (Number(octave) + 1) * 12 + WHITE[letter];
    await page.getByRole('button', { name: new RegExp(`^MIDI ${pitch}(\\D|$)`) }).click({ force: true });
    await page.waitForTimeout(250);
  }
  const posterAt = now();
  await page.waitForTimeout(700);
  // 暫停：換手、速度、循環這一小節、設定都在這裡
  await page.getByRole('button', { name: '暫停練習' }).click();
  await page.getByRole('region', { name: '暫停' }).waitFor();
  await page.waitForTimeout(2200);
  const end = now();
  await finish({ cuts: [[start, end]], poster: posterAt - start });
});
