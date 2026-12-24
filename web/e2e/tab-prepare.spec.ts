/**
 * TAB 指彈（/tab）的練習台：開始前準備卡（麥克風走音高那一路 micPitch）、狀態燈、只看不判定、
 * 按「開始練習」直接跟彈、練完「再練一次」「放慢再練」、「還沒有譜？找譜」。一律無視窗。
 *
 * 假的麥克風：getUserMedia 回傳另一個 AudioContext 上的振盪器（window.fakeTone 控制頻率與開關），
 * 音高照正式的路徑（estimatePitch → PitchTracker）算，不用 micMock。
 */
import { expect, test, type Page } from '@playwright/test';
import ToneMidi from '@tonejs/midi';

interface FakeTone {
  gumCalls: number;
  play(hz: number): void;
  stop(): void;
}

async function setup(page: Page, opts: { instrument?: 'guitar' | 'ukulele'; deny?: boolean; seed?: Record<string, string> } = {}) {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.addInitScript(
    ({ instrument, deny, seed }) => {
      if (!sessionStorage.getItem('e2e-init')) {
        sessionStorage.setItem('e2e-init', '1');
        localStorage.setItem('yt2midi.instrument', instrument);
        localStorage.setItem('yt2midi.showFretboard', '1');
        // 聽到的音不要用鋼琴聲放出來
        localStorage.setItem('yt2midi.micMonitor', '0');
        for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
      }
      const w = window as unknown as { fakeTone: FakeTone };
      let osc: OscillatorNode | null = null;
      let gain: GainNode | null = null;
      let want: number | null = null;
      w.fakeTone = {
        gumCalls: 0,
        play(hz) {
          want = hz;
          if (osc && gain) {
            osc.frequency.value = hz;
            gain.gain.value = 0.3;
          }
        },
        stop() {
          want = null;
          if (gain) gain.gain.value = 0;
        },
      };
      const md = navigator.mediaDevices ?? ({} as MediaDevices);
      md.getUserMedia = async () => {
        w.fakeTone.gumCalls++;
        if (deny) throw new DOMException('denied', 'NotAllowedError');
        const ctx = new AudioContext();
        osc = ctx.createOscillator();
        gain = ctx.createGain();
        gain.gain.value = want == null ? 0 : 0.3;
        if (want != null) osc.frequency.value = want;
        const dest = ctx.createMediaStreamDestination();
        osc.connect(gain);
        gain.connect(dest);
        osc.start();
        await ctx.resume();
        return dest.stream;
      };
      if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { value: md });
    },
    { instrument: opts.instrument ?? 'guitar', deny: !!opts.deny, seed: opts.seed ?? {} },
  );
}

const gumCalls = (page: Page) => page.evaluate(() => (window as unknown as { fakeTone: FakeTone }).fakeTone.gumCalls);
const tone = (page: Page, hz: number | null) =>
  page.evaluate((h) => {
    const t = (window as unknown as { fakeTone: FakeTone }).fakeTone;
    if (h == null) t.stop();
    else t.play(h);
  }, hz);

/** 兩個音的短曲（C4、E4），等待模式在指板上點兩下就練完 */
function shortMidi(): Buffer {
  const midi = new ToneMidi.Midi();
  const track = midi.addTrack();
  track.addNote({ midi: 60, time: 0, duration: 0.8 });
  track.addNote({ midi: 64, time: 1, duration: 0.8 });
  return Buffer.from(midi.toArray());
}

