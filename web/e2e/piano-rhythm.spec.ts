/**
 * 鋼琴跟彈的「節奏」模式：播放不停，每一組判早、準、晚、漏彈。一律無視窗。
 *
 * 用開發用的假琴（?midimock）送音，事件的 timeStamp 指定成「那一組的時間 + 差多少」：
 * 開發模式下 window.__rhythmClock.songToPerf(歌曲秒) 給出練習時鐘上那一刻的 performance.now()（含延遲），
 * 所以送的時間跟 CI 機器快慢無關，只跟 timeStamp 有關。延遲先存成 0 ms（已校準），差多少就是我們指定的那個數。
 */
import { connectMockPiano, expect, test, midiFixture, mockPianoApi, startAsPiano, TWO_HANDS, learnButton, testButton } from './piano-helpers';
import type { Page } from '@playwright/test';

/**
 * 「晚了 +150 ms」→ ['晚了', 150]。AudioContext 的 currentTime 一格一格跳（幾毫秒），換算會差幾毫秒，
 * 所以數字用 near() 比，不要求完全一樣。
 */
function parseShown(text: string): [string, number] {
  const m = /^(\S+) ([+−±])(\d+) ms/.exec(text);
  if (!m) return [text, NaN];
  return [m[1], (m[2] === '−' ? -1 : 1) * Number(m[3])];
}
function expectShown(text: string, verdict: string, ms: number) {
  const [v, d] = parseShown(text);
  expect(v, text).toBe(verdict);
  expect(Math.abs(d - ms), text).toBeLessThanOrEqual(15);
}

const bar = (page: Page) => page.getByRole('group', { name: '跟彈練習' });

/** 開始畫面「考（節奏）的設定」：判定、伴奏、延遲校準（收合著，打開才看得到） */
async function openRhythmSettings(page: Page) {
  const box = page.locator('.start-rhythm-settings');
  if (!(await box.evaluate((d) => (d as HTMLDetailsElement).open))) await box.locator('summary').click();
}
const result = (page: Page) => page.locator('.practice-result');

async function openWithMidiMock(page: Page) {
  await page.addInitScript(() => {
    try {
      if (sessionStorage.getItem('e2e.latency')) return;
      sessionStorage.setItem('e2e.latency', '1');
      localStorage.setItem('yt2midi.pianoLatency', JSON.stringify({ ms: 0, spreadMs: 0, used: 8, at: 1 }));
    } catch {}
  });
  await page.goto('/midi?midimock');
  await expect(page.locator('.song-stage .midi-info .count')).toContainText('歡樂頌');
  await page.locator('.song-picker .dropzone input[type=file]').setInputFiles({ name: TWO_HANDS.name, mimeType: 'audio/midi', buffer: midiFixture() });
  await expect(page.locator('.song-stage .midi-info .count')).toHaveText(TWO_HANDS.title);

  // 「接琴與錄音」連接假琴
  await connectMockPiano(page);

  await page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('右手').check();
}

/** [音高, 那一組的歌曲秒, 差多少 ms]。在瀏覽器裡等到那一刻才送（timeStamp 用指定的時間），回傳每一下之後「最近一組」顯示的字 */
async function playAt(page: Page, plan: [number, number, number][]): Promise<string[]> {
  return page.evaluate(async (plan) => {
    const w = window as unknown as {
      __rhythmClock: { songToPerf(sec: number): number | null };
      midiMock: { send(d: number[], ts?: number): void };
    };
    const shown: string[] = [];
    for (const [pitch, sec, offMs] of plan) {
      const at = w.__rhythmClock.songToPerf(sec);
      if (at === null) throw new Error('節奏模式的時鐘還沒開始');
      const target = at + offMs;
      while (performance.now() < target) await new Promise((r) => setTimeout(r, 4));
      w.midiMock.send([0x90, pitch, 100], target);
      w.midiMock.send([0x80, pitch, 0], target + 60);
      await new Promise((r) => setTimeout(r, 80));
      shown.push(document.querySelector('.rhythm-last')?.textContent ?? '');
    }
    return shown;
  }, plan);
}

