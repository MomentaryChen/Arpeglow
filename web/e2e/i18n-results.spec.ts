/**
 * 練習結果與練習紀錄的多國語言（docs/i18n.md）：每個狀態都跑一次假語言（沒有寫死的字）與英文（沒有留著中文、不會橫向捲動）。
 * 曲名用英文，畫面上剩下的中文就一定是沒翻到的。一律無視窗。
 */
import tonejs from '@tonejs/midi';
import { DEMO_SONG_KEY } from '@arpeglow/midi-core/demoSongKey';
import type { Page } from '@playwright/test';
import { type ApiCalls, connectMockPiano, expect, learnButton, mockPianoApi, openMidiFile, startAsPiano, test } from './piano-helpers';
import { openPseudo, unmarkedText } from './i18n-helpers';

test.describe.configure({ timeout: 60_000 });

type Lang = 'pseudo' | 'en';
type Check = (state: string, root?: string) => Promise<void>;

/** 使用者取的名字、曲名：不用翻譯。內建示範曲的曲名在 midi-core */
const SKIP = ['.pt-focus-song'];
const SONG = 'Etude in C';
/** 進步曲線的選單：沒有分手或練法的曲子只有曲名 */
const ALLOW = [/^Etude in C$/, /^Bossa Tune$/, /^Mia$/];

/**
 * 換成比較寬的字型（CI 的 Linux、有些手機的字比 Windows 寬），量整頁有沒有橫向捲動，以及 root 裡有沒有東西超出 root。
 * 對照圖本來就在自己的框裡捲動；趨勢圖的提示是浮在上面的
 */
async function tooWide(page: Page, root: string): Promise<string[]> {
  const style = await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
  const found = await page.evaluate(async (root) => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const doc = document.documentElement;
    const out = doc.scrollWidth > doc.clientWidth ? [`page +${doc.scrollWidth - doc.clientWidth}`] : [];
    for (const top of document.querySelectorAll(root)) {
      const { right } = top.getBoundingClientRect();
      for (const el of top.querySelectorAll('*')) {
        if (el.closest('.take-scroll, .trend-tip, .pc-tip, svg, option, .sr-only') || !el.checkVisibility()) continue;
        const over = el.getBoundingClientRect().right - right;
        if (over > 1) out.push(`${el.tagName.toLowerCase()}.${el.getAttribute('class') ?? ''} +${Math.round(over)}: ${el.textContent!.slice(0, 40)}`);
      }
    }
    return out;
  }, root);
  await style.evaluate((el) => (el as Element).remove());
  return found;
}

function checker(page: Page, lang: Lang): Check {
  return async (state, root = '.practice-log') => {
    const text = await unmarkedText(page, { root, skip: SKIP, allow: ALLOW });
    expect(lang === 'pseudo' ? text : text.filter((s) => /\p{Script=Han}|[，。、；：（）「」／]/u.test(s)), state).toEqual([]);
    if (lang === 'en') expect(await tooWide(page, root), `${state}：太寬`).toEqual([]);
  };
}

/** 同一個流程跑兩種語言；英文用手機寬度 */
function both(name: string, run: (page: Page, check: Check, go: (path: string) => Promise<void>, calls: ApiCalls) => Promise<void>) {
  for (const lang of ['pseudo', 'en'] as const) {
    test(`${name}（${lang}）`, async ({ page }) => {
      const calls = await mockPianoApi(page);
      if (lang === 'pseudo') await openPseudo(page);
      else await page.setViewportSize({ width: 360, height: 800 });
      const go = async (path: string) => {
        await page.goto(`${path}${path.includes('?') ? '&' : '?'}lang=${lang}`);
        await expect(page.locator('h1').first()).toBeVisible({ timeout: 15_000 });
      };
      await run(page, checker(page, lang), go, calls);
    });
  }
}

async function seed(page: Page, instrument: string, extra: Record<string, unknown> = {}) {
  await page.addInitScript(
    ({ instrument, extra }) => {
      localStorage.setItem('yt2midi.instrument', instrument);
      for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    },
    { instrument, extra },
  );
}