test('吉他第一次：準備卡在舞台上面，按了才開麥克風；撥 6 弦測音準，按「開始練習」直接跟彈', async ({ page }) => {
  await setup(page);
  await page.goto('/tab?demo=1');
  await expect(page.locator('.song-stage .count')).toHaveText(/歡樂頌/);

  // 舞台：光軌、TAB 捲軸、指板；準備卡與狀態燈在上面，舊的「跟彈練習」鍵與頁面底下的麥克風面板都沒有了
  const card = page.getByTestId('prepare-card');
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('data-instrument', 'guitar');
  await expect(page.getByTestId('prepare-status-text')).toHaveText('麥克風關著');
  await expect(page.locator('.tab-lane')).toBeVisible();
  await expect(page.locator('.light-trail')).toBeVisible();
  await expect(page.getByRole('group', { name: '吉他指板' })).toBeVisible();
  await expect(page.getByRole('button', { name: /跟彈練習/ })).toHaveCount(0);
  await expect(page.locator('.mic-pitch')).toHaveCount(0);
  // 卡片打開時它的「開始練習」就是開始鍵
  await expect(page.getByTestId('tab-start')).toHaveCount(0);
  // 打開頁面不會自己開麥克風
  expect(await gumCalls(page)).toBe(0);

  await page.getByTestId('prepare-mic').click();
  await expect(page.getByTestId('prepare-status')).toHaveAttribute('data-mic', 'on');
  expect(await gumCalls(page)).toBe(1);
  await expect(page.getByTestId('prepare-test')).toContainText('6 弦');

  // 6 弦 E2 準
  await tone(page, 82.41);
  await expect(page.getByTestId('prepare-level')).toHaveAttribute('data-on', 'true');
  await expect(page.getByTestId('prepare-tune')).toHaveAttribute('data-tune', 'in', { timeout: 10_000 });
  await expect(page.getByTestId('prepare-status-text')).toHaveText('聽得到 · 已調音');
  await tone(page, null);
  // 低了 40 音分：提醒開調音器
  await page.waitForTimeout(300);
  await tone(page, 82.41 * Math.pow(2, -40 / 1200));
  await expect(page.getByTestId('prepare-tune')).toHaveAttribute('data-tune', 'out', { timeout: 10_000 });
  await expect(page.getByTestId('prepare-tuner')).toBeVisible();
  await tone(page, null);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('yt2midi.stringPrepare') ?? '{}'));
  expect(saved.guitar.tune).toBe('out');

  await page.getByTestId('prepare-start').click();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole('group', { name: '跟彈練習' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.practice-hint')).toBeVisible({ timeout: 10_000 });
  // 上次不準：暫停時提醒去調音
  await page.locator('.player-bar .play').click();
  await expect(page.getByTestId('prepare-tune-reminder')).toHaveText('音不準，去調音');
});

test('麥克風被拒：說明原因，選「只看不判定」照樣播放；節奏模式要麥克風，提示打開準備卡', async ({ page }) => {
  await setup(page, { deny: true });
  await page.goto('/tab?demo=1');
  await expect(page.getByTestId('prepare-card')).toBeVisible();
  await page.getByTestId('prepare-mic').click();
  await expect(page.getByTestId('prepare-mic-error')).toContainText('沒有麥克風權限');
  await expect(page.getByTestId('prepare-mic-error')).toContainText('網站設定');

  await page.getByTestId('prepare-watch').click();
  await expect(page.getByTestId('prepare-card')).toHaveCount(0);
  await expect(page.getByTestId('prepare-status-text')).toHaveText('只看不判定');
  // 不跟彈，照常播放（TAB 捲軸照樣走）
  await expect(page.locator('.player-bar .play')).toHaveAttribute('aria-label', '暫停');
  await expect(page.getByRole('group', { name: '跟彈練習' })).toHaveCount(0);
  await page.locator('.player-bar .play').click();

  // 等待模式還是能開始（點指板彈）
  await expect(page.getByTestId('tab-start')).toHaveText('開始練習（等待）');
  // 節奏模式要用麥克風：說明，按開始改打開準備卡
  await page.getByRole('radiogroup', { name: '跟彈模式' }).getByLabel('節奏').check();
  await expect(page.getByTestId('tab-rhythm-needs-mic')).toBeVisible();
  await page.getByTestId('tab-start').click();
  await expect(page.getByTestId('prepare-card')).toBeVisible();
  await expect(page.getByRole('group', { name: '跟彈練習' })).toHaveCount(0);
});

