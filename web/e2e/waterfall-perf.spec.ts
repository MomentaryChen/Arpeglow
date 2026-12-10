/**
 * 瀑布的效能量測與截圖（平常不跑）。
 *
 *   WATERFALL_BENCH=1 npx playwright test waterfall-perf -w web     → 印出每格的 gradient / shadowBlur 次數與畫格間隔
 *   WATERFALL_SHOTS=資料夾 npx playwright test waterfall-perf        → 深淺色 × 一般／簡潔特效 的截圖
 *
 * 用一首很密的 MIDI（每 16 分音符一個 4–6 音的和弦，橫跨整個鍵盤），CPU 降速 4 倍模擬中低階手機。
 * 一律無視窗（headless）。
 */
import { expect, test, type Page } from '@playwright/test';
import ToneMidi from '@tonejs/midi';
const { Midi } = ToneMidi;

const BENCH = !!process.env.WATERFALL_BENCH;
const SHOTS = process.env.WATERFALL_SHOTS;
const THROTTLE = Number(process.env.WATERFALL_THROTTLE) || 4;

/** 很密的曲子：140 BPM、每 16 分音符一組和弦，兩隻手都有，長音和短音混在一起 */
function denseMidi(): Buffer {
  const midi = new Midi();
  const track = midi.addTrack();
  const step = 60 / 140 / 4;
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 16 * 4 * 40; i++) {
    const t = i * step;
    const count = 4 + Math.floor(rand() * 3);
    for (let k = 0; k < count; k++) {
      const pitch = 28 + Math.floor(rand() * 72);
      const dur = step * (1 + Math.floor(rand() * 8));
      track.addNote({ midi: pitch, time: t, duration: dur, velocity: 0.5 + rand() * 0.5 });
    }
  }
  return Buffer.from(midi.toArray());
}

