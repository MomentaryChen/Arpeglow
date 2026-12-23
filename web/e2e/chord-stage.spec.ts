/**
 * 和弦跟彈的練習畫面（/chords/play）：開始鍵不用捲動、練習中頁面不捲、大字 / 整頁譜切換不掉拍、
 * 烏克麗麗的舞台跟吉他不同、結果圈的就是這一輪沒對上的轉換。一律無視窗。
 */
import { expect, test, type Page } from '@playwright/test';
import { fakeMic, mic, setMic } from './chord-mic';
import { closeDialog, leaveStage, openSettings, player } from './chord-page';

const SIZES = [
  [1440, 900],
  [1180, 746],
  [820, 1106],
  [375, 812],
  [844, 390],
] as const;

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
});

/** 選過樂器、通過過準備卡（除非 fresh） */
async function open(page: Page, instrument: 'guitar' | 'ukulele', { fresh = false, query = '' } = {}) {
  await page.addInitScript(
    ([inst, skip]) => {
      if (sessionStorage.getItem('e2e.seeded')) return;
      sessionStorage.setItem('e2e.seeded', '1');
      localStorage.setItem('yt2midi.instrument', inst);
      if (skip) localStorage.setItem('yt2midi.stringPrepare', JSON.stringify({ [inst]: { passedAt: 1, tune: 'in' } }));
    },
    [instrument, fresh ? '' : '1'] as const,
  );
  await page.goto(`/chords/play?demo=twinkle${query}`);
}

/** 播放位置（data-beat）與這一刻的時間，在頁面裡一起讀 */
const position = (page: Page) =>
  page.evaluate(() => ({ beat: Number(document.querySelector('[data-testid="chord-play"]')?.getAttribute('data-beat')), at: performance.now() }));

for (const [width, height] of SIZES) {
  test(`${width}×${height}：第一次打開不用捲動就按得到開始；練習中蓋住頁首、頁面不捲，離開還原`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, 'guitar', { fresh: true });
    await expect(page.getByTestId('prepare-card')).toBeVisible();
    const play = page.getByTestId('cp-play');
    await expect(play).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => scrollY)).toBe(0);
    // 真的按得到：正中央最上面的就是這顆按鈕
    const top = await play.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    });
    expect(top).toBe(true);

    await play.click();
    await expect(player(page)).toHaveAttribute('data-event', '0');
    const stage = await page.getByTestId('cp-stage').boundingBox();
    expect(stage).toEqual({ x: 0, y: 0, width, height });
    // 滾輪、鍵盤都捲不動頁面，控制列一直在畫面裡
    await page.mouse.move(width / 2, height / 3);
    await page.mouse.wheel(0, 900);
    await page.keyboard.press('End');
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await expect(play).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('cp-leave')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.app > header')).toHaveAttribute('inert', '');

    await leaveStage(page);
    await expect(player(page)).toHaveAttribute('data-playing', 'false');
    await expect(page.locator('.app > header')).not.toHaveAttribute('inert', '');
    await expect(page.locator('html')).not.toHaveClass(/cp-stage-open/);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  });
}

test('練習中用瀏覽器的上一頁離開：頁面捲動與頁首也會還原', async ({ page }) => {
  await open(page, 'guitar');
  await page.goto('/chords');
  await page.getByRole('link', { name: '開始練示範曲' }).click();
  await page.getByTestId('cp-play').click();
  await expect(page.locator('html')).toHaveClass(/cp-stage-open/);
  await page.goBack();
  await expect(page).toHaveURL(/\/chords$/);
  await expect(page.locator('html')).not.toHaveClass(/cp-stage-open/);
  await expect(page.locator('.app > header')).not.toHaveAttribute('inert', '');
});

