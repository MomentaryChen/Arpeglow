/**
 * 和弦跟彈的「聽我彈（麥克風）」：校準延遲、準 / 早了 / 晚了、練習紀錄。一律無視窗。
 *
 * 假的麥克風：getUserMedia 回傳跟彈頁自己那個 AudioContext 上的 MediaStreamDestination。
 * - 「彈的人」：每響一下高頻嘀嗒（「聽我彈」用的 3 / 3.6 kHz），就在嘀嗒時間 + offset 秒把一個合成的刷弦
 *   （src/chords/listenSignals.ts，跟和弦聲同一套撥弦合成）送進麥克風。offset 就是我們知道的「延遲 + 手的時間差」。
 * - 「喇叭漏進麥克風」：接到喇叭（ctx.destination）的聲音也同時送進麥克風，所以嘀嗒本身也會被麥克風聽到。
 * 設定 CHORD_LISTEN_SHOTS=<資料夾> 會順便存截圖。
 */
import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.CHORD_LISTEN_SHOTS;

interface FakeMic {
  gumCalls: number;
  tracks: MediaStreamTrack[];
  /** 彈的人比嘀嗒晚幾秒刷 */
  offset: number;
  /** false：沒有人刷，只有漏進來的聲音 */
  strumming: boolean;
  strums: number;
}

async function fakeMic(page: Page, offset: number) {
  await page.addInitScript((initialOffset) => {
    const w = window as unknown as { fakeMic: FakeMic };
    const mic: FakeMic = { gumCalls: 0, tracks: [], offset: initialOffset, strumming: true, strums: 0 };
    w.fakeMic = mic;
    const ctxs: AudioContext[] = [];
    const Orig = window.AudioContext;
    window.AudioContext = class extends Orig {
      constructor(...args: ConstructorParameters<typeof AudioContext>) {
        super(...args);
        ctxs.push(this);
      }
    };
    const loops = new WeakMap<BaseAudioContext, MediaStreamAudioDestinationNode>();
    const loopOf = (ctx: BaseAudioContext) => {
      let d = loops.get(ctx);
      if (!d) {
        d = (ctx as AudioContext).createMediaStreamDestination();
        loops.set(ctx, d);
      }
      return d;
    };
    // 喇叭的聲音也漏進麥克風（小聲一點）
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...a: unknown[]) => unknown;
    AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) {
      const r = connect.apply(this, a);
      if (a[0] instanceof AudioDestinationNode) {
        const bleed = this.context.createGain();
        bleed.gain.value = 0.5;
        connect.call(this, bleed);
        connect.call(bleed, loopOf(this.context));
      }
      return r;
    } as typeof AudioNode.prototype.connect;

    // 一下刷弦（C 和弦、下刷），每個取樣率算一次
    const strumBuffers = new Map<number, Promise<Float32Array>>();
    const strumWave = (rate: number) => {
      let p = strumBuffers.get(rate);
      if (!p) {
        p = import(/* @vite-ignore */ '/src/chords/listenSignals.ts').then((m) =>
          m.renderTrack({ sampleRate: rate, seconds: 2, strums: [{ time: 0, chord: 'C', velocity: 0.8, strumMs: 20 }] }),
        );
        strumBuffers.set(rate, p);
      }
      return p;
    };
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (this: OscillatorNode, when?: number) {
      start.call(this, when);
      const hz = this.frequency.value;
      if (!mic.strumming || (hz !== 3000 && hz !== 3600)) return;
      const ctx = this.context as AudioContext;
      const at = (when ?? ctx.currentTime) + mic.offset;
      void strumWave(ctx.sampleRate).then((wave) => {
        const buf = ctx.createBuffer(1, wave.length, ctx.sampleRate);
        buf.copyToChannel(wave as Float32Array<ArrayBuffer>, 0);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        connect.call(src, loopOf(ctx));
        src.start(Math.max(at, ctx.currentTime));
        mic.strums++;
      });
    };
    navigator.mediaDevices.getUserMedia = async () => {
      mic.gumCalls++;
      const ctx = ctxs[ctxs.length - 1];
      const stream = loopOf(ctx).stream.clone();
      mic.tracks.push(...stream.getTracks());
      return stream;
    };
  }, offset);
}

const mic = (page: Page) => page.evaluate(() => {
  const m = (window as unknown as { fakeMic: FakeMic }).fakeMic;
  return { gumCalls: m.gumCalls, states: m.tracks.map((t) => t.readyState), strums: m.strums };
});
const setMic = (page: Page, patch: Partial<Pick<FakeMic, 'offset' | 'strumming'>>) =>
  page.evaluate((p) => Object.assign((window as unknown as { fakeMic: FakeMic }).fakeMic, p), patch);

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.addInitScript(() => {
    try {
      if (!localStorage.getItem('yt2midi.instrument')) localStorage.setItem('yt2midi.instrument', 'guitar');
    } catch {}
  });
});

const player = (page: Page) => page.getByTestId('chord-play');