/** 在頁面裡數：瀑布那張 canvas 每格叫了幾次 gradient、設了幾次 shadowBlur、drawImage 幾次；rAF 的間隔 */
function instrument() {
  const w = window as unknown as { __wf: Record<string, number>; __frames: number[] };
  w.__wf = { linear: 0, radial: 0, shadow: 0, drawImage: 0, arc: 0, offscreen: 0 };
  w.__frames = [];
  const P = CanvasRenderingContext2D.prototype;
  const onFall = (ctx: CanvasRenderingContext2D) => !!ctx.canvas.parentElement?.classList.contains('fall');
  const wrap = (name: 'createLinearGradient' | 'createRadialGradient' | 'drawImage' | 'arc', key: string) => {
    const orig = P[name] as (...a: unknown[]) => unknown;
    (P as unknown as Record<string, unknown>)[name] = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
      if (onFall(this)) w.__wf[key]++;
      else w.__wf.offscreen++;
      return orig.apply(this, a);
    };
  };
  wrap('createLinearGradient', 'linear');
  wrap('createRadialGradient', 'radial');
  wrap('drawImage', 'drawImage');
  wrap('arc', 'arc');
  const d = Object.getOwnPropertyDescriptor(P, 'shadowBlur')!;
  Object.defineProperty(P, 'shadowBlur', {
    get: d.get,
    set(this: CanvasRenderingContext2D, v: number) {
      if (v > 0 && onFall(this)) w.__wf.shadow++;
      d.set!.call(this, v);
    },
  });
  let last = 0;
  const loop = (t: number) => {
    if (last) w.__frames.push(t - last);
    last = t;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

async function openDense(page: Page, theme: 'dark' | 'light', effects?: 'simple' | 'full') {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.addInitScript(
    ([t, e]) => {
      localStorage.setItem('yt2midi.theme', t!);
      if (e) localStorage.setItem('yt2midi.fallEffects', e);
      else localStorage.removeItem('yt2midi.fallEffects');
    },
    [theme, effects] as const,
  );
  await page.addInitScript(instrument);
  await page.goto('/midi');
  await expect(page.locator('.fall canvas')).toBeVisible({ timeout: 20_000 });
  await page.locator('#midi-panel-file input[type=file][accept^=".mid"]').setInputFiles({ name: 'dense.mid', mimeType: 'audio/midi', buffer: denseMidi() });
  await expect(page.getByText(/12,800 個音符/)).toBeVisible();
  await expect(page.locator('.fall canvas')).toBeVisible();
}

test.describe('瀑布效能', () => {
  test.skip(!BENCH, '設 WATERFALL_BENCH=1 才量');
  // WATERFALL_PHONE=1：手機的尺寸與像素密度（390 寬、DPR 3）；瀑布本身最少 720 寬，canvas 是 2160 px 寬
  if (process.env.WATERFALL_PHONE) test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  else test.use({ viewport: { width: 1280, height: 900 } });
  test.setTimeout(120_000);

  for (const theme of ['dark', 'light'] as const) {
    test(`密集曲子播放 6 秒（${theme}，CPU ÷${THROTTLE}）`, async ({ page }) => {
      await openDense(page, theme, process.env.WATERFALL_EFFECTS as 'simple' | 'full' | undefined);
      // 從曲子中段開始量：音符多、前面已經過去的也多
      const seek = Number(process.env.WATERFALL_SEEK) || 0;
      if (seek) await page.locator('.seekbar').fill(String(seek));
      // 對照組：關掉瀑布，量的就是頁面其他部分（React 每格重畫、鍵盤）的成本
      if (process.env.WATERFALL_VIEW_OFF) await page.getByRole('checkbox', { name: '瀑布' }).uncheck();
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
      await page.getByRole('button', { name: '播放' }).click();
      await page.waitForTimeout(1500); // 暖機：音色、sprite
      await page.evaluate(() => {
        const w = window as unknown as { __wf: Record<string, number>; __frames: number[] };
        for (const k in w.__wf) w.__wf[k] = 0;
        w.__frames.length = 0;
      });
      await cdp.send('Performance.enable');
      const busy = async () => {
        const { metrics } = await cdp.send('Performance.getMetrics');
        const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
        return { task: m.TaskDuration as number, script: m.ScriptDuration as number };
      };
      const b0 = await busy();
      await page.waitForTimeout(6000);
      const b1 = await busy();
      const r = await page.evaluate(() => {
        const w = window as unknown as { __wf: Record<string, number>; __frames: number[] };
        const f = w.__frames.slice().sort((a, b) => a - b);
        const n = f.length;
        const avg = f.reduce((s, x) => s + x, 0) / n;
        return {
          frames: n,
          avgMs: +avg.toFixed(2),
          p95Ms: +f[Math.floor(n * 0.95)].toFixed(2),
          over20: +((f.filter((x) => x > 20).length / n) * 100).toFixed(1),
          perFrame: Object.fromEntries(Object.entries(w.__wf).map(([k, v]) => [k, +(v / n).toFixed(1)])),
          mode: document.querySelector('.fall')?.getAttribute('data-quality') ?? 'n/a',
        };
      });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      // 主執行緒每格忙了多久（ms，已含降速）：TaskDuration 是全部、ScriptDuration 是 JS
      const perFrameBusy = {
        taskMs: +(((b1.task - b0.task) * 1000) / r.frames).toFixed(2),
        scriptMs: +(((b1.script - b0.script) * 1000) / r.frames).toFixed(2),
      };
      console.log(`[waterfall-bench] ${theme} ${JSON.stringify({ ...r, ...perFrameBusy })}`);
      expect(r.frames).toBeGreaterThan(10);
      // 指定了模式就不能在量的途中被自動降級
      if (process.env.WATERFALL_EFFECTS && !process.env.WATERFALL_VIEW_OFF) expect(r.mode).toBe(process.env.WATERFALL_EFFECTS);
    });
  }
});

test.describe('瀑布截圖', () => {
  test.skip(!SHOTS, '設 WATERFALL_SHOTS=資料夾 才截圖');
  test.setTimeout(60_000);

  for (const theme of ['dark', 'light'] as const) {
    for (const effects of ['full', 'simple'] as const) {
      test(`${theme} / ${effects}`, async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await openDense(page, theme, effects);
        // 停在固定位置：亮著的音、底部光帶、光暈
        await page.locator('.seekbar').fill('12');
        await page.waitForTimeout(300);
        const fall = page.locator('.fall');
        await fall.screenshot({ path: `${SHOTS}/${theme}-${effects}-still.png` });
        // 播放中：火花、閃光
        await page.getByRole('button', { name: '播放' }).click();
        await page.waitForTimeout(1200);
        await fall.screenshot({ path: `${SHOTS}/${theme}-${effects}-playing.png` });
        await page.getByRole('button', { name: '暫停' }).click();
      });
    }
  }
});