test('練習中切換大字 / 整頁譜：不停、不掉拍；每把琴各記一個，改別的設定也不會洗掉', async ({ page }) => {
  await open(page, 'ukulele', { query: '&listen=1' });
  await page.getByTestId('cp-play').click();
  await expect(page.getByTestId('cp-big')).toBeVisible();
  await expect(player(page)).toHaveAttribute('data-beat', '2');
  const before = await position(page);
  await page.getByTestId('cp-view-full').click();
  await expect(page.getByTestId('cp-full')).toBeVisible();
  await expect(page.getByTestId('cp-big')).toHaveCount(0);
  await expect(player(page)).toHaveAttribute('data-playing', 'true');
  await page.waitForTimeout(700);
  await page.getByTestId('cp-view-big').click();
  await expect(page.getByTestId('cp-big')).toBeVisible();
  await page.waitForTimeout(700);
  const after = await position(page);
  // 80 BPM：走過的拍數就是經過的時間（顯示到整數拍，所以最多差一拍）
  const expected = ((after.at - before.at) / 1000) * (80 / 60);
  expect(Math.abs(after.beat - before.beat - expected)).toBeLessThanOrEqual(1.05);

  // 記在 yt2midi.chordPlay：烏克麗麗整頁譜、吉他還是大字
  await page.getByTestId('cp-view-full').click();
  await leaveStage(page);
  await page.getByRole('radio', { name: '練習', exact: true }).click();
  await openSettings(page);
  await page.getByRole('button', { name: /^和弦聲/ }).click();
  await page.reload();
  await page.getByTestId('cp-play').click();
  await expect(page.getByTestId('cp-full')).toBeVisible();
  await openSettings(page);
  await page.getByRole('radio', { name: '吉他' }).click();
  await closeDialog(page);
  await expect(page.getByTestId('cp-big')).toBeVisible();
});

test('烏克麗麗的舞台：歌詞最大、下一句從下面升上來；吉他是和弦名最大、藍邊從右邊過來', async ({ page }) => {
  await open(page, 'ukulele', { query: '&listen=1' });
  const start = async () => {
    await page.locator('button[data-line]', { hasText: '滿天' }).first().click();
    await page.getByTestId('cp-play').click();
    await expect(page.getByTestId('cp-current')).toHaveText('F');
  };
  const size = (id: string) => page.getByTestId(id).evaluate((el) => Number(el.getAttribute('font-size')));
  const wash = () => page.getByTestId('cp-wash').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform)).then((m) => [m.e, m.f]);

  await start();
  await expect(page.getByTestId('cp-lyric')).toHaveText('滿天');
  await expect(page.getByTestId('cp-next-lyric')).toHaveText('都是');
  await expect(page.getByTestId('cp-next')).toHaveText('C');
  expect(await size('cp-lyric')).toBeGreaterThan((await size('cp-current')) * 1.5);
  await expect(page.getByRole('img', { name: /^烏克麗麗 F 和弦：/ })).toBeVisible();
  const [ux, uy] = await wash();
  expect(ux).toBe(0);
  await expect.poll(async () => (await wash())[1]).toBeLessThan(uy);

  await openSettings(page);
  await page.getByRole('radio', { name: '吉他' }).click();
  await closeDialog(page);
  await leaveStage(page);
  await start();
  await expect(page.getByTestId('cp-lyric')).toHaveCount(0);
  await expect(page.getByTestId('cp-next')).toHaveText('C');
  expect(await size('cp-current')).toBeGreaterThan(await size('cp-next'));
  await expect(page.getByRole('img', { name: /^吉他 F 和弦：/ })).toBeVisible();
  const [gx, gy] = await wash();
  expect(gy).toBe(0);
  await expect.poll(async () => (await wash())[0]).toBeLessThan(gx);
});

