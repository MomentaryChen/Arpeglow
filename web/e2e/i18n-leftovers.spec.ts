/**
 * 跨區的漏網字（docs/i18n.md）：用中文存下來的資料，在英文介面不能留著中文；每一頁、每一種樂器再掃一次。
 * 各區自己的狀態在各區的 i18n spec。一律無視窗。
 */
import { DEMO_SONG_KEY } from '@arpeglow/midi-core/demoSongKey';
import type { Page } from '@playwright/test';
import { unmarkedText } from './i18n-helpers';
import { expect, mockPianoApi, startAsPiano, test } from './piano-helpers';

test.describe.configure({ timeout: 90_000 });

type Inst = 'piano' | 'guitar' | 'ukulele';

/** 內容，不是介面文字：課程（course/ 負責）的曲名、示範和弦譜的歌名、段落與歌詞。卡片自己的字在 song-cards-i18n.spec.ts */
const SKIP = ['.course', '.shelf-say', '.shelf-first-text', '.art-song-text', '.cp-sec', '.cp-lyric', '.cp-line', 'tspan'];
const CONTENT = [/小星星|Twinkle/, /^(strong|span\.shelf-title-tail|span\.shelf-queue-side|(a|button)\.shelf-open\S*|button\.shelf-tool\S*): /];
const han = async (page: Page) =>
  (await unmarkedText(page, { skip: SKIP })).filter((s) => /\p{Script=Han}|[，。、；：（）「」]/u.test(s) && !CONTENT.some((c) => c.test(s)));

const NOW = Date.now();
const DEMO_ZH = '歡樂頌 Ode to Joy（示範）';
/** 以前用中文介面留下的：沒取名字的和弦譜、它的練習紀錄、示範曲的成績 */
async function seed(page: Page, inst: Inst) {
  await mockPianoApi(page);
  const rhythm = {
    id: 'r1', songKey: DEMO_SONG_KEY, hand: 'both', title: DEMO_ZH, rate: 1, level: 'standard', judged: 10, onTime: 4, early: 3, late: 3, missed: 0, wrong: 2, meanOffsetMs: 3, at: NOW,
    ...(inst !== 'piano' && { instrument: inst, method: 'melody' }),
  };
  await page.addInitScript(
    ({ inst, rhythm, demo, now }) => {
      localStorage.setItem('yt2midi.instrument', inst);
      localStorage.setItem('yt2midi.pianoRhythmScores', JSON.stringify([rhythm]));
      localStorage.setItem('yt2midi.sectionMastery', JSON.stringify({ [`${demo}|both|rhythm`]: { sig: 'x', at: now, s: [[0.3]] } }));
      localStorage.setItem('yt2midi.weakSpots', JSON.stringify({ chords: { [`${inst}|sheet:old`]: { sig: 'x', at: now, changes: [{ from: 'C', to: 'F', index: 0, bad: 3, total: 4 }] } }, tabs: {} }));
    },
    { inst, rhythm, demo: DEMO_SONG_KEY, now: NOW },
  );
}
/** IndexedDB 的部分用頁面自己的模組寫 */
const addSheet = (page: Page, title: string) =>
  page.evaluate(
    async ([sheets, records, history, title]) => {
      const store = await (await import(sheets)).sheetStore();
      await store.restore({ id: 'old', title, text: '[C]la [F]la [C]la', instrument: 'guitar', createdAt: 1, updatedAt: 1 });
      await (await (await import(records)).practiceStore()).add({
        sheetId: 'old', title, instrument: 'guitar', startedAt: Date.now(), durationSec: 60, tempo: 90, mic: true, onTimePct: 50, changes: 4, onTime: 2, early: 1, late: 1, missed: 0,
      });
      await (await (await import(history)).historyStore()).record('chordSheet', 'old', title);
    },
    ['/src/chords/sheetStore.ts', '/src/chords/practiceRecords.ts', '/src/history/historyStore.ts', title] as const,
  );

