/**
 * 調音器（/tuner）。一律無視窗。
 * - ?micmock：tunerMock.tone() 合成撥弦聲，走跟真麥克風一樣的音高分析。
 * - 假的 getUserMedia：用 OscillatorNode 當麥克風，測真的錄音路徑、權限被拒，以及離開頁面時關掉麥克風。
 * 設定 TUNER_SHOTS=<資料夾> 會順便存截圖。
 */
import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.TUNER_SHOTS;
const E2 = 82.4069;
const cents = (hz: number, c: number) => hz * 2 ** (c / 1200);

async function noBackend(page: Page) {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
}

async function tone(page: Page, hz: number, ms = 1500) {
  await page.evaluate(([f, d]) => (window as unknown as { tunerMock: { tone(hz: number, ms: number): void } }).tunerMock.tone(f, d), [
    hz,
    ms,
  ] as const);
}

test.describe('調音器（micmock）', () => {
  test.beforeEach(async ({ page }) => {
    await noBackend(page);
  });

  test('認出 6 弦 E2，顯示偏低的音分；調準後顯示「準」', async ({ page }) => {
    await page.goto('/tuner?micmock');
    await expect(page.getByRole('heading', { level: 1, name: '調音器' })).toBeVisible();
    await expect(page.getByRole('radio', { name: /吉他・標準/ })).toHaveAttribute('aria-checked', 'true');

    await page.getByRole('button', { name: /開啟麥克風/ }).click();
    await expect(page.getByRole('button', { name: '關閉麥克風' })).toBeVisible();
    await expect(page.getByTestId('tuner-hint')).toContainText('沒有聲音');

    // 低 12 音分的 E2
    await tone(page, cents(E2, -12));
    await expect(page.getByTestId('tuner-note')).toHaveText('E2');
    await expect(page.getByTestId('tuner-verdict')).toHaveText(/偏低 1[1-3] 音分/);
    await expect(page.getByTestId('tuner-hint')).toContainText('轉緊');
    await expect(page.getByRole('button', { name: /6 弦 E2/ })).toHaveClass(/detected/);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/tuner-desktop-flat.png`, fullPage: true });

    // A2 準
    await tone(page, 110);
    await expect(page.getByTestId('tuner-note')).toHaveText('A2');
    await expect(page.getByTestId('tuner-verdict')).toHaveText(/準/);
    await expect(page.getByTestId('tuner-display')).toHaveClass(/is-in/);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/tuner-desktop-in-tune.png`, fullPage: true });

    // 停了以後回到「沒有聲音」
    await expect(page.getByTestId('tuner-hint')).toContainText('沒有聲音', { timeout: 5000 });
  });

  test('鎖定一根弦：差很多也不跳到隔壁弦', async ({ page }) => {
    await page.goto('/tuner?micmock');
    await page.getByRole('button', { name: /開啟麥克風/ }).click();
    await page.getByRole('button', { name: /5 弦 A2/ }).click();
    await expect(page.getByRole('button', { name: /5 弦 A2/ })).toHaveAttribute('aria-pressed', 'true');
    // A2 低 300 音分（其實比較接近 E2）：鎖定時還是對 A2 算
    await tone(page, cents(110, -300), 4000);
    await expect(page.getByTestId('tuner-note')).toHaveText('A2');
    await expect(page.getByTestId('tuner-verdict')).toHaveText(/偏低 (299|300|301) 音分/);
    await page.getByRole('button', { name: /自動/ }).click();
    await expect(page.getByTestId('tuner-note')).toHaveText('E2');
    await expect(page.getByTestId('tuner-verdict')).toHaveText(/偏高 (199|200|201) 音分/);
  });

  test('記住選的定弦；烏克麗麗低音 G 認得 G3', async ({ page }) => {
    await page.goto('/tuner?micmock');
    await page.getByRole('radio', { name: /烏克麗麗・低音 G/ }).click();
    await page.reload();
    await expect(page.getByRole('radio', { name: /烏克麗麗・低音 G/ })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('button', { name: /開啟麥克風/ }).click();
    await tone(page, cents(196, 20));
    await expect(page.getByTestId('tuner-note')).toHaveText('G3');
    await expect(page.getByTestId('tuner-verdict')).toHaveText(/偏高 (19|20|21) 音分/);
    await expect(page.getByRole('button', { name: /4 弦 G3/ })).toHaveClass(/detected/);
  });

  test('半音階：任何音都認得，沒有弦可選', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/tuner?micmock');
    await page.getByRole('radio', { name: /半音階/ }).click();
    await expect(page.getByRole('group', { name: '弦' })).toHaveCount(0);
    await page.getByRole('button', { name: /開啟麥克風/ }).click();
    await tone(page, cents(440, 10), 3000);
    await expect(page.getByTestId('tuner-note')).toHaveText('A4');
    await expect(page.getByTestId('tuner-verdict')).toHaveText(/偏高 (9|10|11) 音分/);
    await tone(page, cents(277.18, -2), 3000);
    await expect(page.getByTestId('tuner-note')).toHaveText('C#4');
    await expect(page.getByTestId('tuner-verdict')).toHaveText(/準/);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/tuner-chromatic-dark.png`, fullPage: true });
  });

  test('手機 360px：不會橫向捲動，按鈕至少 44px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto('/tuner?micmock');
    await page.getByRole('button', { name: /開啟麥克風/ }).click();
    await tone(page, cents(E2, 8), 3000);
    await expect(page.getByTestId('tuner-verdict')).toHaveText(/偏高|準/);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    for (const b of await page.locator('.tuner button').all()) {
      const box = await b.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.width).toBeGreaterThanOrEqual(44);
    }
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/tuner-360.png`, fullPage: true });
  });
});