test('有開麥克風：結果的數字、譜上的判定與紅圈，跟這一輪彈的一樣；只練這段會重複那幾小節', async ({ page }) => {
  test.setTimeout(90_000);
  const OFFSET = 0.15;
  await fakeMic(page, OFFSET);
  await open(page, 'guitar');
  await page.getByTestId('prepare-listen').click();
  await expect(player(page)).toHaveAttribute('data-mic', 'on');
  await page.getByTestId('cp-calib-reminder').click();
  await page.getByTestId('cp-calibrate').click();
  await expect(page.getByTestId('cp-calib-result')).toContainText('校準好了', { timeout: 20_000 });
  await page.getByTestId('prepare-close').click();

  // 預備拍 4 下，之後第 n 拍是第 4 + n 下。前奏 C（0–4 拍）G（4）C（6），歌詞從第 8 拍起兩拍一個：C C F C F C…
  // 讓第一次 C→G（第 4 拍）晚、C→F（第 12 拍）晚、下一次 C→F（第 16 拍）早，其他照拍子
  await setMic(page, { clicks: 0, plan: { 8: 0.16, 16: 0.16, 20: -0.14 } });
  await page.getByTestId('cp-play').click();
  await expect(page.getByTestId('cp-timing')).toHaveAttribute('data-verdict', 'late', { timeout: 15_000 });
  await expect(page.getByTestId('cp-timing')).toContainText('晚');
  await expect(player(page)).toHaveAttribute('data-event', '8', { timeout: 30_000 });
  await page.waitForTimeout(900);
  await leaveStage(page);

  const result = page.getByTestId('cp-after');
  await expect(result).toBeVisible();
  const count = (v: string) => page.locator(`[data-testid="cp-last-run"] [data-count="${v}"] b`).textContent().then(Number);
  const [onTime, early, late, missed] = await Promise.all(['onTime', 'early', 'late', 'missed'].map(count));
  expect([early, late, missed]).toEqual([1, 2, 0]);
  expect(onTime).toBeGreaterThanOrEqual(5);
  // 譜上每個和弦的判定加起來就是上面的數字
  const marks = (v: string) => page.locator(`.cp-sheet .cp-chord .cp-v.is-${v}`).count();
  expect(await Promise.all(['onTime', 'early', 'late', 'missed'].map(marks))).toEqual([onTime, early, late, missed]);
  // C→F 兩次都沒對上，C→G 只有一次：圈的是兩個 F
  const events = await page.getByTestId('cp-weak').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-event'))));
  expect(events).toHaveLength(2);
  for (const e of events) {
    const chord = page.locator(`.cp-sheet [data-ev="${e}"]`);
    await expect(chord.locator('.cp-chord-name')).toHaveText('F');
    await expect(chord.locator('.cp-v')).toHaveClass(/is-(late|early)/);
  }
  await expect(page.getByTestId('cp-advice')).toContainText('C 換 F，2 次裡有 2 次沒對上（早 1、晚 1）');
  await expect(result).toContainText('練這裡');
  await expect(page.getByTestId('cp-again')).toBeVisible();
  await expect(page.getByTestId('cp-slower')).toBeVisible();

  // 只練這段：前一個和弦（第 10 拍的 C）到 F，補滿整小節重複
  await page.getByTestId('cp-loop-weak').click();
  await expect(player(page)).toHaveAttribute('data-playing', 'true');
  await expect(page.getByTestId('cp-countin')).toHaveCount(0, { timeout: 6000 });
  await expect(page.getByTestId('cp-scoreline')).toContainText('重複第 3–4 小節');
  const at = (await position(page)).beat;
  expect(at).toBeGreaterThanOrEqual(8);
  expect(at).toBeLessThan(16);
  await leaveStage(page);
  expect((await mic(page)).gumCalls).toBe(1);
});

test('沒開麥克風：彈完沒有分數，只有再練一次、放慢再練、回到譜', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('yt2midi.chordPlay', JSON.stringify({ countIn: false })));
  await open(page, 'guitar');
  // 跳到最後一行再彈，不用等整首
  await page.locator('button[data-line]').last().click();
  for (let i = 0; i < 12; i++) await page.getByRole('button', { name: '快一點' }).click();
  await page.getByTestId('cp-play').click();
  await expect(page.getByTestId('cp-status')).toHaveText(/彈完了/, { timeout: 15_000 });
  await expect(player(page)).toHaveAttribute('data-view', 'song');
  await expect(page.getByTestId('cp-after')).toHaveCount(0);
  await expect(page.locator('.cp-v')).toHaveCount(0);
  await expect(page.getByTestId('cp-loop-weak')).toHaveCount(0);
  await expect(page.getByTestId('cp-slower')).toBeInViewport({ ratio: 1 });
  await page.getByTestId('cp-back-sheet').click();
  await expect(page.getByTestId('cp-play')).toBeVisible();
  // 再練一次從頭開始
  await page.getByTestId('cp-play').click();
  await expect(player(page)).toHaveAttribute('data-event', '0');
});

