/**
 * 轉譜頁「錄下 YouTube 影片的聲音」（/transcribe?yt=<影片 ID>&title=<曲名>）。一律無視窗，不連 YouTube。
 * - YouTube 的網域全部用 route 回假內容：嵌入頁回空白 HTML，iframe_api 回一個假的 YT.Player，
 *   測試可以從 window.__ytPlayers 觸發「播完」與錯誤碼。
 * - getDisplayMedia / getUserMedia 換成假的：聲音用 AudioContext 振盪器，影像用 canvas.captureStream()。
 *   真正的 Chrome 分享視窗（選分頁、勾「分享分頁音訊」）沒辦法自動化，要手動測。
 * - 模型檔卡住不回：看到「載入模型…」和錄音檔名就代表錄完有交給轉譜。
 */
import { expect, test, mockPianoApi, startAsPiano } from './piano-helpers';
import type { Page } from '@playwright/test';

const MODEL = '**/models/basic-pitch/**';
const VIDEO_ID = 'dQw4w9WgXcQ';
const TITLE = '夜曲 Op.9 No.2';
const URL = `/transcribe?yt=${VIDEO_ID}&title=${encodeURIComponent(TITLE)}`;

/** 假的 IFrame API：記下建立的播放器與呼叫過的方法 */
const FAKE_IFRAME_API = `
window.__ytPlayers = [];
window.__ytCalls = [];
window.YT = {
  Player: function (el, opts) {
    var self = this;
    self.events = (opts && opts.events) || {};
    self.seekTo = function (s) { window.__ytCalls.push('seekTo:' + s); };
    self.playVideo = function () { window.__ytCalls.push('playVideo'); };
    self.pauseVideo = function () { window.__ytCalls.push('pauseVideo'); };
    window.__ytPlayers.push(self);
    setTimeout(function () { self.events.onReady && self.events.onReady({ target: self }); }, 0);
  },
};
setTimeout(function () { window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady(); }, 0);
`;

/** 要在 mockPianoApi 之後掛：它也會用 page.route 把 YouTube 擋成 204，後掛的優先 */
async function mockYouTube(page: Page, { api = true }: { api?: boolean } = {}) {
  await page.route(/^https:\/\/([a-z0-9-]+\.)*(youtube|youtube-nocookie|ytimg|googlevideo)\.com\//, (route) => {
    const url = route.request().url();
    if (url.startsWith('https://www.youtube.com/iframe_api')) {
      if (!api) return route.fulfill({ status: 200, contentType: 'text/javascript', body: '/* 載不到真正的 API */' });
      return route.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_IFRAME_API });
    }
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>player</title>' });
  });
}

/** 假的分享：withAudio = 有沒有勾「分享分頁音訊」 */
async function mockDisplayMedia(page: Page, { withAudio = true }: { withAudio?: boolean } = {}) {
  await page.addInitScript((audio) => {
    const w = window as unknown as { __shareTracks?: MediaStreamTrack[]; __gdmOptions?: unknown };
    navigator.mediaDevices.getDisplayMedia = async (opts?: DisplayMediaStreamOptions) => {
      w.__gdmOptions = opts;
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 36;
      canvas.getContext('2d')!.fillRect(0, 0, 64, 36);
      const tracks: MediaStreamTrack[] = [...canvas.captureStream(5).getVideoTracks()];
      if (audio) {
        // 在這裡建 AudioContext（使用者點擊之後），才不會停在 suspended 錄到空的
        const ctx = new AudioContext();
        await ctx.resume();
        const osc = ctx.createOscillator();
        // 不重複的一串音（音高、長短都在變）：邊錄邊轉的頭尾對齊要對得出唯一的位移（一直響同一個音對不出來）
        const gain = ctx.createGain();
        gain.gain.value = 0;
        let x = 7;
        const rand = () => (x = (x * 16807) % 2147483647) / 2147483647;
        for (let t = ctx.currentTime + 0.05, end = t + 600; t < end; ) {
          const len = 0.12 + rand() * 0.3;
          osc.frequency.setValueAtTime(220 * 2 ** (Math.floor(rand() * 24) / 12), t);
          gain.gain.setValueAtTime(0.5, t);
          gain.gain.setValueAtTime(0.05, t + len * 0.7);
          t += len;
        }
        const dest = ctx.createMediaStreamDestination();
        osc.connect(gain).connect(dest);
        osc.start();
        tracks.push(...dest.stream.getAudioTracks());
      }
      w.__shareTracks = tracks;
      return new MediaStream(tracks);
    };
  }, withAudio);
}

