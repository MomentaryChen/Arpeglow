/**
 * 和弦跟彈的開始前準備卡與「聽我彈」：開麥克風、撥空弦測試（音量、音準）、校準延遲、準 / 早了 / 晚了、練習紀錄。一律無視窗。
 *
 * 假的麥克風：getUserMedia 回傳跟彈頁自己那個 AudioContext 上的 MediaStreamDestination。
 * - 「彈的人」：每響一下高頻嘀嗒（「聽我彈」用的 3 / 3.6 kHz），就在嘀嗒時間 + offset 秒把一個合成的刷弦
 *   （src/chords/listenSignals.ts，跟和弦聲同一套撥弦合成）送進麥克風。offset 就是我們知道的「延遲 + 手的時間差」。
 * - 「喇叭漏進麥克風」：接到喇叭（ctx.destination）的聲音也同時送進麥克風，所以嘀嗒本身也會被麥克風聽到。
 * 設定 CHORD_LISTEN_SHOTS=<資料夾> 會順便存截圖。
 */
import { expect, test, type Page } from '@playwright/test';
import { fakeMic, mic, pluck, setMic } from './chord-mic';
import { leaveStage, openSettings, player } from './chord-page';

const SHOTS = process.env.CHORD_LISTEN_SHOTS;

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.addInitScript(() => {
    try {
      if (!localStorage.getItem('yt2midi.instrument')) localStorage.setItem('yt2midi.instrument', 'guitar');
    } catch {}
  });
});

