/**
 * 錄 YouTube 影片聲音轉譜的計時（平常不跑）：從按「停止並轉譜」到出結果要等多久。
 *
 *   YT_CAPTURE_BENCH=1 pnpm exec playwright test yt-capture-bench（在 web 裡）
 *
 * 用假的分頁分享錄一段音階（三角波，每 0.4 秒一個音），真的跑模型。一律無視窗（headless），
 * 無視窗 Chromium 的 WebGL 是軟體算的（SwiftShader），比真的 GPU 慢很多。其他環境變數：
 *   YT_CAPTURE_BENCH_SECS=60   錄幾秒（預設 60）
 *   E2E_PORT=5393              同時有別的 worktree 在跑 e2e 時換個埠
 * 會印出 WebGL renderer、錄音中已轉到哪裡、停止到出結果的秒數，以及有沒有改走整段轉譜。
 * 計時會被同一台機器上的其他負載影響很大：要比較前後時請依序（不要平行）各跑幾次。
 */
import { expect, test } from '@playwright/test';
import { mockPianoApi, startAsPiano } from './piano-helpers';

const BENCH = !!process.env.YT_CAPTURE_BENCH;
const SECS = Number(process.env.YT_CAPTURE_BENCH_SECS) || 60;

test.describe('錄音轉譜計時', () => {
  test.skip(!BENCH, '設 YT_CAPTURE_BENCH=1 才量');
  test.setTimeout((SECS + 600) * 1000);

  test(`錄 ${SECS} 秒，停止到出結果`, async ({ page }) => {
    const logs: string[] = [];
    page.on('console', (m) => {
      if (m.text().includes('[yt-capture]') || m.text().includes('[transcribe]')) logs.push(m.text());
    });
    await page.addInitScript(() => {
      navigator.mediaDevices.getDisplayMedia = async () => {
        const canvas = document.createElement('canvas');
        canvas.getContext('2d')!.fillRect(0, 0, 10, 10);
        const ctx = new AudioContext();
        await ctx.resume();
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        const gain = ctx.createGain();
        gain.gain.value = 0;
        const t0 = ctx.currentTime + 0.05;
        const scale = [60, 62, 64, 65, 67, 69, 71, 72];
        for (let i = 0; i < 2000; i++) {
          const t = t0 + i * 0.4;
          osc.frequency.setValueAtTime(440 * 2 ** ((scale[i % 8] - 69) / 12), t);
          gain.gain.setValueAtTime(0.5, t);
          gain.gain.setValueAtTime(0, t + 0.3);
        }
        const dest = ctx.createMediaStreamDestination();
        osc.connect(gain).connect(dest);
        osc.start();
        return new MediaStream([...canvas.captureStream(5).getVideoTracks(), ...dest.stream.getAudioTracks()]);
      };
    });
    await mockPianoApi(page);
    await page.route(/^https:\/\/([a-z0-9-]+\.)*(youtube|youtube-nocookie|ytimg|googlevideo)\.com\//, (r) =>
      r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html>' }),
    );
    await startAsPiano(page);
    await page.goto('/transcribe?yt=dQw4w9WgXcQ&title=bench');
    const renderer = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return 'no webgl2';
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    });
    const card = page.getByRole('region', { name: '錄下 YouTube 影片的聲音' });
    await card.getByRole('button', { name: '開始錄音', exact: true }).click();
    await expect(card.getByRole('status')).toContainText('錄音中');
    await page.waitForTimeout(SECS * 1000);
    const before = await card.getByRole('status').textContent();
    const t = Date.now();
    await card.getByRole('button', { name: '停止並轉譜' }).click();
    await expect(page.getByText(/轉譜耗時/)).toBeVisible({ timeout: 600_000 });
    const sec = (Date.now() - t) / 1000;
    const result = await page.locator('.result-bar .count').textContent();
    console.log(
      [
        `renderer: ${renderer}`,
        `停止前: ${before}`,
        `停止到出結果: ${sec.toFixed(1)} 秒（${await page.getByText(/轉譜耗時/).textContent()}）`,
        `結果: ${result}`,
        ...logs,
      ].join('\n'),
    );
  });
});