async function openCapture(page: Page, yt: { api?: boolean } = {}) {
  await mockPianoApi(page);
  await mockYouTube(page, yt);
  await startAsPiano(page);
  await page.goto(URL);
  await expect(page.getByRole('heading', { level: 1, name: /音檔轉 MIDI/ })).toBeVisible();
  return page.getByRole('region', { name: '錄下 YouTube 影片的聲音' });
}

test('錄下影片聲音：顯示曲名與播放器，錄完交給轉譜，檔名用曲名', async ({ page }) => {
  await page.context().route(MODEL, () => {});
  await mockDisplayMedia(page);
  const card = await openCapture(page);

  await expect(card.getByRole('heading', { name: TITLE })).toBeVisible();
  await expect(card.locator('.yt-capture-title .badge-beta')).toHaveText('Beta');
  await expect(card).toContainText('轉出的音符可能比原曲少');
  const iframe = card.locator('iframe');
  await expect(iframe).toHaveAttribute('src', new RegExp(`^https://www\\.youtube-nocookie\\.com/embed/${VIDEO_ID}\\?enablejsapi=1&rel=0&origin=`));
  await expect(iframe).toHaveAttribute('allow', /autoplay/);
  await expect(card).toContainText('同時分享分頁音訊');
  // 上傳音檔仍在下面
  await expect(page.locator('.tx-card .dropzone')).toContainText('點此選擇檔案');
  await page.waitForFunction(() => (window as unknown as { __ytPlayers?: unknown[] }).__ytPlayers?.length === 1);

  await card.getByRole('button', { name: '開始錄音', exact: true }).click();
  await expect(card.getByRole('status')).toContainText('錄音中');
  // 從頭播放
  await expect.poll(() => page.evaluate(() => (window as unknown as { __ytCalls: string[] }).__ytCalls)).toEqual(['seekTo:0', 'playVideo']);
  const opts = await page.evaluate(() => (window as unknown as { __gdmOptions: Record<string, unknown> }).__gdmOptions);
  expect(opts).toMatchObject({
    video: true,
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    preferCurrentTab: true,
  });
  await expect(card.getByRole('status')).toContainText('0:01', { timeout: 5_000 });

  await card.getByRole('button', { name: '停止並轉譜' }).click();
  await expect(card.getByRole('status')).toHaveCount(0);
  // 錄完停止分享
  expect(
    await page.evaluate(() => (window as unknown as { __shareTracks: MediaStreamTrack[] }).__shareTracks.map((t) => t.readyState)),
  ).toEqual(['ended', 'ended']);
  await expect(page.locator('.tx-card .dropzone')).toContainText(`${TITLE}.webm`);
  await expect(page.locator('.progress-row')).toContainText('載入模型…');
  await expect(page.getByRole('list', { name: '步驟' }).locator('[aria-current="step"]')).toContainText('AI 轉譜');
  // 轉譜中不能再開始錄
  await expect(card.getByRole('button', { name: '開始錄音', exact: true })).toBeDisabled();
});

test('影片播完自動停止並開始轉譜', async ({ page }) => {
  await page.context().route(MODEL, () => {});
  await mockDisplayMedia(page);
  const card = await openCapture(page);
  await page.waitForFunction(() => (window as unknown as { __ytPlayers?: unknown[] }).__ytPlayers?.length === 1);
  await card.getByRole('button', { name: '開始錄音', exact: true }).click();
  await expect(card.getByRole('status')).toContainText('0:01', { timeout: 5_000 });
  await page.evaluate(() => {
    const p = (window as unknown as { __ytPlayers: { events: { onStateChange(e: { data: number }): void } }[] }).__ytPlayers[0];
    p.events.onStateChange({ data: 0 });
  });
  await expect(page.locator('.progress-row')).toContainText('載入模型…');
  await expect(page.locator('.tx-card .dropzone')).toContainText(`${TITLE}.webm`);
});