test('練完：「再練一次」從頭來，「放慢再練」慢一級再開始', async ({ page }) => {
  // 準備卡通過過：只留一行狀態，開始鍵在練法旁邊
  await setup(page, { seed: { 'yt2midi.stringPrepare': JSON.stringify({ guitar: { passedAt: 1, tune: 'in' } }) } });
  await page.goto('/tab');
  await page.getByTestId('tab-file-input').setInputFiles({ name: 'two.mid', mimeType: 'audio/midi', buffer: shortMidi() });
  await expect(page.locator('.fingering-source')).toHaveText('指法由程式推算');
  await expect(page.getByTestId('prepare-card')).toHaveCount(0);
  await expect(page.getByTestId('prepare-status-text')).toHaveText('麥克風關著');

  const board = page.getByRole('group', { name: '吉他指板' });
  const result = page.locator('.practice-result');
  const playThrough = async () => {
    for (let i = 0; i < 10 && !(await result.count()); i++) {
      const target = board.locator('.fretboard-cell.target');
      if (await target.count()) await target.first().click();
      await page.waitForTimeout(200);
    }
    await expect(result).toContainText('練習完成', { timeout: 10_000 });
  };

  await page.getByTestId('tab-start').click();
  await expect(page.getByRole('group', { name: '跟彈練習' })).toBeVisible({ timeout: 10_000 });
  await playThrough();
  await expect(result.getByTestId('practice-slower')).toHaveText('放慢再練（×0.75）');

  await result.getByTestId('practice-again').click();
  await expect(result).toHaveCount(0);
  await playThrough();

  await result.getByTestId('practice-slower').click();
  await expect(result).toHaveCount(0);
  await expect(page.getByRole('group', { name: '播放速度' })).toContainText('×0.75');
  await expect(page.getByRole('group', { name: '跟彈練習' })).toBeVisible();
  await playThrough();
  await expect(result.getByTestId('practice-slower')).toHaveText('放慢再練（×0.5）');
});

test('烏克麗麗：4 弦在準備卡裡選，收起來後狀態燈有小標籤；每次都提醒調音', async ({ page }) => {
  await setup(page, { instrument: 'ukulele', seed: { 'yt2midi.stringPrepare': JSON.stringify({ ukulele: { passedAt: 1, tune: 'in' } }) } });
  await page.goto('/tab?demo=1');
  await expect(page.locator('.song-stage .count')).toHaveText(/歡樂頌/);
  // 通過過：卡片收起來，但烏克麗麗這次還沒檢查，提醒調音
  await expect(page.getByTestId('prepare-card')).toHaveCount(0);
  await expect(page.getByTestId('prepare-tune-reminder')).toHaveText('記得先調音');
  await expect(page.getByTestId('tab-strings-chip')).toHaveText('4 弦：高音 G');

  await page.getByTestId('tab-strings-chip').click();
  const card = page.getByTestId('prepare-card');
  await expect(card).toBeVisible();
  await card.getByTestId('ukulele-strings-low-g').click();
  await expect(page.locator('.fretboard')).toHaveAttribute('data-tuning', 'low-g');
  // 換了定弦（練習台重新載入）卡片還開著
  await expect(card).toBeVisible();
  await card.getByTestId('prepare-close').click();
  await expect(page.getByTestId('tab-strings-chip')).toHaveText('4 弦：低音 G');
});

test('「還沒有譜？找譜」帶著曲名連到找譜', async ({ page }) => {
  await setup(page);
  await page.goto('/tab');
  await expect(page.getByTestId('tab-find-link')).toHaveAttribute('href', '/chords/find');
  await page.getByRole('button', { name: '先玩示範曲' }).click();
  await expect(page.locator('.song-stage .count')).toHaveText(/歡樂頌/);
  // 開了曲子之後在「換一首」選單裡
  await page.getByTestId('change-song').click();
  const href = await page.getByTestId('tab-find-link').getAttribute('href');
  expect(href).toMatch(/^\/chords\/find\?q=/);
  expect(new URLSearchParams(href!.split('?')[1]).get('q')).toMatch(/歡樂頌/);
});