/** 第一次：準備卡整張打開，先說明再按按鈕開麥克風 */
async function turnOnMic(page: Page) {
  const card = page.getByTestId('prepare-card');
  await expect(card).toContainText('不錄音、不上傳');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/prepare-card.png`, fullPage: true });
  await page.getByTestId('prepare-mic').click();
  await expect(player(page)).toHaveAttribute('data-mic', 'on');
  await expect(page.getByTestId('prepare-test')).toBeVisible();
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
  await expect(page.getByTestId('prepare-card')).toHaveCount(0);
  await expect(page.getByTestId('prepare-status')).toHaveCount(0);
  await page.getByTestId('cp-play').click();
  await expect(player(page)).toHaveAttribute('data-event', '1', { timeout: 6000 });
  await page.getByTestId('cp-play').click();
  await leaveStage(page);
  // 換到練習再換回試聽：只要沒按，都不會要麥克風
  await page.getByRole('radio', { name: /練習/ }).click();
  await expect(page.getByTestId('prepare-mic')).toBeVisible();
  await page.getByTestId('cp-listen').click();
  await page.getByTestId('cp-play').click();
  expect((await mic(page)).gumCalls).toBe(0);
});

test('校準延遲 → 準 / 晚了 / 早了 → 存成練習紀錄，練習頁看得到', async ({ page }) => {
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
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/listen-on-time.png` });

  // 晚 160 ms
  await setMic(page, { offset: OFFSET + 0.16 });
  await expect(page.getByTestId('cp-timing')).toHaveAttribute('data-verdict', 'late', { timeout: 8000 });
  await expect(page.getByTestId('cp-timing')).toContainText(/晚\s*\+1[3-9]\d ms/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/listen-late.png` });

  // 早 140 ms
  await setMic(page, { offset: OFFSET - 0.14 });
  await expect(page.getByTestId('cp-timing')).toHaveAttribute('data-verdict', 'early', { timeout: 8000 });
  await expect(page.getByTestId('cp-timing')).toContainText(/早\s*−1\d\d ms/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/listen-early.png` });

  // 停下來、離開這一頁：練習紀錄存起來，麥克風關掉（少於 10 秒的練習不存，所以至少練 12 秒）
  await page.waitForTimeout(Math.max(0, 12_000 - (Date.now() - playedAt)));
  await page.getByTestId('cp-play').click();
  await leaveStage(page);
  await page.getByRole('link', { name: '← 和弦譜' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '練習', exact: true })).toBeVisible();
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

  // 跟彈頁的「最近練習」：逐筆刪除（校準時刷的聲音不算準備卡的測試，所以準備卡還是整張打開）
  await page.goto('/chords/play?demo=twinkle');
  await expect(page.getByTestId('prepare-card')).toBeVisible();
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
  await openSettings(page);
  await page.getByTestId('cp-listen').click();
  await expect(player(page)).toHaveAttribute('data-mode', 'listen');
  await expect(player(page)).toHaveAttribute('data-mic', 'off');
  expect((await mic(page)).states).toEqual(['ended']);
  await leaveStage(page);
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
  await page.getByTestId('prepare-mic').click();
  await expect(page.getByTestId('prepare-mic-error')).toContainText('沒有麥克風權限');
  await expect(page.getByTestId('prepare-mic-error')).toContainText('只看不判定');
  await expect(player(page)).toHaveAttribute('data-mic', 'off');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/prepare-denied.png`, fullPage: true });
  // 只看不判定：收起準備卡，照樣跟彈
  await page.getByTestId('prepare-watch').click();
  await expect(player(page)).toHaveAttribute('data-playing', 'true');
  await expect(page.getByTestId('prepare-card')).toHaveCount(0);
  await expect(page.getByTestId('cp-mic')).toContainText('只看不判定');
  // 沒通過過：狀態燈的「開始聽」先打開準備卡，不直接開麥克風
  await page.getByTestId('cp-play').click();
  await leaveStage(page);
  await expect(page.getByTestId('prepare-status-text')).toHaveText('只看不判定');
  await page.getByTestId('prepare-listen').click();
  await expect(page.getByTestId('prepare-card')).toBeVisible();
});

const E2 = 82.4069;
const A4 = 440;
const detune = (hz: number, cents: number) => hz * Math.pow(2, cents / 1200);

test('準備卡（吉他）：電吉他提示、撥 6 弦測音準、不準時開調音器；下次只顯示一行', async ({ page }) => {
  test.setTimeout(60_000);
  await fakeMic(page, 0.15);
  await page.goto('/chords/play?demo=twinkle');
  const card = page.getByTestId('prepare-card');
  await expect(card).toBeVisible();
  // 準備卡在播放鍵前面，狀態燈在練習台上方
  const cardBox = await card.boundingBox();
  const playBox = await page.getByTestId('cp-play').boundingBox();
  expect(cardBox!.y).toBeLessThan(playBox!.y);
  await expect(page.getByTestId('prepare-status-text')).toHaveText('🎤 麥克風關著');
  // 打開頁面不會要麥克風
  await page.waitForTimeout(300);
  expect((await mic(page)).gumCalls).toBe(0);

  await page.getByTestId('prepare-kind-electric').click();
  await expect(page.getByTestId('prepare-electric-hint')).toContainText('音箱');
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.guitarKind'))).toBe('electric');

  await turnOnMic(page);
  expect((await mic(page)).gumCalls).toBe(1);
  await expect(page.getByTestId('prepare-test')).toContainText('6 弦');

  // 低 40 音分：聽得到，但不準 → 開調音器
  await pluck(page, detune(E2, -40));
  await expect(page.getByTestId('prepare-tune')).toHaveAttribute('data-tune', 'out', { timeout: 5000 });
  await expect(page.getByTestId('prepare-tune')).toContainText('偏低');
  await expect(page.getByTestId('prepare-tuner')).toBeVisible();
  await expect(page.getByTestId('prepare-status-text')).toHaveText('🎤 聽得到 · 音不準');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/prepare-out-of-tune.png`, fullPage: true });

  // 調好了再撥：準
  await page.waitForTimeout(1200);
  await pluck(page, E2);
  await expect(page.getByTestId('prepare-tune')).toHaveAttribute('data-tune', 'in', { timeout: 5000 });
  await expect(page.getByTestId('prepare-status-text')).toHaveText('🎤 聽得到 · 已調音');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('yt2midi.stringPrepare') ?? 'null'));
  expect(saved.guitar.tune).toBe('in');

  // 開始練習：收起來
  await page.getByTestId('prepare-start').click();
  await expect(card).toHaveCount(0);
  await expect(player(page)).toHaveAttribute('data-playing', 'true');
  await page.getByTestId('cp-play').click();

  // 下次打開：只顯示一行，麥克風關著，不會自己開
  await page.reload();
  await expect(page.getByTestId('prepare-status')).toBeVisible();
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId('prepare-tune-reminder')).toHaveCount(0);
  await page.waitForTimeout(300);
  expect((await mic(page)).gumCalls).toBe(0);
  await page.getByTestId('prepare-listen').click();
  await expect(player(page)).toHaveAttribute('data-mic', 'on');
  expect((await mic(page)).gumCalls).toBe(1);
  // 還沒校準：一行狀態上提醒，點了打開準備卡，這次的檢查結果還在
  await expect(page.getByTestId('cp-calib-reminder')).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/prepare-status-line.png` });
  await page.getByTestId('cp-calib-reminder').click();
  await expect(page.getByTestId('cp-calibrate')).toBeVisible();
  await page.getByTestId('prepare-close').click();

  // 上次測到不準：一行狀態上提醒去調音；調音器切到吉他
  await page.evaluate(() => localStorage.setItem('yt2midi.stringPrepare', JSON.stringify({ guitar: { passedAt: 1, tune: 'out' } })));
  await page.evaluate(() => localStorage.setItem('yt2midi.tuning', 'ukulele-standard'));
  await page.reload();
  await expect(page.getByTestId('prepare-tune-reminder')).toBeVisible();
  await page.getByTestId('prepare-tune-reminder').click();
  await page.getByTestId('prepare-mic').click();
  await pluck(page, detune(E2, 35));
  await expect(page.getByTestId('prepare-tune')).toHaveAttribute('data-tune', 'out', { timeout: 5000 });
  await page.getByTestId('prepare-tuner').click();
  await expect(page).toHaveURL(/\/tuner$/);
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.tuning'))).toBe('guitar-standard');
});

test('準備卡（烏克麗麗）：選 4 弦、撥 1 弦；每次打開都提醒調音', async ({ page }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => localStorage.setItem('yt2midi.instrument', 'ukulele'));
  await fakeMic(page, 0.15);
  await page.goto('/chords/play?demo=twinkle');
  const card = page.getByTestId('prepare-card');
  await expect(card).toHaveAttribute('data-instrument', 'ukulele');
  await expect(page.getByTestId('prepare-strings-high-g')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('prepare-strings-low-g').click();
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.ukuleleStrings'))).toBe('low-g');
  await page.getByTestId('prepare-strings-high-g').click();

  await turnOnMic(page);
  await expect(page.getByTestId('prepare-test')).toContainText('1 弦');
  await pluck(page, A4);
  await expect(page.getByTestId('prepare-tune')).toHaveAttribute('data-tune', 'in', { timeout: 5000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/prepare-ukulele.png`, fullPage: true });
  await page.getByTestId('prepare-close').click();
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId('prepare-tune-reminder')).toHaveCount(0);

  // 再打開一次：一行狀態，但烏克麗麗每次都提醒調音
  await page.reload();
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId('prepare-tune-reminder')).toContainText('記得先調音');
  await page.getByTestId('prepare-tune-reminder').click();
  await expect(card).toBeVisible();
  expect((await mic(page)).gumCalls).toBe(0);
});
