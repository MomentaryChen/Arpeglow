/**
 * 內建鋼琴的觸鍵音色與殘響：設定的預設值、記住、發聲中切換；
 * 另外在頁面裡用 OfflineAudioContext 把 Player 的聲音算出來量（不是用聽的）。
 */
import { expect, midiFixture, openMidiFile, openSettings, mockPianoApi, openLibrary, startAsPiano, test } from './piano-helpers';

test.beforeEach(async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  await openLibrary(page);
});

test('預設觸鍵音色開、殘響關；改了記得住', async ({ page }) => {
  await openMidiFile(page, { name: 'two-hands.mid', buffer: midiFixture() });
  let dialog = await openSettings(page, '聲音');
  await expect(dialog.getByRole('checkbox', { name: '觸鍵音色' })).toBeChecked();
  const reverb = () => dialog.getByRole('group', { name: '殘響', exact: true });
  await expect(reverb().getByRole('button', { name: '關' })).toHaveAttribute('aria-pressed', 'true');

  await dialog.getByRole('checkbox', { name: '觸鍵音色' }).uncheck();
  await reverb().getByRole('button', { name: '大廳' }).click();
  await expect(reverb().getByRole('button', { name: '大廳' })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => [localStorage['yt2midi.pianoTouchTone'], localStorage['yt2midi.pianoReverb']])).toEqual(['0', 'large']);

  await page.reload();
  await page.getByTestId('continue-song').click();
  dialog = await openSettings(page, '聲音');
  await expect(dialog.getByRole('checkbox', { name: '觸鍵音色' })).not.toBeChecked();
  await expect(reverb().getByRole('button', { name: '大廳' })).toHaveAttribute('aria-pressed', 'true');
});

test('音還在響的時候切換設定，不會出錯（consoleGuard）', async ({ page }) => {
  await openMidiFile(page, { name: 'two-hands.mid', buffer: midiFixture() });
  const dialog = await openSettings(page, '聲音'); // 點過頁面，瀏覽器才准發聲
  // 用頁面自己的模組按住幾個鍵，跟螢幕鍵盤走同一條路
  const screen = (fn: 'pressScreenKey' | 'releaseScreenKey', pitches: number[]) =>
    page.evaluate(
      async ({ fn, pitches }) => {
        const m = await import(/* @vite-ignore */ `${location.origin}/src/transcribe/screenPiano.ts`);
        for (const p of pitches) m[fn](p);
      },
      { fn, pitches },
    );
  await screen('pressScreenKey', [60, 64, 67]);
  for (const name of ['小房間', '大廳', '關', '大廳', '小房間']) {
    await dialog.getByRole('group', { name: '殘響', exact: true }).getByRole('button', { name }).click();
    await dialog.getByRole('checkbox', { name: '觸鍵音色' }).click();
  }
  await screen('pressScreenKey', [72]);
  await screen('releaseScreenKey', [60, 64, 67, 72]);
  await page.waitForTimeout(300); // 換下來的殘響 0.2 秒後才斷開
  await expect(dialog.getByRole('checkbox', { name: '觸鍵音色' })).not.toBeChecked();
});

test('算出來的聲音：力度 90 跟以前一樣，輕的又暗又小聲，重的亮，殘響有尾巴、不破音', async ({ page }) => {
  const m = await page.evaluate(async () => {
    const load = (f: string) => import(/* @vite-ignore */ `${location.origin}/src/transcribe/${f}.ts`);
    const [{ Player }, { loadPiano }, { setPianoSound }] = await Promise.all([load('player'), load('piano'), load('pianoSound')]);
    const RATE = 48000;
    const piano = await loadPiano(new OfflineAudioContext(1, 1, RATE));

    async function render(sound: object, sec: number, notes: number[], velocity: number, release?: number) {
      setPianoSound(sound);
      const ctx = new OfflineAudioContext(2, sec * RATE, RATE);
      // 開始算之前 state 是 suspended，liveOn 會以為瀏覽器還不准發聲
      Object.defineProperty(ctx, 'state', { value: 'running' });
      const p = new Player(ctx);
      p.setPiano(piano);
      for (const n of notes) p.liveOn(n, velocity / 127);
      if (release !== undefined) {
        void ctx.suspend(release).then(() => {
          p.liveAllOff();
          void ctx.resume();
        });
      }
      return (await ctx.startRendering()).getChannelData(0);
    }
    const level = (d: Float32Array, a: number, z: number) => {
      let e = 0;
      for (let i = Math.round(a * RATE); i < z * RATE; i++) e += d[i] ** 2;
      return 10 * Math.log10(e / ((z - a) * RATE) + 1e-20);
    };
    /** 前 0.17 秒的頻譜重心（Hz） */
    const centroid = (d: Float32Array) => {
      const n = 8192;
      let sum = 0;
      let weighted = 0;
      for (let k = 2; k < 700; k++) {
        let re = 0;
        let im = 0;
        for (let i = 0; i < n; i++) {
          const x = d[i + 800] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
          re += x * Math.cos((2 * Math.PI * k * i) / n);
          im += x * Math.sin((2 * Math.PI * k * i) / n);
        }
        const mag = Math.hypot(re, im);
        sum += mag;
        weighted += mag * ((k * RATE) / n);
      }
      return weighted / sum;
    };
    /** 有 NaN 就回傳 NaN */
    const peak = (d: Float32Array) => d.reduce((a, x) => Math.max(a, Math.abs(x)), 0);

    const on = { touch: true, reverb: 'off' };
    const old = { touch: false, reverb: 'off' };
    const tones = [];
    for (const v of [20, 50, 90, 127]) {
      const d = await render(on, 1, [60], v);
      const o = await render(old, 1, [60], v);
      tones.push({ centroid: centroid(d), level: level(d, 0, 1), oldLevel: level(o, 0, 1) });
    }
    const tails: Record<string, number[]> = {};
    for (const reverb of ['off', 'small', 'large']) {
      const d = await render({ touch: true, reverb }, 4, [60], 90, 0.3);
      tails[reverb] = [level(d, 1.1, 1.2), level(d, 1.8, 1.9), level(d, 3.8, 3.9)];
    }
    const loud = await render({ touch: true, reverb: 'large' }, 2, [36, 48, 60, 64, 67, 72, 76, 79, 84, 88], 127);
    return { tones, tails, peak: peak(loud) };
  });

  const [soft, mid, usual, hard] = m.tones;
  expect(soft.centroid).toBeLessThan(mid.centroid);
  expect(mid.centroid).toBeLessThan(usual.centroid);
  expect(usual.centroid).toBeLessThan(hard.centroid);
  expect(Math.abs(usual.level - usual.oldLevel)).toBeLessThan(0.1);
  expect(soft.level).toBeLessThan(soft.oldLevel - 3);
  // 放開 0.3 秒的音：小房間 1.1 秒已經安靜，大廳 1.8 秒還有尾巴，3.8 秒都沒了
  expect(m.tails.small[0]).toBeGreaterThan(m.tails.off[0]);
  expect(m.tails.small[1]).toBeLessThan(-90);
  expect(m.tails.large[1]).toBeGreaterThan(-75);
  expect(m.tails.large[2]).toBeLessThan(-90);
  expect(m.peak).toBeGreaterThan(0.3);
  expect(m.peak).toBeLessThan(1);
});