/** 截圖：目前和弦的卡片與「聽我彈」面板都在畫面裡 */
async function shotStage(page: Page, name: string) {
  await page.locator('.cp-stage').evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY - 80));
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

async function turnOnMic(page: Page) {
  await page.getByTestId('cp-mic').click();
  await expect(page.getByTestId('cp-mic-intro')).toContainText('不錄音、不存檔、不上傳');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/listen-intro.png`, fullPage: true });
  await page.getByTestId('cp-mic-accept').click();
  await expect(player(page)).toHaveAttribute('data-mic', 'on');
}

async function calibrate(page: Page): Promise<number> {
  await page.getByTestId('cp-calibrate').click();
  await expect(page.getByTestId('cp-calib')).toContainText('校準中');
  if (SHOTS) {
    await expect(page.getByTestId('cp-calib')).toContainText('跟著嗶聲刷下去', { timeout: 5000 });
    await page.screenshot({ path: `${SHOTS}/listen-calibrating.png`, fullPage: true });
  }
  const result = page.getByTestId('cp-calib-result');
  await expect(result).toBeVisible({ timeout: 20_000 });
  return Number((await result.textContent())?.match(/延遲 (-?\d+) ms/)?.[1] ?? NaN);
}

test('試聽模式不開麥克風，也沒有「聽我彈」', async ({ page }) => {
  await fakeMic(page, 0.15);
  await page.goto('/chords/play?demo=twinkle&listen=1');
  await expect(player(page)).toHaveAttribute('data-mode', 'listen');
  await expect(page.getByTestId('cp-mic')).toHaveCount(0);
  await page.getByTestId('cp-play').click();
  await expect(player(page)).toHaveAttribute('data-event', '1', { timeout: 6000 });
  await page.getByTestId('cp-play').click();
  // 換到練習再換回試聽：只要沒按，都不會要麥克風
  await page.getByRole('radio', { name: /練習/ }).click();
  await expect(page.getByTestId('cp-mic')).toBeVisible();
  await page.getByTestId('cp-listen').click();
  await page.getByTestId('cp-play').click();
  expect((await mic(page)).gumCalls).toBe(0);
});

test('校準延遲 → 準 / 晚了 / 早了 → 存成練習紀錄，和弦練習首頁看得到', async ({ page }) => {
  test.setTimeout(120_000);
  const OFFSET = 0.15;
  await fakeMic(page, OFFSET);
  await page.goto('/chords/play?demo=twinkle');
  await expect(page.getByTestId('cp-calib-status')).toContainText('還沒校準');
  expect((await mic(page)).gumCalls).toBe(0);

  await turnOnMic(page);
  expect((await mic(page)).gumCalls).toBe(1);
  // 沒戴耳機：和弦聲先關掉，並說明原因
  await expect(page.getByTestId('cp-bleed-note')).toContainText('先關掉和弦聲');

  const ms = await calibrate(page);
  await expect(page.getByTestId('cp-calib-result')).toContainText('校準好了');
  // 彈的人晚 150 ms；MediaStream 這條路本身還會多一點延遲
  expect(ms).toBeGreaterThanOrEqual(140);
  expect(ms).toBeLessThanOrEqual(260);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('yt2midi.chordLatency') ?? 'null'));
  expect(Math.round(stored.ms)).toBe(ms);
  await expect(page.getByTestId('cp-calib-status')).toContainText(`延遲約 ${ms} ms`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/listen-calibrated.png`, fullPage: true });

  // 跟著拍子刷（跟校準時一樣的時間差）：準
  await page.getByTestId('cp-play').click();
  const playedAt = Date.now();
  await expect(page.getByTestId('cp-timing')).toHaveAttribute('data-verdict', 'onTime', { timeout: 15_000 });
  await expect(page.getByTestId('cp-tally')).toContainText(/準 [2-9]/, { timeout: 10_000 });
  if (SHOTS) await shotStage(page, 'listen-on-time');

  // 晚 160 ms
  await setMic(page, { offset: OFFSET + 0.16 });
  await expect(page.getByTestId('cp-timing')).toHaveAttribute('data-verdict', 'late', { timeout: 8000 });
  await expect(page.getByTestId('cp-timing')).toContainText(/晚了\s*\+1[3-9]\d ms/);
  if (SHOTS) await shotStage(page, 'listen-late');

  // 早 140 ms
  await setMic(page, { offset: OFFSET - 0.14 });
  await expect(page.getByTestId('cp-timing')).toHaveAttribute('data-verdict', 'early', { timeout: 8000 });
  await expect(page.getByTestId('cp-timing')).toContainText('早了');
  if (SHOTS) await shotStage(page, 'listen-early');

  // 停下來、離開這一頁：練習紀錄存起來，麥克風關掉（少於 10 秒的練習不存，所以至少練 12 秒）
  await page.waitForTimeout(Math.max(0, 12_000 - (Date.now() - playedAt)));
  await page.getByTestId('cp-play').click();
  await page.getByRole('link', { name: '← 和弦譜' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '和弦練習' })).toBeVisible();
  expect((await mic(page)).states.every((s) => s === 'ended')).toBe(true);
  const line = page.locator('.chord-demo').getByTestId('practice-line');
  await expect(line).toContainText('上次練習 剛剛');
  await expect(line).toContainText(/換和弦最佳 \d+% 準/);
  await expect(page.getByTestId('practice-records')).toContainText('1 筆和弦練習紀錄');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/hub-records.png`, fullPage: true });

  const saved = await page.evaluate(
    () =>
      new Promise<Record<string, unknown>[]>((resolve, reject) => {
        const r = indexedDB.open('arpeglow-chord-practice', 1);
        r.onerror = () => reject(r.error);
        r.onsuccess = () => {
          const q = r.result.transaction('sessions').objectStore('sessions').getAll();
          q.onsuccess = () => resolve(q.result);
          q.onerror = () => reject(q.error);
        };
      }),
  );
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({ demoId: 'twinkle', title: '小星星', instrument: 'guitar', tempo: 80, mic: true, tolerance: 'normal' });
  expect(saved[0].onTime as number).toBeGreaterThanOrEqual(2);
  expect(saved[0].late as number).toBeGreaterThanOrEqual(1);
  expect(saved[0].early as number).toBeGreaterThanOrEqual(1);
  expect(saved[0].durationSec as number).toBeGreaterThanOrEqual(10);

  // 跟彈頁的「最近練習」：逐筆刪除
  await page.goto('/chords/play?demo=twinkle');
  await expect(page.getByTestId('cp-history-item')).toHaveCount(1);
  await expect(page.getByTestId('cp-history')).toContainText(/準 \d+%/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/play-history.png`, fullPage: true });
  await page.getByTestId('cp-history-item').getByRole('button', { name: /刪除/ }).click();
  await expect(page.getByTestId('cp-history')).toHaveCount(0);
  // 重新整理之後校準還在，不用再校一次
  await expect(page.getByTestId('cp-calib-status')).toContainText(`延遲約 ${ms} ms`);
});