test('節奏模式：準、晚了、早了、錯音、漏彈都標得出來；成績只留在本機，不送到伺服器', async ({ page }) => {
  const calls = await mockPianoApi(page);
  await startAsPiano(page, { input: 'midi' });
  await openWithMidiMock(page);

  // 開始畫面：沒選過時預設「學（等待）」；考（節奏）的設定在下面收合著
  await expect(learnButton(page)).toHaveClass(/last/);
  await openRhythmSettings(page);
  const latency = page.getByRole('group', { name: '節奏延遲校準' }).first();
  await expect(latency).toContainText('0 ms');
  await expect(latency.getByRole('button', { name: '重新校準' })).toBeVisible();

  await testButton(page).click();
  await expect(bar(page)).toContainText('跟彈練習（節奏）');
  await expect(bar(page)).toContainText('1 / 4 組');
  // 節奏模式不停下來等
  await expect(bar(page).locator('.practice-hint')).toHaveCount(0);

  // 右手 C4 D4 E4 G4 在 0、0.5、1、1.5 秒。C4 準、D4 晚 150 ms、E4 早 120 ms、1.2 秒按一個沒有的音、G4 不彈
  const shown = await playAt(page, [
    [60, 0, 0],
    [62, 0.5, 150],
    [64, 1, -120],
    [61, 1.2, 0],
  ]);
  expectShown(shown[0], '準', 0);
  expectShown(shown[1], '晚了', 150);
  expectShown(shown[2], '早了', -120);
  await expect(bar(page).locator('.rhythm-tally')).toContainText('錯音 1');

  // G4 過了配對範圍就判漏彈，四組都判完就出成績
  await expect(bar(page).locator('.rhythm-last')).toHaveText('漏彈', { timeout: 10_000 });
  await expect(result(page)).toBeVisible();
  await expect(result(page)).toContainText('練習完成（節奏）');
  const stat = (name: string) => result(page).locator('dl > div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${name}$`) }) }).locator('dd');
  await expect(stat('準時率')).toHaveText('25%');
  await expect(stat('準')).toHaveText('1 組');
  await expect(stat('早了')).toHaveText('1 組');
  await expect(stat('晚了')).toHaveText('1 組');
  await expect(stat('漏彈')).toHaveText('1 組');
  await expect(stat('錯音')).toHaveText('1');
  // (0 + 150 − 120) / 3 ≈ 10（差幾毫秒）
  await expect(stat('平均偏差')).toContainText('ms');
  await expect(result(page)).toContainText('只記在這台裝置的瀏覽器');

  // 不送到伺服器（等待模式的正確率不受影響）；記在本機
  expect(calls.sessions).toHaveLength(0);
  const local = await page.evaluate(() => JSON.parse(localStorage.getItem('yt2midi.pianoRhythmScores') ?? '[]'));
  expect(local).toHaveLength(1);
  expect(local[0]).toMatchObject({ hand: 'right', rate: 1, judged: 4, onTime: 1, early: 1, late: 1, missed: 1, wrong: 1 });
  expect(Math.abs(local[0].meanOffsetMs - 10)).toBeLessThanOrEqual(15);

  // 換回等待模式：照舊停下來等
  await bar(page).getByRole('button', { name: '結束練習' }).click();
  await expect(testButton(page)).toHaveClass(/last/);
  await learnButton(page).click();
  await bar(page).getByRole('button', { name: '重新開始' }).click();
  await expect(bar(page)).not.toContainText('（節奏）');
  await expect(bar(page).locator('.practice-hint')).toContainText('等你彈：C4', { timeout: 10_000 });
});

test('節奏模式放慢到 ×0.5：差多少以真實時間（你手上的毫秒）算，判定窗口不跟著放寬', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page, { input: 'midi' });
  await openWithMidiMock(page);
  await openRhythmSettings(page);
  const rate = page.getByRole('group', { name: '播放速度' });
  while ((await rate.locator('.step-value').textContent()) !== '×0.5') await rate.getByRole('button', { name: '放慢' }).click();

  await testButton(page).click();
  await expect(bar(page)).toContainText('跟彈練習（節奏）');
  // songToPerf 已經把速度算進去：0.5 秒（歌曲）的 D4 在真實時間 1 秒後。晚 120 ms（真實）→ 晚了
  const shown = await playAt(page, [
    [60, 0, 40],
    [62, 0.5, 120],
  ]);
  expectShown(shown[0], '準', 40);
  expectShown(shown[1], '晚了', 120);
});