/** 幾天前的日期（跟頁面一樣用本地時區） */
function day(ago: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - ago);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const DAY = 864e5;
const T = Date.UTC(2026, 10, 1, 4);
const days = (inst: string) => ({
  [day(0)]: { [inst]: { sec: 700, runs: 2, goal: 10 } },
  [day(1)]: { [inst]: { sec: 660, runs: 1, goal: 10 } },
  [day(2)]: { [inst]: { sec: 30, runs: 0, goal: 10 } },
});
const rhythm = (id: string, at: number, onTime: number, over: object = {}) => ({
  id, songKey: 'r-song', hand: 'both', title: SONG, rate: 0.8, level: 'standard',
  judged: 10, onTime, early: 1, late: 9 - onTime, missed: 0, wrong: 2, meanOffsetMs: 3, at, ...over,
});
const wait = (id: string, at: number, over: object = {}) => ({
  id, songKey: 'w-song', instrument: 'guitar', method: 'melody', title: SONG, correct: 9, wrong: 1, steps: 10, cleanSteps: 8,
  startStep: 0, totalSteps: 10, elapsedMs: 65_000, accuracy: 0.9, at, ...over,
});
const chord = (startedAt: number, over: object = {}) => ({
  demoId: 'twinkle', title: 'Bossa Tune', instrument: 'guitar', startedAt, durationSec: 200, tempo: 90, mic: true, onTimePct: 85,
  changes: 20, onTime: 17, early: 2, late: 1, missed: 0, ...over,
});

/** 和弦跟彈的紀錄在 IndexedDB：用頁面自己的模組寫（開發伺服器上是同一個），再通知頁面重讀 */
async function addChordSessions(page: Page, sessions: object[]) {
  await page.evaluate(
    async ([module, sessions]) => {
      const m = await import(module as string);
      const store = await m.practiceStore();
      for (const s of sessions as object[]) await store.add(s);
      m.notifyPracticeChange();
    },
    ['/src/chords/practiceRecords.ts', sessions] as const,
  );
}

both('鋼琴的練習紀錄：目標、曲線、每一首的歷史', async (page, check, go, calls) => {
  const session = (id: string, i: number, over: object = {}) => ({
    id, playerId: 'me', songKey: 'p-song', songTitle: SONG, hand: 'both', startStep: 0, steps: 20, totalSteps: 20, cleanSteps: 15 + i,
    correct: 20, wrong: 5 - i, elapsedMs: 90_000 - i * 9000, misses: [61, 61, 66], createdAt: new Date(T + i * DAY).toISOString(), ...over,
  });
  calls.sessions.push(
    session('s1', 0), session('s2', 1), session('s3', 2),
    session('s4', 3, { startStep: 4, steps: 6 }),
    session('s5', 4, { songKey: 'p-other', songTitle: undefined, hand: 'right' }),
  );
  await seed(page, 'piano', {
    'yt2midi.consent': '1',
    'yt2midi.practicePlayer': 'me',
    'yt2midi.practiceDays': days('piano'),
    'yt2midi.pianoRhythmScores': [rhythm('a', T, 4), rhythm('b', T + DAY, 6, { level: 'strict' }), rhythm('c', T + DAY, 6, { songKey: 'x', title: undefined, hand: 'left' })],
  });
  await go('/practice');
  const toggles = page.locator('.practice-log-table:not(.string-log-table) .song-toggle');
  await expect(toggles).toHaveCount(2);
  await expect(page.locator('.pc-plot svg')).toBeVisible();
  await check('剛打開');

  const curve = page.locator('.progress-curve');
  for (const value of await curve.locator('option').evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value))) {
    await curve.locator('select').selectOption(value);
    await expect(curve.locator('.pc-plot svg')).toBeVisible();
    await curve.locator('svg').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(curve.locator('.pc-tip')).toBeVisible();
    await check(`曲線 ${value}`);
  }

  await toggles.filter({ hasText: SONG }).click();
  const history = page.locator('.song-history');
  await expect(history.locator('.trend')).toHaveCount(2);
  await history.locator('.trend rect').first().hover();
  await expect(history.locator('.trend-tip')).toBeVisible();
  await check('一首曲子的歷史');
  await page.getByTestId('string-log-row').first().locator('.song-toggle').click();
  await check('節奏模式展開');
  await toggles.filter({ hasNotText: SONG }).click();
  await expect(history.locator('.song-history-best')).toBeVisible();
  await check('只彈過一次');

  await page.locator('.practice-log-actions .btn').first().click();
  await expect(page.locator('.player-picker input')).toBeVisible();
  await check('改暱稱');
  await page.locator('.player-picker .btn').last().click();
  await page.locator('.practice-log-players .chip').last().click();
  await page.locator('.player-picker input').fill('Mia');
  await check('新增練習人');
  await page.locator('.player-picker .btn').first().click();
  await expect(page.locator('.practice-log-players .chip.active')).toHaveText('Mia');
  await expect(toggles).toHaveCount(0);
  await check('新的練習人還沒有紀錄');

  const asked = page.waitForEvent('dialog');
  const click = page.locator('.practice-log-actions .danger').click();
  const dialog = await asked;
  expect(dialog.message()).toMatch(/^⟦|^Delete “Mia”/);
  await dialog.dismiss();
  await click;
});