test('沒有人刷、只有喇叭的嘀嗒漏進麥克風：校準失敗，不會把嘀嗒當成你', { tag: '@slow' }, async ({ page }) => {
  test.setTimeout(60_000);
  await fakeMic(page, 0.15);
  await page.goto('/chords/play?demo=twinkle');
  await setMic(page, { strumming: false });
  await turnOnMic(page);
  await calibrate(page);
  await expect(page.getByTestId('cp-calib-result')).toContainText('只聽到 0 下');
  await expect(page.getByTestId('cp-calib-status')).toContainText('還沒校準');
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.chordLatency'))).toBeNull();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/listen-calib-fail.png`, fullPage: true });
});

test('換到試聽就關掉麥克風；練習紀錄可以清除全部', { tag: '@slow' }, async ({ page }) => {
  test.setTimeout(60_000);
  await fakeMic(page, 0.15);
  await page.goto('/chords/play?demo=twinkle');
  await turnOnMic(page);
  // 練 11 秒（沒校準，只記時間與換和弦次數）
  await page.getByTestId('cp-play').click();
  await page.waitForTimeout(11_000);
  await page.getByTestId('cp-listen').click();
  await expect(player(page)).toHaveAttribute('data-mode', 'listen');
  await expect(player(page)).toHaveAttribute('data-mic', 'off');
  expect((await mic(page)).states).toEqual(['ended']);
  await expect(page.getByTestId('cp-history-item')).toHaveCount(1);
  await expect(page.getByTestId('cp-history-item')).toContainText('沒有算準確率');

  await page.goto('/chords');
  page.once('dialog', (d) => void d.accept());
  await page.getByTestId('practice-clear').click();
  await expect(page.getByTestId('practice-records')).toHaveCount(0);
  await expect(page.getByTestId('practice-line')).toHaveCount(0);
});

test('沒有 AudioWorklet 的瀏覽器：退回 AnalyserNode，一樣校準得出來', { tag: '@slow' }, async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    delete (window as unknown as { AudioWorkletNode?: unknown }).AudioWorkletNode;
  });
  await fakeMic(page, 0.15);
  await page.goto('/chords/play?demo=twinkle');
  await turnOnMic(page);
  const ms = await calibrate(page);
  await expect(page.getByTestId('cp-calib-result')).toContainText('校準好了');
  expect(ms).toBeGreaterThanOrEqual(120);
  expect(ms).toBeLessThanOrEqual(280);
});

test('麥克風權限被拒：顯示說明，不影響跟彈', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
  });
  await page.goto('/chords/play?demo=twinkle');
  await page.getByTestId('cp-mic').click();
  await page.getByTestId('cp-mic-accept').click();
  await expect(page.getByTestId('cp-mic-error')).toContainText('沒有麥克風權限');
  await expect(player(page)).toHaveAttribute('data-mic', 'off');
  await page.getByTestId('cp-play').click();
  await expect(player(page)).toHaveAttribute('data-playing', 'true');
});