test('練習中按麥克風：先停下來，準備卡在面板裡打開；Esc 先關面板，再按一次才離開', async ({ page }) => {
  await fakeMic(page, 0.15);
  await open(page, 'guitar');
  await page.getByTestId('cp-play').click();
  await expect(page.getByTestId('cp-mic')).toContainText('麥克風關著');
  await page.getByTestId('cp-mic').click();
  await expect(player(page)).toHaveAttribute('data-playing', 'false');
  await expect(page.getByTestId('cp-mic-dialog').getByTestId('prepare-card')).toBeVisible();
  // 只有按了按鈕才開麥克風
  expect((await mic(page)).gumCalls).toBe(0);
  await page.getByTestId('cp-mic-dialog').getByTestId('prepare-mic').click();
  await expect(player(page)).toHaveAttribute('data-mic', 'on');
  await expect(page.getByTestId('cp-calibrate')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('cp-stage')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('cp-stage')).toHaveCount(0);
});

test('播放很順：四倍慢的處理器上，React 一拍只更新一兩次，畫面照樣每一格都在動', async ({ page }) => {
  await open(page, 'guitar', { query: '&listen=1' });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.getByTestId('cp-play').click();
  await expect(player(page)).toHaveAttribute('data-beat', '1');
  await cdp.send('Performance.enable');
  const cost = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics');
    const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
    return { script: m.ScriptDuration, style: m.RecalcStyleDuration, layout: m.LayoutDuration, task: m.TaskDuration };
  };
  const before = await cost();
  const r = await page.evaluate(
    () =>
      new Promise<{ frames: number; p95: number; moved: number; renders: number }>((resolve) => {
        const root = document.querySelector('[data-testid="chord-play"]')!;
        const wash = document.querySelector<HTMLElement>('[data-testid="cp-wash"]')!;
        let renders = 0;
        const mo = new MutationObserver((list) => (renders += list.length));
        mo.observe(root, { attributes: true, attributeFilter: ['data-beat'] });
        const gaps: number[] = [];
        let moved = 0;
        let last = performance.now();
        let where = wash.style.transform;
        const t0 = last;
        const step = (t: number) => {
          const now = performance.now();
          gaps.push(now - last);
          last = now;
          if (wash.style.transform !== where) moved++;
          where = wash.style.transform;
          if (t - t0 < 3000) requestAnimationFrame(step);
          else {
            mo.disconnect();
            gaps.sort((a, b) => a - b);
            resolve({ frames: gaps.length, p95: gaps[Math.floor(gaps.length * 0.95)], moved, renders });
          }
        };
        requestAnimationFrame(step);
      }),
  );
  const after = await cost();
  // 每一畫面主執行緒花的毫秒（已經放慢四倍）；不看畫面間隔，測試機忙的時候間隔不準
  const ms = (k: keyof typeof after) => Math.round(((after[k] - before[k]) * 1e5) / r.frames) / 100;
  const perFrame = { script: ms('script'), style: ms('style'), layout: ms('layout'), task: ms('task') };
  test.info().annotations.push({ type: 'perf', description: JSON.stringify({ ...r, perFrame }) });
  console.log('chord stage perf', JSON.stringify({ ...r, perFrame }));
  // 3 秒 80 BPM 是 4 拍
  expect(r.renders).toBeLessThanOrEqual(6);
  expect(r.moved).toBeGreaterThan(r.frames * 0.8);
  expect(perFrame.script + perFrame.style + perFrame.layout).toBeLessThan(25);
});