const ROUTES: Record<Inst, string[]> = {
  piano: ['/', '/midi', '/practice', '/find', '/transcribe', '/drills', '/intro', '/about', '/terms', '/privacy', '/account', '/nope'],
  guitar: ['/', '/chords', '/chords/play', '/chords/play?demo=twinkle', '/chords/edit', '/chords/find', '/tab', '/tab?demo=1', '/tuner', '/practice', '/drills', '/intro', '/midi'],
  ukulele: ['/', '/chords', '/chords/play?demo=twinkle', '/chords/find', '/tab', '/tuner', '/practice', '/drills', '/intro'],
};
for (const [inst, routes] of Object.entries(ROUTES) as [Inst, string[]][]) {
  test(`英文：每一頁都沒有中文：${inst}`, async ({ page, consoleGuard }) => {
    consoleGuard.allow(/./);
    await seed(page, inst);
    const found: Record<string, string[]> = {};
    for (const path of routes) {
      await page.goto(`${path}${path.includes('?') ? '&' : '?'}lang=en`);
      await expect(page.locator('main h1, main h2').first()).toBeVisible({ timeout: 20_000 });
      await page.waitForLoadState('networkidle');
      const bad = await han(page);
      if (bad.length) found[path] = bad;
    }
    expect(found).toEqual({});
  });
}

for (const saved of ['未命名和弦譜', '未命名的和弦譜', '']) {
  test(`用中文存的「${saved || '空的歌名'}」在英文介面是 Untitled chord sheet`, async ({ page, consoleGuard }) => {
    consoleGuard.allow(/./);
    await seed(page, 'guitar');
    await page.goto('/chords?lang=en');
    await addSheet(page, saved);
    await page.goto('/chords');
    await expect(page.locator('.shelf-title').filter({ hasText: 'Untitled chord sheet' }).first()).toBeVisible({ timeout: 20_000 });
    expect(await han(page)).toEqual([]);

    await page.goto('/chords/play?id=old');
    await expect(page.locator('.cp-title')).toHaveText('Untitled chord sheet');
    expect(await han(page)).toEqual([]);

    await page.goto('/practice');
    await expect(page.getByTestId('focus-item').first()).toContainText('Untitled chord sheet');
    await expect(page.locator('.pc-pick option').filter({ hasText: 'Untitled chord sheet' })).toHaveCount(1);
    await expect(page.locator('.song-toggle').filter({ hasText: 'Ode to Joy (demo)' })).toHaveCount(1);
    expect(await han(page)).toEqual([]);

    await page.goto('/chords/edit?id=old');
    await expect(page.locator('textarea')).toHaveValue(/la/);
    if (saved) await expect(page.locator('input[type=text], input:not([type])').first()).toHaveValue('Untitled chord sheet');

    await page.goto('/');
    await expect(page.locator('.recent-title').first()).toHaveText(saved ? 'Untitled chord sheet' : /Untitled chord sheet|\(untitled\)/);
    expect(await han(page)).toEqual([]);

    // 中文介面照存下來的字顯示
    await page.goto('/chords/play?id=old&lang=zh-TW');
    await expect(page.locator('.cp-title')).toHaveText(saved || '未命名的和弦譜');
  });
}

test('暫停選單：停在哪裡、循環哪裡是一整句', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page, { input: 'screen' });
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/midi?lang=en');
  await expect(page.getByTestId('continue-song')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('continue-song').click();
  await page.locator('.pf-mode').first().click();
  await expect(page.locator('.practice-caption')).toBeVisible();
  await page.getByRole('button', { name: 'Pause practice' }).click();
  await expect(page.locator('.pf-pause-where')).toContainText(/^Stopped at bar 1 \/ \d+/);
  await page.getByRole('button', { name: 'Loop this bar' }).click();
  await expect(page.getByRole('button', { name: 'Clear loop (bar 1)' })).toBeVisible();
  await expect(page.locator('.pf-title span')).toHaveText('Learn (wait mode), both hands, ×1, looping bar 1');
  await page.evaluate(async (m) => (await import(m)).chooseLocale('zh-TW'), '/src/i18n/index.ts');
  await expect(page.locator('.pf-pause-where')).toContainText(/^停在第 1 \/ \d+ 小節/);
  await expect(page.getByRole('button', { name: '取消循環（第 1 小節）' })).toBeVisible();
});