test('延遲校準：跟著嘀嗒在琴上按，存在 yt2midi.pianoLatency，不動和弦的 yt2midi.chordLatency', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page, { input: 'midi' });
  const chord = JSON.stringify({ ms: 321, spreadMs: 4, used: 8, at: 2 });
  await page.addInitScript((v) => {
    try {
      if (!localStorage.getItem('yt2midi.chordLatency')) localStorage.setItem('yt2midi.chordLatency', v);
    } catch {}
  }, chord);
  await openWithMidiMock(page);
  await openRhythmSettings(page);
  const box = page.getByRole('group', { name: '節奏延遲校準' }).first();
  await box.getByRole('button', { name: '重新校準' }).click();
  await expect(box.getByRole('button', { name: '取消校準' })).toBeVisible();
  await expect(box).toContainText('跟著嘀嗒在琴上按任一個鍵');

  // 每一下嘀嗒之後 60 ms 按（timeStamp 指定在那一刻）
  await page.evaluate(async () => {
    const w = window as unknown as {
      __pianoCalibration: { clicksPerf(): number[] };
      midiMock: { send(d: number[], ts?: number): void };
    };
    for (const click of w.__pianoCalibration.clicksPerf()) {
      const target = click + 60;
      while (performance.now() < target) await new Promise((r) => setTimeout(r, 4));
      w.midiMock.send([0x90, 60, 100], target);
      w.midiMock.send([0x80, 60, 0], target + 50);
    }
  });
  await expect(box).toContainText('校準完成', { timeout: 10_000 });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('yt2midi.pianoLatency') ?? 'null'));
  expect(Math.abs(saved.ms - 60)).toBeLessThanOrEqual(15);
  expect(saved.used).toBeGreaterThanOrEqual(5);
  await expect(box.getByRole('button', { name: '重新校準' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.chordLatency'))).toBe(chord);
});

/**
 * 記下每個發聲節點（OscillatorNode / AudioBufferSourceNode）排在什麼時候響、什麼時候停。
 * 節拍器的嘀嗒是方波；伴奏是鋼琴取樣（buffer），取樣沒載好時是三角波。停的時間不晚於開始的就是收回了（不會出聲）。
 */
async function spyAudio(page: Page) {
  await page.addInitScript(() => {
    type Rec = { kind: string; when: number; stop: number };
    const log: Rec[] = [];
    (window as unknown as { __audioLog: Rec[] }).__audioLog = log;
    for (const C of [OscillatorNode, AudioBufferSourceNode] as const) {
      const proto = C.prototype as unknown as {
        start(when?: number, ...rest: unknown[]): void;
        stop(when?: number): void;
      };
      const start = proto.start;
      const stop = proto.stop;
      proto.start = function (this: AudioScheduledSourceNode & { __rec?: Rec }, when = 0, ...rest: unknown[]) {
        const now = this.context.currentTime;
        (window as unknown as { __audioCtx: BaseAudioContext }).__audioCtx = this.context;
        const rec = { kind: this instanceof OscillatorNode ? this.type : 'buffer', when: Math.max(when, now), stop: Infinity };
        this.__rec = rec;
        log.push(rec);
        return start.call(this, when, ...rest);
      };
      proto.stop = function (this: AudioScheduledSourceNode & { __rec?: Rec }, when?: number) {
        if (this.__rec) this.__rec.stop = Math.max(when ?? 0, this.context.currentTime);
        return stop.call(this, when);
      };
    }
  });
}

type AudioRec = { kind: string; when: number; stop: number };
const audioLog = (page: Page) => page.evaluate(() => (window as unknown as { __audioLog: AudioRec[] }).__audioLog.slice());
const audible = (r: AudioRec) => r.stop > r.when + 1e-6;
const backingCount = async (page: Page) => (await audioLog(page)).filter((r) => r.kind !== 'square' && audible(r)).length;

test('判定「嚴格」：標準下算準的 +65 ms 變成晚了、−65 ms 變成早了；等級記在本機，成績也記下等級', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page, { input: 'midi' });
  await openWithMidiMock(page);
  await openRhythmSettings(page);
  const level = page.getByRole('radiogroup', { name: '節奏判定' });
  await expect(level.getByLabel('標準')).toBeChecked();
  await level.getByLabel('嚴格').check();
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.pianoRhythmLevel'))).toBe('strict');

  await testButton(page).click();
  await expect(bar(page)).toContainText('跟彈練習（節奏）');
  const shown = await playAt(page, [
    [60, 0, 65],
    [62, 0.5, -65],
    [64, 1, 30],
  ]);
  expectShown(shown[0], '晚了', 65);
  expectShown(shown[1], '早了', -65);
  expectShown(shown[2], '準', 30);

  await expect(result(page)).toBeVisible({ timeout: 10_000 });
  const stat = (name: string) => result(page).locator('dl > div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${name}$`) }) }).locator('dd');
  await expect(stat('判定')).toHaveText('嚴格');
  const local = await page.evaluate(() => JSON.parse(localStorage.getItem('yt2midi.pianoRhythmScores') ?? '[]'));
  expect(local.at(-1)).toMatchObject({ level: 'strict', onTime: 1, early: 1, late: 1 });

  // 換回標準：同樣 +65 ms 算準
  await bar(page).getByRole('button', { name: '結束練習' }).click();
  await openRhythmSettings(page);
  await level.getByLabel('標準').check();
  await testButton(page).click();
  await bar(page).getByRole('button', { name: '重新開始' }).click();
  const again = await playAt(page, [[60, 0, 65]]);
  expectShown(again[0], '準', 65);
});