test('使用者按瀏覽器的「停止分享」也會停止錄音；IFrame API 載不到時提醒自己按播放', async ({ page }) => {
  await page.context().route(MODEL, () => {});
  await mockDisplayMedia(page);
  const card = await openCapture(page, { api: false });
  await card.getByRole('button', { name: '開始錄音', exact: true }).click();
  await expect(card).toContainText('請自己按播放器的播放鍵');
  await expect(card.getByRole('status')).toContainText('0:01', { timeout: 5_000 });
  await page.evaluate(() => {
    for (const t of (window as unknown as { __shareTracks: MediaStreamTrack[] }).__shareTracks) {
      t.stop();
      t.dispatchEvent(new Event('ended'));
    }
  });
  await expect(page.locator('.progress-row')).toContainText('載入模型…');
});

test('錄到 10 分鐘上限：自動停止、提示只轉了前面一段', async ({ page }) => {
  await page.context().route(MODEL, () => {});
  await page.clock.install();
  await mockDisplayMedia(page);
  const card = await openCapture(page);
  await card.getByRole('button', { name: '開始錄音', exact: true }).click();
  await expect(card.getByRole('status')).toContainText('錄音中');
  // 錄音器用的是真的時間：先讓它真的錄到一點聲音，再把頁面的計時器快轉到上限
  await page.waitForTimeout(1_500);
  await page.clock.fastForward('09:58');
  await expect(card.locator('.warn')).toContainText('錄音已達 10 分鐘上限，只轉前 9:57 的部分');
  await expect(page.locator('.progress-row')).toContainText('載入模型…');
});

test('沒有勾「分享分頁音訊」：顯示錯誤，不開始轉譜', async ({ page }) => {
  await mockDisplayMedia(page, { withAudio: false });
  const card = await openCapture(page);
  await card.getByRole('button', { name: '開始錄音', exact: true }).click();
  await expect(card.locator('.error')).toContainText('勾選「同時分享分頁音訊」');
  await expect(page.locator('.progress-row')).toHaveCount(0);
  await expect(card.getByRole('button', { name: '開始錄音', exact: true })).toBeEnabled();
  expect(
    await page.evaluate(() => (window as unknown as { __shareTracks: MediaStreamTrack[] }).__shareTracks.map((t) => t.readyState)),
  ).toEqual(['ended']);
});

test('影片不允許嵌入（錯誤 150）：建議改用上傳', async ({ page }) => {
  const card = await openCapture(page);
  await page.waitForFunction(() => (window as unknown as { __ytPlayers?: unknown[] }).__ytPlayers?.length === 1);
  await page.evaluate(() => {
    const p = (window as unknown as { __ytPlayers: { events: { onError(e: { data: number }): void } }[] }).__ytPlayers[0];
    p.events.onError({ data: 150 });
  });
  await expect(card.locator('.warn')).toContainText('不允許在其他網站播放');
  await expect(card.getByRole('button', { name: '開始錄音', exact: true })).toBeDisabled();
});

/** 模擬 Firefox / Safari：沒有 userAgentData，錄不到分頁聲音 */
async function asFirefox(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => undefined, configurable: true });
  });
}