both('鋼琴：還沒同意、沒有任何紀錄、最近都很穩', async (page, check, go) => {
  await seed(page, 'piano', { 'yt2midi.practiceGoal': { piano: 0 } });
  await go('/practice');
  await expect(page.locator('.practice-log > .btn.primary')).toBeVisible();
  await expect(page.getByTestId('practice-focus').locator('a')).toHaveCount(1);
  await check('還沒同意，目標關閉');
  await page.locator('.pt-goal-pick select').selectOption('15');
  await page.locator('.pt-how summary').click();
  await check('還沒達標');
  await page.locator('.practice-log > .btn.primary').click();
  await expect(page.locator('.practice-log-players')).toBeVisible();
  await check('同意了，還沒有紀錄');
});

both('鋼琴：弱點的段落', async (page, check, go) => {
  const at = Date.now() - DAY;
  await seed(page, 'piano', {
    'yt2midi.sectionMastery': { [`${DEMO_SONG_KEY}|right|wait`]: { sig: 'x', at, s: [[0.5], [0.4]] }, [`${DEMO_SONG_KEY}|both|rhythm`]: { sig: 'x', at, s: [[0.3]] } },
  });
  await go('/practice');
  await expect(page.getByTestId('focus-item')).toHaveCount(3);
  await check('段落');
});

for (const inst of ['guitar', 'ukulele'] as const) {
  both(`${inst}的練習紀錄：TAB 兩種模式、和弦跟彈、弱點`, async (page, check, go) => {
    const at = Date.now();
    await seed(page, inst, {
      'yt2midi.practiceDays': days(inst),
      'yt2midi.pianoRhythmScores': Array.from({ length: 12 }, (_, i) => rhythm(`r${i}`, T + i * DAY, i % 9, { instrument: inst, method: (['chords', 'original', 'melody'] as const)[i % 12 ? 0 : 1] })),
      'yt2midi.stringWaitScores': [wait('w1', T, { instrument: inst }), wait('w2', T + DAY, { instrument: inst, steps: 5, startStep: 2 })],
      'yt2midi.weakSpots': { chords: { [`${inst}|demo:twinkle`]: { sig: 'x', at, changes: [{ from: 'C', to: 'F', index: 5, bad: 3, total: 4 }] } }, tabs: {} },
    });
    await go('/practice');
    await expect(page.getByTestId('focus-item')).toHaveCount(1);
    await check('沒有和弦跟彈的紀錄');
    await addChordSessions(page, [chord(at - 3 * 3600e3, { instrument: inst }), chord(at - 4 * DAY, { instrument: inst, onTimePct: 60 })]);
    await page.getByTestId('string-log-row').first().locator('.song-toggle').click();
    await expect(page.locator('.practice-log-detail')).toHaveCount(1);
    await page.getByTestId('string-wait-row').first().locator('.song-toggle').click();
    await expect(page.locator('.practice-log-detail')).toHaveCount(2);
    const curve = page.locator('.progress-curve');
    await expect(curve.locator('option')).toHaveCount(4);
    await check('全部展開');
    for (const value of await curve.locator('option').evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value))) {
      await curve.locator('select').selectOption(value);
      await curve.locator('.pc-plot svg').focus();
      await page.keyboard.press('ArrowLeft');
      await expect(curve.locator('.pc-tip')).toBeVisible();
      await check(`曲線 ${value}`);
    }
  });

  both(`${inst}：沒有任何紀錄；曲子不在了；都很穩`, async (page, check, go) => {
    await seed(page, inst);
    await go('/practice');
    await expect(page.getByTestId('string-wait-empty')).toBeVisible();
    await expect(page.getByTestId('practice-focus').locator('a').first()).toBeVisible();
    await check('沒有紀錄');
    const spots = (bad: number) => JSON.stringify({ chords: { [`${inst}|sheet:gone`]: { sig: 'x', at: Date.now(), changes: [{ from: 'C', to: 'F', index: 1, bad, total: 4 }] } }, tabs: {} });
    for (const [state, bad] of [['曲子不在了', 4], ['都很穩', 0]] as const) {
      await page.addInitScript((v) => localStorage.setItem('yt2midi.weakSpots', v), spots(bad));
      await go('/practice');
      await expect(page.getByTestId('practice-focus').locator('a')).toHaveCount(1);
      await check(state);
    }
  });
}