test.describe('打開時照現在的樂器選定弦', () => {
  const stored = (page: Page) => page.evaluate(() => [localStorage.getItem('yt2midi.tuning'), localStorage.getItem('yt2midi.ukuleleStrings')]);

  async function open(page: Page, init: Record<string, string>) {
    await noBackend(page);
    await page.addInitScript((kv) => {
      if (sessionStorage.getItem('e2e-init')) return;
      sessionStorage.setItem('e2e-init', '1');
      for (const [k, v] of Object.entries(kv)) localStorage.setItem(`yt2midi.${k}`, v);
    }, init);
    await page.goto('/tuner?micmock');
  }
  const checked = (page: Page) => page.getByRole('radiogroup', { name: '樂器與定弦' }).getByRole('radio', { checked: true });

  for (const [title, init, name] of [
    ['第一次、鋼琴：預設的吉他', { instrument: 'piano' }, /吉他・標準/],
    ['第一次、吉他', { instrument: 'guitar' }, /吉他・標準/],
    ['第一次、烏克麗麗：高音 G', { instrument: 'ukulele' }, /烏克麗麗・標準/],
    ['第一次、烏克麗麗選過低音 G', { instrument: 'ukulele', ukuleleStrings: 'low-g' }, /烏克麗麗・低音 G/],
    ['存的是吉他，現在是烏克麗麗（低音 G）', { instrument: 'ukulele', tuning: 'guitar-standard', ukuleleStrings: 'low-g' }, /烏克麗麗・低音 G/],
    ['存的是烏克麗麗，現在是吉他', { instrument: 'guitar', tuning: 'ukulele-low-g' }, /吉他・標準/],
    ['存的是烏克麗麗，現在是鋼琴：照存的', { instrument: 'piano', tuning: 'ukulele-low-g' }, /烏克麗麗・低音 G/],
    ['存的是半音階：照存的', { instrument: 'ukulele', tuning: 'chromatic' }, /半音階/],
  ] as [string, Record<string, string>, RegExp][]) {
    test(title, async ({ page }) => {
      await open(page, init);
      await expect(checked(page)).toHaveAccessibleName(name);
      // 只是打開，不改存著的選擇
      expect(await stored(page)).toEqual([init.tuning ?? null, init.ukuleleStrings ?? null]);
    });
  }

  test('在這一頁換樂器：跟著換弦，換回來仍是原本的低音 G', async ({ page }) => {
    await open(page, { instrument: 'ukulele' });
    await page.getByRole('radio', { name: /烏克麗麗・低音 G/ }).click();
    const switcher = page.locator('.topbar');
    await switcher.getByRole('menuitemradio', { name: '吉他' }).click();
    await expect(checked(page)).toHaveAccessibleName(/吉他・標準/);
    await expect(page.getByRole('button', { name: /6 弦 E2/ })).toBeVisible();
    await switcher.getByRole('menuitemradio', { name: '烏克麗麗' }).click();
    await expect(checked(page)).toHaveAccessibleName(/烏克麗麗・低音 G/);
  });
});