/** 假的麥克風：ok = 使用者允許；否則丟 NotAllowedError */
async function mockMic(page: Page, { allow = true }: { allow?: boolean } = {}) {
  await page.addInitScript((ok) => {
    const w = window as unknown as { __micTracks?: MediaStreamTrack[]; __gumOptions?: unknown };
    navigator.mediaDevices.getUserMedia = async (opts?: MediaStreamConstraints) => {
      w.__gumOptions = opts;
      if (!ok) throw new DOMException('Permission denied', 'NotAllowedError');
      const ctx = new AudioContext();
      await ctx.resume();
      const osc = ctx.createOscillator();
      // 不重複的一串音（音高、長短都在變）：邊錄邊轉的頭尾對齊要對得出唯一的位移（一直響同一個音對不出來）
      const gain = ctx.createGain();
      gain.gain.value = 0;
      let x = 11;
      const rand = () => (x = (x * 16807) % 2147483647) / 2147483647;
      for (let t = ctx.currentTime + 0.05, end = t + 600; t < end; ) {
        const len = 0.12 + rand() * 0.3;
        osc.frequency.setValueAtTime(220 * 2 ** (Math.floor(rand() * 24) / 12), t);
        gain.gain.setValueAtTime(0.5, t);
        gain.gain.setValueAtTime(0.05, t + len * 0.7);
        t += len;
      }
      const dest = ctx.createMediaStreamDestination();
      osc.connect(gain).connect(dest);
      osc.start();
      w.__micTracks = dest.stream.getAudioTracks();
      return new MediaStream(w.__micTracks);
    };
  }, allow);
}

test('錄不到分頁聲音的瀏覽器：跳提示後改用麥克風錄音，錄完一樣交給轉譜', async ({ page }) => {
  await page.context().route(MODEL, () => {});
  await asFirefox(page);
  await mockMic(page);
  const card = await openCapture(page);
  await expect(card.getByRole('heading', { name: TITLE })).toBeVisible();
  await expect(card).toContainText('改用麥克風錄下喇叭播出的影片聲音');
  await page.waitForFunction(() => (window as unknown as { __ytPlayers?: unknown[] }).__ytPlayers?.length === 1);

  await card.getByRole('button', { name: '開始錄音', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '改用麥克風錄音' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('不要戴耳機');
  // 還沒確認前不碰麥克風
  expect(await page.evaluate(() => (window as unknown as { __gumOptions?: unknown }).__gumOptions)).toBeUndefined();

  // 取消：關掉提示，不錄音
  await dialog.getByRole('button', { name: '取消' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card.getByRole('status')).toHaveCount(0);

  await card.getByRole('button', { name: '開始錄音', exact: true }).click();
  await page.getByRole('dialog', { name: '改用麥克風錄音' }).getByRole('button', { name: '用麥克風開始錄音' }).click();
  await expect(card.getByRole('status')).toContainText('麥克風錄音中');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __ytCalls: string[] }).__ytCalls)).toEqual(['seekTo:0', 'playVideo']);
  const opts = await page.evaluate(() => (window as unknown as { __gumOptions: Record<string, unknown> }).__gumOptions);
  expect(opts).toMatchObject({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  await expect(card.getByRole('status')).toContainText('0:01', { timeout: 5_000 });

  await card.getByRole('button', { name: '停止並轉譜' }).click();
  await expect(card.getByRole('status')).toHaveCount(0);
  // 錄完關掉麥克風
  expect(await page.evaluate(() => (window as unknown as { __micTracks: MediaStreamTrack[] }).__micTracks.map((t) => t.readyState))).toEqual(['ended']);
  await expect(page.locator('.tx-card .dropzone')).toContainText(`${TITLE}.webm`);
  await expect(page.locator('.progress-row')).toContainText('載入模型…');
});

test('麥克風權限被拒：顯示怎麼開權限，不開始轉譜', async ({ page }) => {
  await asFirefox(page);
  await mockMic(page, { allow: false });
  const card = await openCapture(page);
  await card.getByRole('button', { name: '開始錄音', exact: true }).click();
  await page.getByRole('dialog', { name: '改用麥克風錄音' }).getByRole('button', { name: '用麥克風開始錄音' }).click();
  await expect(card.locator('.error')).toContainText('沒有取得麥克風權限');
  await expect(page.locator('.progress-row')).toHaveCount(0);
  await expect(card.getByRole('button', { name: '開始錄音', exact: true })).toBeEnabled();
});

test('能錄分頁的瀏覽器也可以改用麥克風錄音', async ({ page }) => {
  await mockDisplayMedia(page);
  await mockMic(page);
  const card = await openCapture(page);
  await card.getByRole('button', { name: '改用麥克風錄音' }).click();
  const dialog = page.getByRole('dialog', { name: '改用麥克風錄音' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await card.getByRole('button', { name: '改用麥克風錄音' }).click();
  await page.getByRole('dialog', { name: '改用麥克風錄音' }).getByRole('button', { name: '用麥克風開始錄音' }).click();
  await expect(card.getByRole('status')).toContainText('麥克風錄音中');
  // 沒有開分享畫面
  expect(await page.evaluate(() => (window as unknown as { __gdmOptions?: unknown }).__gdmOptions)).toBeUndefined();
});

test('完全不能錄音（例如 http 頁面）：仍顯示播放器與曲名，不顯示錄音鈕', async ({ page }) => {
  await asFirefox(page);
  await page.addInitScript(() => {
    Object.defineProperty(MediaDevices.prototype, 'getUserMedia', { configurable: true, value: undefined });
    Object.defineProperty(MediaDevices.prototype, 'getDisplayMedia', { configurable: true, value: undefined });
  });
  const card = await openCapture(page);
  await expect(card.getByRole('heading', { name: TITLE })).toBeVisible();
  await expect(card.locator('iframe')).toBeVisible();
  await expect(card.getByRole('button', { name: /開始錄音/ })).toHaveCount(0);
  await expect(card).toContainText('這個瀏覽器不能錄音；請改用桌機版 Chrome、Edge，或改用下方上傳音檔');
});

test('沒有 ?yt= 或影片 ID 不合法：不顯示錄音卡片', async ({ page }) => {
  await mockPianoApi(page);
  await mockYouTube(page);
  await startAsPiano(page);
  for (const path of ['/transcribe', '/transcribe?yt=bad']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: /音檔轉 MIDI/ })).toBeVisible();
    await expect(page.getByRole('region', { name: '錄下 YouTube 影片的聲音' })).toHaveCount(0);
  }
});