both('和弦跟彈頁的最近練習、練習首頁的摘要與清除全部', async (page, check, go) => {
  await seed(page, 'guitar');
  await go('/chords/play?demo=twinkle');
  await expect(page.locator('h1').first()).toBeVisible();
  const now = Date.now();
  await addChordSessions(page, [
    chord(now - 5000),
    chord(now - 5 * 60e3, { mic: false, onTimePct: undefined, durationSec: 40 }),
    chord(now - 30 * 3600e3, { onTimePct: undefined }),
    chord(now - 20 * DAY),
  ]);
  await expect(page.getByTestId('cp-history-item')).toHaveCount(4);
  await check('最近練習', '[data-testid="cp-history"]');

  await go('/chords');
  await expect(page.getByTestId('practice-records')).toBeVisible();
  await check('筆數', '[data-testid="practice-records"]');
  await expect(page.getByTestId('practice-line').first()).toBeVisible();
  await check('每首的摘要', '[data-testid="practice-line"]');
  page.once('dialog', (d) => {
    expect(d.message()).toMatch(/^⟦|^Clear all 4 /);
    void d.dismiss();
  });
  await page.getByTestId('practice-clear').click();
});

// ---------- 練完的畫面：流程用中文操作（練習頁是別的目錄），練完再換語言 ----------

const switchTo = (page: Page, lang: string) => page.evaluate(async ([module, l]) => (await import(module)).chooseLocale(l), ['/src/i18n/index.ts', lang] as const);

/** 8 小節，右手每拍一個音、左手第一與第三拍。vel：檔案裡的力度 */
const HITS = Array.from({ length: 32 }, (_, i) => [
  ...(i % 2 === 0 ? [{ i, pitch: 43 + (i % 4), left: true }] : []),
  { i, pitch: 67 + (i % 5), left: false },
]).flat();
function songFile(vel: (bar: number) => number): Buffer {
  const midi = new tonejs.Midi();
  midi.header.setTempo(120);
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [4, 4], measures: 0 });
  for (const left of [false, true]) {
    const track = midi.addTrack();
    for (const h of HITS) if (h.left === left) track.addNote({ midi: h.pitch, time: h.i / 2, duration: 0.2, velocity: vel(Math.floor(h.i / 4)) / 127 });
  }
  return Buffer.from(midi.toArray());
}

for (const lang of ['pseudo', 'en'] as const) {
  for (const [name, file, played] of [
    ['跟原曲比', (bar: number) => 40 + bar * 8, (h: (typeof HITS)[number]) => 90 + (h.pitch % 3)],
    ['平的檔案', () => 80, (h: (typeof HITS)[number]) => (h.left ? 90 : 60) + (h.i >> 2 === 2 ? 30 : 0) + (h.pitch % 3)],
    ['琴沒有力度', () => 80, () => 64],
  ] as const) {
    test(`練完：存分數、力度、對照，${name}（${lang}）`, async ({ page }) => {
      await mockPianoApi(page);
      await startAsPiano(page, { input: 'midi' });
      if (lang === 'pseudo') await openPseudo(page);
      // 不用 openLibrary：開發伺服器第一次編譯 /midi 要超過它等的 5 秒
      await page.goto('/midi?midimock&lang=zh-TW');
      await expect(page.getByTestId('continue-song')).toBeVisible({ timeout: 25_000 });
      await openMidiFile(page, { name: 'results.mid', buffer: songFile(file) });
      await connectMockPiano(page);
      await learnButton(page).click();
      await expect(page.locator('.practice-caption')).toContainText('等你彈', { timeout: 10_000 });
      await page.evaluate(
        (notes) => {
          const { midiMock } = window as unknown as { midiMock: { send(d: number[]): void } };
          for (const [pitch, v] of notes) {
            midiMock.send([0x90, pitch, v]);
            midiMock.send([0x80, pitch, 0]);
          }
        },
        HITS.map((h) => [h.pitch, played(h)]),
      );
      await expect(page.locator('.practice-result .song-history')).toBeVisible({ timeout: 10_000 });
      await switchTo(page, lang);
      await page.evaluate(() => (window as unknown as { __canvasText?: Set<string> }).__canvasText?.clear());
      await page.locator('.take-compare > .btn').click();
      await expect(page.locator('.take-view canvas')).toBeVisible();
      if (lang === 'en') await page.setViewportSize({ width: 360, height: 800 });
      const check = checker(page, lang);
      await check('對照與力度', '.take-compare');
      await check('存分數與歷史', '.practice-record');
      if (lang === 'pseudo') {
        const drawn = await page.evaluate(() => [...(window as unknown as { __canvasText: Set<string> }).__canvasText]);
        for (const t of ['⟦原曲⟧', '⟦你⟧']) expect(drawn).toContain(t);
      }
    });
  }
}