test.describe('調音器（假的麥克風）', () => {
  test('權限被拒：顯示說明與「再試一次」', async ({ page }) => {
    await noBackend(page);
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
    });
    await page.goto('/tuner');
    await page.getByRole('button', { name: /開啟麥克風/ }).click();
    await expect(page.getByRole('alert')).toContainText('沒有麥克風權限');
    await expect(page.getByRole('button', { name: '再試一次' })).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/tuner-denied.png`, fullPage: true });
  });

  test('用振盪器當麥克風：真的錄音路徑認出 E2；離開頁面就關掉麥克風', async ({ page }) => {
    await noBackend(page);
    await page.addInitScript((hz) => {
      const w = window as unknown as { fakeTracks: MediaStreamTrack[] };
      w.fakeTracks = [];
      navigator.mediaDevices.getUserMedia = async () => {
        const ctx = new AudioContext();
        await ctx.resume();
        const dest = ctx.createMediaStreamDestination();
        // 像吉他：基頻加幾個泛音
        [1, 2, 3, 4].forEach((k, i) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.frequency.value = hz * k;
          g.gain.value = [0.15, 0.25, 0.15, 0.08][i];
          osc.connect(g).connect(dest);
          osc.start();
        });
        w.fakeTracks.push(...dest.stream.getTracks());
        return dest.stream;
      };
    }, cents(E2, -20));
    await page.goto('/tuner');
    await page.getByRole('button', { name: /開啟麥克風/ }).click();
    await expect(page.getByTestId('tuner-note')).toHaveText('E2', { timeout: 10_000 });
    await expect(page.getByTestId('tuner-verdict')).toHaveText(/偏低 (19|20|21) 音分/);

    const ended = () =>
      page.evaluate(() => (window as unknown as { fakeTracks: MediaStreamTrack[] }).fakeTracks.map((t) => t.readyState));
    expect(await ended()).toEqual(['live']);
    // 站內換頁（跟 Link 一樣：pushState + popstate）
    await page.evaluate(() => {
      history.pushState(null, '', '/intro');
      dispatchEvent(new PopStateEvent('popstate'));
    });
    await expect(page.getByRole('heading', { level: 1, name: '調音器' })).toHaveCount(0);
    await expect(page).not.toHaveTitle(/調音器/);
    expect(await ended()).toEqual(['ended']);
  });
});

test.describe('調音器的參考音', () => {
  /**
   * 模擬「喇叭的聲音被麥克風收回去」：接到 ctx.destination 的節點也同時接到一個 MediaStreamDestination，
   * 假的 getUserMedia 就回傳它。所以參考音真的會進到麥克風分析——只有暫停聆聽才擋得住。
   */
  async function loopbackMic(page: Page) {
    await page.addInitScript(() => {
      const w = window as unknown as { ctxs: AudioContext[]; loopTone(hz: number, ms: number): void };
      w.ctxs = [];
      const Orig = window.AudioContext;
      window.AudioContext = class extends Orig {
        constructor(...args: ConstructorParameters<typeof AudioContext>) {
          super(...args);
          w.ctxs.push(this);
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
      const connect = AudioNode.prototype.connect as (this: AudioNode, ...a: unknown[]) => unknown;
      AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) {
        const r = connect.apply(this, a);
        if (a[0] instanceof AudioDestinationNode) connect.call(this, loopOf(this.context));
        return r;
      } as typeof AudioNode.prototype.connect;
      navigator.mediaDevices.getUserMedia = async () => loopOf(w.ctxs[0]).stream;
      // 對照組：不經過參考音、直接從「喇叭」放一個音，確認回授路徑是通的
      w.loopTone = (hz, ms) => {
        const ctx = w.ctxs[0];
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.frequency.value = hz;
        g.gain.value = 0.3;
        osc.connect(g).connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + ms / 1000);
      };
    });
  }

  /** 記下這段期間 tuner-note 出現過的所有文字 */
  async function recordNotes(page: Page) {
    await page.evaluate(() => {
      const w = window as unknown as { seenNotes: string[]; seenTimer: number };
      w.seenNotes = [];
      w.seenTimer = window.setInterval(() => {
        const t = document.querySelector('[data-testid="tuner-note"]')?.textContent ?? '';
        if (!w.seenNotes.includes(t)) w.seenNotes.push(t);
      }, 20);
    });
  }
  const seenNotes = (page: Page) =>
    page.evaluate(() => {
      const w = window as unknown as { seenNotes: string[]; seenTimer: number };
      window.clearInterval(w.seenTimer);
      return w.seenNotes;
    });

  test('吉他參考音：喇叭的聲音回到麥克風也不會被當成你的弦；播完恢復聆聽', async ({ page }) => {
    await noBackend(page);
    await loopbackMic(page);
    await page.goto('/tuner');
    await expect(page.getByTestId('tuner-ref-status')).toContainText('吉他音色');
    await page.getByRole('button', { name: /開啟麥克風/ }).click();
    await expect(page.getByTestId('tuner-verdict')).toHaveText('在聽…');

    await recordNotes(page);
    const ref = page.getByRole('button', { name: '聽 A2（5 弦的音）' });
    await ref.click();
    await expect(ref).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('tuner-ref-status')).toContainText('正在播放 A2');
    await expect(page.getByTestId('tuner-hint')).toContainText('暫停聆聽');
    await expect(page.getByTestId('tuner-verdict')).toHaveText('參考音播放中');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/tuner-reference.png`, fullPage: true });
    // 播完（約 2.4 秒 + 餘量）自己恢復
    await expect(ref).toHaveAttribute('aria-pressed', 'false', { timeout: 6000 });
    await expect(page.getByTestId('tuner-verdict')).toHaveText('在聽…');
    await page.waitForTimeout(500);
    expect(await seenNotes(page)).toEqual(['–']);

    // 對照組：同一條回授路徑放 A2，麥克風聽得到——上面沒認出來是因為暫停，不是因為路徑不通
    await page.evaluate(() => (window as unknown as { loopTone(hz: number, ms: number): void }).loopTone(110, 2000));
    await expect(page.getByTestId('tuner-note')).toHaveText('A2', { timeout: 5000 });
  });

  test('再點一次提早停；半音階模式是 A4 的簡單音；換定弦會停掉參考音', async ({ page }) => {
    await noBackend(page);
    await page.goto('/tuner?micmock');
    await page.getByRole('button', { name: /開啟麥克風/ }).click();
    const e2 = page.getByRole('button', { name: '聽 E2（6 弦的音）' });
    await e2.click();
    await expect(page.getByTestId('tuner-hint')).toContainText('暫停聆聽');
    // 暫停中合成的撥弦聲不算
    await recordNotes(page);
    await tone(page, 110, 1200);
    await page.waitForTimeout(1200);
    expect(await seenNotes(page)).toEqual(['–']);
    await e2.click();
    await expect(e2).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('tuner-verdict')).toHaveText('在聽…');
    await tone(page, 110);
    await expect(page.getByTestId('tuner-note')).toHaveText('A2');

    await page.getByRole('button', { name: '聽 B3（2 弦的音）' }).click();
    await page.getByRole('radio', { name: /半音階/ }).click();
    await expect(page.getByTestId('tuner-ref-status')).not.toContainText('正在播放');
    const a4 = page.getByRole('button', { name: '聽 A4（440 Hz）' });
    await a4.click();
    await expect(page.getByTestId('tuner-ref-status')).toContainText('正在播放 A4');
    await expect(a4).toHaveAttribute('aria-pressed', 'false', { timeout: 5000 });
  });
});