test('MediaRecorder 錄下的 webm/opus 解碼得開（轉譜頁用同一個 decodeAudioData）', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.goto('/transcribe');
  const result = await page.evaluate(async () => {
    const ctx = new AudioContext();
    await ctx.resume();
    const osc = ctx.createOscillator();
    const dest = ctx.createMediaStreamDestination();
    osc.connect(dest);
    osc.start();
    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
    const rec = new MediaRecorder(dest.stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    const stopped = new Promise((r) => (rec.onstop = r));
    rec.start(500);
    await new Promise((r) => setTimeout(r, 1500));
    rec.stop();
    await stopped;
    const buf = await new Blob(chunks, { type: rec.mimeType }).arrayBuffer();
    const decoded = await ctx.decodeAudioData(buf);
    return { mime: rec.mimeType, duration: decoded.duration };
  });
  expect(result.mime).toContain('audio/webm');
  expect(result.duration).toBeGreaterThan(1);
});

/*
 * 邊錄邊轉：以下測試真的跑模型（不擋 /models/basic-pitch/**），無視窗 Chromium 用軟體 WebGL 也跑得動。
 * 只驗證「錄音中就有進度、錄完很快出結果」，不驗證速度比即時快（CI 機器快慢不一）。
 * 軟體 WebGL 很吃 CPU：這幾個測試彼此依序執行，同時開好幾個會互搶到編譯 shader 失敗。
 */