test('伴奏：只練右手時預設播左手（有排程發聲），選「不播」就沒有；兩手都練預設不播', { tag: '@slow' }, async ({ page }) => {
  await spyAudio(page);
  await mockPianoApi(page);
  await startAsPiano(page, { input: 'midi' });
  await openWithMidiMock(page);
  await openRhythmSettings(page);
  const backing = page.getByRole('radiogroup', { name: '節奏伴奏' });
  await expect(backing.getByLabel('另一隻手')).toBeChecked();

  // 不播：不按任何鍵（按鍵本身會用內建音色發聲），練習時鐘走過左手的兩個音也沒有發聲
  await backing.getByLabel('不播').check();
  await testButton(page).click();
  await expect(bar(page)).toContainText('跟彈練習（節奏）');
  await page.waitForFunction(() => {
    const w = window as unknown as { __rhythmClock: { songToPerf(sec: number): number | null } };
    const t = w.__rhythmClock.songToPerf(1.3);
    return t !== null && performance.now() > t;
  });
  expect(await backingCount(page)).toBe(0);
  await bar(page).getByRole('button', { name: '結束練習' }).click();

  // 另一隻手：從頭練，左手 C3（0 秒）、G2（1 秒）跟著練習的時鐘排出來
  await openRhythmSettings(page);
  await backing.getByLabel('另一隻手').check();
  await testButton(page).click();
  await bar(page).getByRole('button', { name: '重新開始' }).click();
  await expect.poll(() => backingCount(page), { timeout: 8_000 }).toBe(2);
  await bar(page).getByRole('button', { name: '結束練習' }).click();

  // 兩手都練：沒有「另一隻手」，預設不播；選整首就兩手都播
  await page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('雙手').check();
  await openRhythmSettings(page);
  await expect(backing.getByLabel('另一隻手')).toHaveCount(0);
  await expect(backing.getByLabel('不播')).toBeChecked();
  await backing.getByLabel('整首').check();
  const before = await backingCount(page);
  await testButton(page).click();
  await bar(page).getByRole('button', { name: '重新開始' }).click();
  await expect.poll(async () => (await backingCount(page)) - before, { timeout: 8_000 }).toBeGreaterThanOrEqual(5);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('yt2midi.pianoRhythmBacking') ?? 'null'));
  expect(saved).toEqual({ one: 'other', both: 'all' });
});

test('伴奏只從內建音色出聲、不送到外接琴（琴的 MIDI thru 會把伴奏送回來當成你按的鍵）', async ({ page }) => {
  await spyAudio(page);
  await mockPianoApi(page);
  await startAsPiano(page, { input: 'midi' });
  await openWithMidiMock(page);
  // 也接上輸出：播放音色預設「接上的琴」，內建音色平常是關的
  await page.getByRole('button', { name: /接琴與錄音/ }).click();
  await page.getByRole('region', { name: '連接鋼琴' }).getByLabel('播放到琴（輸出）').selectOption({ label: '模擬音源（開發用）' });
  await page.getByRole('button', { name: /接琴與錄音/ }).click();
  const noteOns = () =>
    page.evaluate(
      () => (window as unknown as { midiMock: { sent: { data: number[] }[] } }).midiMock.sent.filter((m) => (m.data[0] & 0xf0) === 0x90 && m.data[2] > 0).length,
    );

  // 先確認輸出接通：一般播放會送到琴
  const play = page.locator('.song-stage button.play');
  await play.click();
  await expect.poll(noteOns, { timeout: 5_000 }).toBeGreaterThan(0);
  await play.click();
  await expect(play).toHaveAttribute('aria-label', '播放');

  await openRhythmSettings(page);
  await expect(page.getByRole('radiogroup', { name: '節奏伴奏' }).getByLabel('另一隻手')).toBeChecked();
  const sentBefore = await noteOns();
  await testButton(page).click();
  await bar(page).getByRole('button', { name: '重新開始' }).click();
  // 左手兩個音用內建音色排出來（只送到琴的設定下也一樣），一個都沒送到琴
  await expect.poll(() => backingCount(page), { timeout: 8_000 }).toBe(2);
  expect(await noteOns()).toBe(sentBefore);
  await bar(page).getByRole('button', { name: '結束練習' }).click();
});