test('/tab 開不了的 MIDI 檔：錯誤跟著語言變', async ({ page, consoleGuard }) => {
  consoleGuard.allow(/./);
  await seed(page, 'guitar');
  await page.goto('/tab?lang=en');
  // 開頭是 MIDI 檔的記號、後面壞掉
  await page.getByTestId('tab-file-input').setInputFiles({ name: 'broken.mid', mimeType: 'audio/midi', buffer: Buffer.from('MThd broken') });
  await expect(page.locator('.tab-pick .error')).toHaveText(/Could not read this file\. Check that it is a standard MIDI file/);
  await page.evaluate(async (m) => (await import(m)).chooseLocale('zh-TW'), '/src/i18n/index.ts');
  await expect(page.locator('.tab-pick .error')).toHaveText(/無法讀取這個檔案，請確認是標準 MIDI 檔/);
});

test('小練習接不上琴：原因跟著語言變', async ({ page, consoleGuard }) => {
  consoleGuard.allow(/./);
  await seed(page, 'piano');
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: () => Promise.reject(new DOMException('x', 'NotAllowedError')), configurable: true }),
  );
  await page.goto('/drills?d=notes&l=accidentals');
  await page.locator('.drill-input button').click({ timeout: 20_000 });
  await expect(page.locator('.drill-input [role=alert]')).toContainText('沒有取得 MIDI 存取權限');
  await page.evaluate(async (m) => (await import(m)).chooseLocale('en'), '/src/i18n/index.ts');
  await expect(page.locator('.drill-input [role=alert]')).toContainText('MIDI access is blocked.');
});

for (const [inst, path, selector, en, zh] of [
  ['piano', '/midi?lesson=piano-hot-cross-buns', '[data-testid=song-title]', 'Hot Cross Buns', '熱十字麵包 Hot Cross Buns'],
  ['guitar', '/chords/play?lesson=guitar-drunken-sailor', '.cp-title', 'Drunken Sailor', '醉水手 Drunken Sailor'],
  ['guitar', '/tab?lesson=guitar-tab-frere-jacques', '.tab-page .count', 'Frère Jacques', /^兩隻老虎/],
] as const) {
  test(`直接打開課的連結：${path}，目錄慢也不會先出現中文，換語言曲名跟著變`, async ({ page, consoleGuard }) => {
    consoleGuard.allow(/./);
    await mockPianoApi(page);
    await page.addInitScript((i) => localStorage.setItem('yt2midi.instrument', i), inst);
    await page.route('**/courseLessons.messages.en.ts*', async (r) => {
      await new Promise((done) => setTimeout(done, 1500));
      await r.continue();
    });
    // 畫過的每一個曲名都記下來：閃一下也算
    await page.addInitScript((sel) => {
      const seen = ((window as any).__titles = new Set<string>());
      new MutationObserver(() => document.querySelectorAll(sel).forEach((e) => seen.add(e.textContent!))).observe(document, { subtree: true, childList: true, characterData: true });
    }, selector);
    await page.goto(`${path}&lang=en`);
    await expect(page.locator(selector).first()).toHaveText(en, { timeout: 30_000 });
    expect(await page.evaluate(() => [...(window as any).__titles])).toEqual([en]);
    await page.evaluate(async (m) => (await import(m)).chooseLocale('zh-TW'), '/src/i18n/index.ts');
    await expect(page.locator(selector).first()).toHaveText(zh);
  });
}

test('譜的襯線字：英文的 ’ 不是全形；中文頁面的字型不變', async ({ page, consoleGuard }) => {
  consoleGuard.allow(/./);
  await mockPianoApi(page);
  const width = () =>
    page.evaluate(async () => {
      const s = document.createElement('span');
      s.style.cssText = 'font: 700 100px var(--font-score); position: absolute';
      s.textContent = '’';
      document.body.append(s);
      await document.fonts.ready;
      return { w: s.getBoundingClientRect().width, family: getComputedStyle(s).fontFamily };
    });
  await page.goto('/?lang=en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect.poll(async () => (await width()).w).toBeLessThan(50);
  await page.goto('/?lang=zh-TW');
  expect((await width()).family).not.toContain('Score Punctuation');
});