test.describe('真的跑模型', { tag: ['@slow', '@model'] }, () => {
  test.describe.configure({ mode: 'serial' });

  const LIVE_RECORD_MS = 9_000;

  /** 記下「改為整段轉譜」的警告：邊錄邊轉的測試不能悄悄退回整段轉譜（那樣也會出結果，測不出問題） */
  function watchFallback(page: Page) {
    const seen: string[] = [];
    page.on('console', (m) => {
      if (m.text().includes('整段轉譜')) seen.push(m.text());
    });
    return seen;
  }

  /** 錄音中顯示「已轉譜到 m:ss」且秒數往前走；停止後很快出結果 */
  async function expectLiveTranscription(page: Page, card: ReturnType<Page['getByRole']>) {
    const status = card.getByRole('status');
    // 模型第一次載入（軟體 WebGL 編譯 shader）在 CPU 吃緊時可以超過 30 秒；之後只看進度有沒有往前走
    const done = async () => {
      const m = /已轉譜到 (\d+):(\d\d)/.exec((await status.textContent()) ?? '');
      return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
    };
    await expect.poll(done, { timeout: 60_000 }).toBeGreaterThan(0);
    const first = await done();
    await page.waitForTimeout(LIVE_RECORD_MS);
    await expect.poll(done).toBeGreaterThanOrEqual(first + 2);
    await card.getByRole('button', { name: '停止並轉譜' }).click();
    // 錄完只剩最後一兩個窗口，不用整段重跑（假的聲音是合成的音，轉出幾個音不一定，這裡只看有沒有出結果）
    await expect(page.locator('.result-bar .count')).toContainText(/轉出 \d+ 個音符|沒有偵測到音符/, { timeout: 20_000 });
    await expect(page.locator('.result-bar')).toContainText('轉譜耗時');
  }

  test('邊錄邊轉：錄音中就開始轉譜，停止後很快出結果', async ({ page }) => {
    test.slow();
    const fallbacks = watchFallback(page);
    await mockDisplayMedia(page);
    const card = await openCapture(page);
    await page.waitForFunction(() => (window as unknown as { __ytPlayers?: unknown[] }).__ytPlayers?.length === 1);
    await card.getByRole('button', { name: '開始錄音', exact: true }).click();
    await expect(card.getByRole('status')).toContainText('錄音中');
    await expectLiveTranscription(page, card);
    await expect(page.locator('.tx-card .dropzone')).toContainText(`${TITLE}.webm`);
    // 「原音」試聽用的錄音檔照樣解碼
    await expect(page.getByRole('checkbox', { name: '原音' })).toBeVisible();
    // 錄影片聲音用錄音的門檻預設（sourcePresets.ts 的 CAPTURE_THRESHOLDS），進階設定的滑桿顯示同樣的值
    await page.locator('details.params summary', { hasText: '進階設定' }).click();
    await expect(page.locator('.slider', { hasText: '音符起始門檻' }).locator('.slider-value')).toHaveText('0.65');
    await expect(page.locator('.slider', { hasText: '音符持續門檻' }).locator('.slider-value')).toHaveText('0.30');
    await expect(page.locator('.slider', { hasText: '最短音長' }).locator('.slider-value')).toHaveText('60 ms');
    expect(fallbacks).toEqual([]);
  });

  test('邊錄邊轉：麥克風錄音（Firefox 等）也一樣', async ({ page }) => {
    test.slow();
    const fallbacks = watchFallback(page);
    await asFirefox(page);
    await mockMic(page);
    const card = await openCapture(page);
    await card.getByRole('button', { name: '開始錄音', exact: true }).click();
    await page.getByRole('dialog', { name: '改用麥克風錄音' }).getByRole('button', { name: '用麥克風開始錄音' }).click();
    await expect(card.getByRole('status')).toContainText('麥克風錄音中');
    await expectLiveTranscription(page, card);
    expect(fallbacks).toEqual([]);
  });

  test('沒有 AudioWorklet 的瀏覽器：不邊錄邊轉，錄完照舊整段轉譜', async ({ page }) => {
    test.slow();
    await page.addInitScript(() => {
      Object.defineProperty(window, 'AudioWorkletNode', { configurable: true, value: undefined });
    });
    await mockDisplayMedia(page);
    const card = await openCapture(page);
    await card.getByRole('button', { name: '開始錄音', exact: true }).click();
    await expect(card.getByRole('status')).toContainText('0:02', { timeout: 10_000 });
    await expect(card.getByRole('status')).not.toContainText('轉譜');
    await card.getByRole('button', { name: '停止並轉譜' }).click();
    await expect(page.locator('.result-bar .count')).toContainText(/轉出 \d+ 個音符|沒有偵測到音符/, { timeout: 60_000 });
  });
});