test('節拍器：拖動、改速度重新對時後，已經排好的嘀嗒收回來，不會兩串嘀嗒疊在一起', { tag: '@slow' }, async ({ page }) => {
  await spyAudio(page);
  await mockPianoApi(page);
  await startAsPiano(page, { input: 'midi' });
  await openWithMidiMock(page);
  await openRhythmSettings(page);
  await page.getByRole('radiogroup', { name: '節奏伴奏' }).getByLabel('不播').check();
  const metro = page.getByLabel('節拍器').first();
  if (!(await metro.isChecked())) await metro.check();

  await testButton(page).click();
  await expect(bar(page)).toContainText('跟彈練習（節奏）');
  await page.waitForTimeout(1200);
  const ctxNow = () => page.evaluate(() => (window as unknown as { __audioCtx: BaseAudioContext }).__audioCtx.currentTime);
  // 每次重新對時之後的一段：對時前已經響過的那一下跟新的第一下可以很近（拍子對到新的位置），
  // 但對時之後不該同時有舊的一串（對時當下還沒響的）跟新的一串
  const marks: number[] = [];
  for (const sec of ['6.3', '9.1', '4.7']) {
    await page.getByLabel('播放位置').fill(sec);
    marks.push((await ctxNow()) + 0.05);
    await page.waitForTimeout(1300);
  }
  await page.getByRole('group', { name: '播放速度' }).getByRole('button', { name: '放慢' }).click();
  marks.push((await ctxNow()) + 0.05);
  await page.waitForTimeout(1500);
  marks.push(Infinity);

  const clicks = (await audioLog(page)).filter((r) => r.kind === 'square' && audible(r)).map((r) => r.when).sort((a, b) => a - b);
  let checked = 0;
  for (let k = 0; k + 1 < marks.length; k++) {
    const seg = clicks.filter((t) => t > marks[k] && t < marks[k + 1]);
    expect(seg.length, `第 ${k + 1} 段沒有嘀嗒：${clicks.join(', ')}`).toBeGreaterThan(0);
    // 120 BPM 一拍 0.5 秒（放慢後更長）；兩串疊在一起時會有相差不到 0.3 秒的兩下
    for (let i = 1; i < seg.length; i++, checked++) expect(seg[i] - seg[i - 1], `第 ${k + 1} 段：${seg.join(', ')}`).toBeGreaterThan(0.3);
  }
  expect(checked).toBeGreaterThan(3);
  // 收回的嘀嗒真的有（不然這個測試沒測到東西）
  expect((await audioLog(page)).some((r) => r.kind === 'square' && !audible(r))).toBe(true);
});

test('節奏模式的五線譜：快到的那一組標光圈和音名，判完的符頭短暫染成判定的顏色，錯音的幽靈符頭畫在按下的位置', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page, { input: 'midi' });
  await openWithMidiMock(page);
  await page.getByRole('group', { name: '顯示方式（可以多選）' }).getByLabel('五線譜').check();
  await expect(page.locator('.staff-svg svg').first()).toBeVisible();
  await openRhythmSettings(page);
  await testButton(page).click();
  await expect(bar(page)).toContainText('跟彈練習（節奏）');

  const fb = page.locator('.staff .staff-feedback[data-mode="rhythm"]');
  // 第一組（C4）快到了：光圈和音名
  await expect(fb.locator('.staff-pending[data-pitch="60"]')).toBeVisible({ timeout: 10_000 });
  await expect(fb.locator('.staff-name')).toHaveText(['C4']);

  // 每按一下，等一下就記下譜上的狀態（判定的顏色只留一下，要在瀏覽器裡當下量）
  const snaps = await page.evaluate(async (plan) => {
    const w = window as unknown as {
      __rhythmClock: { songToPerf(sec: number): number | null };
      midiMock: { send(d: number[], ts?: number): void };
    };
    const snap = () => {
      const count = (cls: string) => document.querySelectorAll(`.staff-svg .vf-notehead.${cls}`).length;
      const ghost = document.querySelector('.staff-feedback .staff-ghost ellipse');
      const cursor = document.querySelector('.staff .staff-cursor')!.getBoundingClientRect();
      const g = ghost?.getBoundingClientRect();
      return {
        onTime: count('hd-v-onTime'),
        late: count('hd-v-late'),
        early: count('hd-v-early'),
        ghost: ghost ? Number(ghost.closest('.staff-ghost')!.getAttribute('data-pitch')) : null,
        ghostX: g ? g.left + g.width / 2 : null,
        cursorX: cursor.left,
        names: [...document.querySelectorAll('.staff-feedback .staff-name')].map((t) => t.textContent),
      };
    };
    const out: ReturnType<typeof snap>[] = [];
    for (const [pitch, sec, offMs] of plan) {
      const target = w.__rhythmClock.songToPerf(sec)! + offMs;
      while (performance.now() < target) await new Promise((r) => setTimeout(r, 4));
      w.midiMock.send([0x90, pitch, 100], target);
      w.midiMock.send([0x80, pitch, 0], target + 40);
      await new Promise((r) => setTimeout(r, 90));
      out.push(snap());
    }
    // 錯音放開之後過一下：幽靈符頭還在，跟著譜往左流
    await new Promise((r) => setTimeout(r, 200));
    out.push(snap());
    return out;
  }, [
    [60, 0, 0],
    [62, 0.5, 150],
    [64, 1, -120],
    [61, 1.2, 0],
  ] as [number, number, number][]);
  expect(snaps[0].onTime, JSON.stringify(snaps[0])).toBe(1);
  // 下一組（D4）接著標出來
  expect(snaps[0].names).toEqual(['D4']);
  expect(snaps[1].late, JSON.stringify(snaps[1])).toBe(1);
  expect(snaps[2].early, JSON.stringify(snaps[2])).toBe(1);
  // 錯音：紅色幽靈符頭在按下那一刻的播放線附近，之後往左流
  expect(snaps[3].ghost).toBe(61);
  expect(Math.abs(snaps[3].ghostX! - snaps[3].cursorX)).toBeLessThan(40);
  expect(snaps[4].ghost).toBe(61);
  expect(snaps[4].ghostX!).toBeLessThan(snaps[3].ghostX! - 10);

  // G4 沒彈：判漏彈，符頭染紅；幽靈符頭過一陣子消失
  await expect(page.locator('.staff-svg .vf-notehead.hd-v-missed')).toHaveCount(1, { timeout: 5_000 });
  await expect(fb.locator('.staff-ghost')).toHaveCount(0, { timeout: 5_000 });
  // 顏色褪掉之後，彈到的三個符頭留下「彈過」的淡綠
  await expect(page.locator('.staff-svg .vf-notehead.hd-played')).toHaveCount(3, { timeout: 5_000 });
  await expect(page.locator('.staff-svg .vf-notehead.hd-v-onTime')).toHaveCount(0);
});

test('螢幕鍵盤（試玩）考節奏：照樣判早晚、出成績，但不記節奏成績與段落熟練度', async ({ page }) => {
  const calls = await mockPianoApi(page);
  await startAsPiano(page, { input: 'screen' });
  await page.goto('/midi');
  await page.locator('.song-picker .dropzone input[type=file]').setInputFiles({ name: TWO_HANDS.name, mimeType: 'audio/midi', buffer: midiFixture() });
  await expect(page.locator('.song-stage .midi-info .count')).toHaveText(TWO_HANDS.title);
  await page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('右手').check();
  await testButton(page).click();
  await expect(bar(page)).toContainText('跟彈練習（節奏）');
  await expect(bar(page).locator('.trial-badge')).toBeVisible();
  // 電腦鍵盤 A = C4：隨便按一下，其餘漏彈
  await page.keyboard.press('a');
  await expect(result(page)).toContainText('練習完成（節奏）', { timeout: 10_000 });
  await expect(result(page).locator('.practice-trial-note')).toBeVisible();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.pianoRhythmScores'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.sectionMastery'))).toBeNull();
  expect(calls.sessions).toHaveLength(0);
});
