/**
 * /practice 上面的每日目標與連續天數、「今天練什麼」、進步曲線，以及它們的資料從哪裡來：
 * 跟彈的時間（yt2midi.practiceDays）、弱點（yt2midi.weakSpots、sectionMastery）、連過去就設好循環的網址。
 * 鋼琴用 ?midimock 的假琴彈（算分），TAB 點指板；沒有真的琴或麥克風。一律無視窗。
 */
import type { Page } from '@playwright/test';
import tonejs from '@tonejs/midi';
import { connectMockPiano, expect, learnButton, leavePractice, mockPianoApi, pausePractice, practiceStage, sendMock, startAsPiano, test } from './piano-helpers';
import { leaveStage, player } from './chord-page';

/** 截圖：設定 GOALS_SHOTS=<資料夾> */
const SHOTS = process.env.GOALS_SHOTS;

const goalCard = (page: Page) => page.getByTestId('practice-goal');
const focusCard = (page: Page) => page.getByTestId('practice-focus');
const focusItems = (page: Page) => page.getByTestId('focus-item');
const curve = (page: Page) => page.getByTestId('progress-curve');

async function seed(page: Page, instrument: string, extra: Record<string, unknown> = {}) {
  await page.addInitScript(
    ({ instrument, extra }) => {
      if (sessionStorage.getItem('e2e.goals')) return;
      sessionStorage.setItem('e2e.goals', '1');
      localStorage.setItem('yt2midi.instrument', instrument);
      for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, JSON.stringify(v));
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

const practised = (page: Page, inst: string) =>
  page.evaluate(
    (inst) =>
      Object.values(JSON.parse(localStorage.getItem('yt2midi.practiceDays') ?? '{}') as Record<string, Record<string, { sec: number; runs: number }>>).reduce(
        (a, d) => ({ sec: a.sec + (d[inst]?.sec ?? 0), runs: a.runs + (d[inst]?.runs ?? 0) }),
        { sec: 0, runs: 0 },
      ),
    inst,
  );

const rhythm = (id: string, at: number, onTime: number, over: object = {}) => ({
  id, songKey: 'g-song', hand: 'both', instrument: 'guitar', method: 'melody', title: '吉他小品', rate: 1, level: 'standard',
  judged: 10, onTime, early: 0, late: 10 - onTime, missed: 0, wrong: 0, meanOffsetMs: 3, at, ...over,
});

for (const [inst, text] of [
  ['piano', '最不熟的段落'],
  ['guitar', '最常換不過去的和弦'],
  ['ukulele', '最常換不過去的和弦'],
] as const) {
  test(`${inst}：還沒有資料時，目標是 10 分鐘，建議與曲線說明怎麼開始`, async ({ page }) => {
    await mockPianoApi(page);
    await seed(page, inst);
    await page.goto('/practice');
    await expect(goalCard(page).getByLabel('每天目標')).toHaveValue('10');
    await expect(page.getByTestId('practice-today')).toContainText('0 分鐘');
    await expect(page.getByTestId('practice-week')).toContainText('練了 0 天');
    await expect(focusCard(page)).toContainText(text);
    await expect(focusItems(page)).toHaveCount(0);
    await expect(curve(page)).toContainText('練完兩次');
  });
}

test('每日目標：連續天數、最近 7 天；改目標只影響今天，可以關閉，重新整理還在', async ({ page }) => {
  await mockPianoApi(page);
  const met = { guitar: { sec: 660, runs: 1, goal: 10 } };
  await seed(page, 'guitar', {
    'yt2midi.practiceDays': { [day(0)]: { guitar: { sec: 300, runs: 1, goal: 10 }, piano: { sec: 6000, runs: 9, goal: 10 } }, [day(1)]: met, [day(2)]: met, [day(4)]: met },
  });
  await page.goto('/practice');
  await expect(page.getByTestId('practice-today')).toContainText('5 分鐘');
  await expect(page.getByTestId('practice-today')).toContainText('還差 5 分鐘');
  await expect(page.getByTestId('practice-streak')).toContainText('連續 2 天達標');
  await expect(page.getByTestId('practice-week')).toHaveText('最近 7 天練了 4 天，共 38 分鐘，練完 4 輪，達標 3 天。');
  await expect(goalCard(page).getByRole('list', { name: '最近 7 天' }).getByRole('listitem')).toHaveCount(7);

  await goalCard(page).getByLabel('每天目標').selectOption('5');
  await expect(page.getByTestId('practice-today')).toContainText('今天達標了');
  await expect(page.getByTestId('practice-streak')).toContainText('連續 3 天達標');
  await goalCard(page).getByLabel('每天目標').selectOption('0');
  await expect(page.getByTestId('practice-streak')).toHaveCount(0);
  await page.reload();
  await expect(goalCard(page).getByLabel('每天目標')).toHaveValue('0');
  // 每把琴各自一個目標
  await page.getByRole('menuitemradio', { name: '鋼琴' }).click();
  await expect(goalCard(page).getByLabel('每天目標')).toHaveValue('10');
  await expect(page.getByTestId('practice-today')).toContainText('100 分鐘');
});

test('進步曲線：預設最近練過兩次以上的，可以換一首，左右鍵看每一次', async ({ page }) => {
  await mockPianoApi(page);
  const t = Date.UTC(2026, 10, 1);
  await seed(page, 'guitar', {
    'yt2midi.pianoRhythmScores': [rhythm('a', t, 4), rhythm('b', t + 864e5, 6), rhythm('c', t + 2 * 864e5, 9), rhythm('d', t + 3 * 864e5, 5, { songKey: 'once', title: '只練一次' })],
  });
  await page.goto('/practice');
  const pick = curve(page).getByLabel('看哪一首');
  await expect(pick.locator('option:checked')).toHaveText('吉他小品・旋律');
  const chart = curve(page).getByRole('img');
  await expect(chart).toHaveAccessibleName(/從 40% 到 90%，共 3 次/);
  await chart.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(curve(page).getByRole('status')).toContainText('準時率 90%');
  await page.keyboard.press('ArrowLeft');
  await expect(curve(page).getByRole('status')).toContainText('準時率 60%');
  await pick.selectOption({ label: '只練一次・旋律' });
  await expect(curve(page)).toContainText('再練一次就看得到變化');
});

/** 480 BPM：右手 8 個音、每小節一個；切成兩段，每段 4 小節 */
function twoSections(): Buffer {
  const midi = new tonejs.Midi();
  midi.header.setTempo(480);
  const track = midi.addTrack();
  [60, 62, 64, 65, 67, 69, 71, 72].forEach((p, i) => track.addNote({ midi: p, time: i * 0.5, duration: 0.45, velocity: 0.8 }));
  return Buffer.from(midi.toArray());
}

test('鋼琴：彈錯的段落出現在今天練什麼，點了就循環那一段；時間有記；曲子刪掉就不列', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page, { input: 'midi' });
  await page.goto('/midi?midimock');
  await page.getByTestId('midi-file').setInputFiles({ name: 'two-sections.mid', mimeType: 'audio/midi', buffer: twoSections() });
  await expect(page.getByTestId('song-title')).toHaveText('two-sections');
  await connectMockPiano(page);
  await page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('右手').check();
  await learnButton(page).click();
  const names = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'];
  for (const [i, pitch] of [60, 62, 64, 65, 67, 69, 71, 72].entries()) {
    await expect(page.locator('.practice-caption')).toContainText(`等你彈：${names[i]}`, { timeout: 10_000 });
    // 第 2 段每個音之前都先按錯
    for (const p of i >= 4 ? [61, pitch] : [pitch]) {
      await sendMock(page, [0x90, p, 100]);
      await sendMock(page, [0x80, p, 0]);
    }
  }
  await expect(page.locator('.practice-result')).toContainText('練習完成');
  await expect.poll(async () => (await practised(page, 'piano')).runs).toBe(1);
  await leavePractice(page);
  expect((await practised(page, 'piano')).sec).toBeGreaterThanOrEqual(1);

  await page.goto('/practice');
  await expect(focusItems(page)).toHaveCount(1);
  await expect(focusItems(page)).toContainText('第 2 段');
  await expect(focusItems(page)).toContainText('two-sections');
  await expect(focusItems(page)).toContainText('右手・學，正確率 50%');
  await focusItems(page).click();
  await expect(page).toHaveURL(/\/midi\?song=[^&]+&section=2&part=right&mode=wait$/);
  await expect(page.getByTestId('song-page')).toContainText('開始後會循環第 5–8 小節');
  // 循環只設好，沒有自己開始
  await expect(practiceStage(page)).toHaveCount(0);

  // 曲子不在了：不列，也不會有打不開的連結
  await page.goto('/practice');
  await expect(focusItems(page)).toHaveCount(1);
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const r = indexedDB.open('yt2midi', 1);
        r.onerror = () => reject(r.error);
        r.onsuccess = () => {
          const tx = r.result.transaction(['songs', 'songData'], 'readwrite');
          tx.objectStore('songs').clear();
          tx.objectStore('songData').clear();
          tx.oncomplete = () => (r.result.close(), resolve());
        };
      }),
  );
  await page.reload();
  await expect(focusCard(page)).toContainText('已經不在這台裝置上了');
  await expect(focusItems(page)).toHaveCount(0);
});

test('鋼琴：從建議開始練，真的在那一段循環；回曲庫再開同一首就練整首', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.goto('/midi');
  await page.getByTestId('midi-file').setInputFiles({ name: 'two-sections.mid', mimeType: 'audio/midi', buffer: twoSections() });
  await expect(page.getByTestId('song-title')).toHaveText('two-sections');
  const key = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const look = () => {
          const r = indexedDB.open('yt2midi', 1);
          r.onsuccess = () => {
            const all = r.result.transaction('songs').objectStore('songs').getAllKeys();
            all.onsuccess = () => (r.result.close(), all.result.length ? resolve(String(all.result[0])) : setTimeout(look, 50));
          };
        };
        look();
      }),
  );
  await page.goto(`/midi?song=${key}&section=2&part=right&mode=wait`);
  await expect(page.getByTestId('song-page')).toContainText('開始後會循環第 5–8 小節');
  await expect(page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('右手')).toBeChecked();
  await learnButton(page).click();
  await expect(page.locator('.practice-caption')).toContainText('等你彈：G4', { timeout: 10_000 });
  await expect(practiceStage(page)).toContainText('循環第 5–8 小節');
  await pausePractice(page);
  await leavePractice(page);
  await expect(page.getByTestId('song-page')).not.toContainText('開始後會循環');
  await page.getByRole('button', { name: '回曲庫' }).click();
  await page.getByTestId('continue-song').click();
  await expect(page.getByTestId('song-title')).toHaveText('two-sections');
  await expect(page.getByTestId('song-page')).not.toContainText('開始後會循環');
});

test('吉他 TAB：彈錯的檔案列進建議，連過去設好循環，可以改練整首；只看不算時間', async ({ page }) => {
  await mockPianoApi(page);
  await seed(page, 'guitar');
  await page.addInitScript(() => localStorage.setItem('yt2midi.showFretboard', '1'));
  const midi = new tonejs.Midi();
  const track = midi.addTrack();
  [60, 64, 67].forEach((p, i) => track.addNote({ midi: p, time: i, duration: 0.8 }));
  await page.goto('/tab');
  await page.getByTestId('tab-file-input').setInputFiles({ name: '指彈小品.mid', mimeType: 'audio/midi', buffer: Buffer.from(midi.toArray()) });
  // 只是播放：不算練習時間
  await page.getByRole('button', { name: '播放', exact: true }).click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: '暫停', exact: true }).click();
  expect(await practised(page, 'guitar')).toEqual({ sec: 0, runs: 0 });
  // 從頭開始：從剛才停的地方接著練只會彈到最後一個音，不到半段不記段落成績
  await page.reload();

  await page.getByTestId(/^(prepare-start|tab-start)$/).click();
  const board = page.getByRole('group', { name: '吉他指板' });
  const result = page.locator('.practice-result');
  for (let i = 0; i < 10 && !(await result.count()); i++) {
    await expect(board.locator('.fretboard-cell.target').first().or(result)).toBeVisible();
    if (await result.count()) break;
    if (i < 2) await board.locator('.fretboard-cell:not(.target)').first().click();
    await board.locator('.fretboard-cell.target').first().click();
  }
  await expect(result).toContainText('練習完成');
  await expect.poll(async () => (await practised(page, 'guitar')).runs).toBe(1);

  await result.getByRole('link', { name: '練習紀錄' }).click();
  await expect(focusItems(page)).toHaveCount(1);
  await expect(focusItems(page)).toContainText('TAB 第 1 段');
  await expect(focusItems(page)).toContainText('指彈小品');
  await focusItems(page).click();
  await expect(page.getByTestId('tab-loop-note')).toContainText('開始後會循環 0:00–');
  // 重新整理或換一首時不會再套用到別的曲子
  await expect(page).toHaveURL(/\/tab\?(song|file)=[^&]+$/);
  await page.getByTestId('tab-loop-note').getByRole('button', { name: '改練整首' }).click();
  await expect(page.getByTestId('tab-loop-note')).toHaveCount(0);
});

for (const inst of ['guitar', 'ukulele'] as const) {
  test(`${inst}：最弱的換和弦連到和弦跟彈，已經設好重複那幾小節；刪掉的和弦譜不列`, async ({ page }) => {
    await mockPianoApi(page);
    const spots = (index: number, bad: number) => ({ sig: 'x', at: Date.now(), changes: [{ from: 'C', to: 'F', index, bad, total: 4 }] });
    await seed(page, inst, { 'yt2midi.weakSpots': { chords: { [`${inst}|demo:twinkle`]: spots(5, 3), [`${inst}|sheet:gone`]: spots(1, 4) }, tabs: {} } });
    await page.goto('/practice');
    await expect(focusItems(page)).toHaveCount(1);
    await expect(focusItems(page)).toContainText('C 換 F');
    await expect(focusItems(page)).toContainText('4 次裡有 3 次沒對上');
    await focusItems(page).click();
    await expect(page).toHaveURL(/\/chords\/play\?demo=twinkle&change=6$/);
    await expect(page.getByTestId('cp-status')).toHaveText('按開始就只重複第 3–4 小節。');
    await expect(player(page)).toHaveAttribute('data-playing', 'false');
    await expect(player(page)).toHaveAttribute('data-mic', 'off');
  });
}

test('和弦跟彈：練習的時間記進今天，試聽不記；離開到練習紀錄就看得到', async ({ page }) => {
  await mockPianoApi(page);
  await seed(page, 'ukulele');
  await page.goto('/chords/play?demo=twinkle');
  await page.getByTestId('cp-listen').click();
  await expect(player(page)).toHaveAttribute('data-playing', 'true');
  await page.waitForTimeout(1200);
  await leaveStage(page);
  expect((await practised(page, 'ukulele')).sec).toBe(0);
  await page.getByRole('radio', { name: '練習' }).click();
  await page.getByTestId('cp-play').click();
  await page.waitForTimeout(1500);
  await leaveStage(page);
  expect((await practised(page, 'ukulele')).sec).toBeGreaterThan(1);
  await page.goto('/practice');
  await expect(page.getByTestId('practice-today')).toContainText('不到 1 分鐘');
});

for (const [width, theme] of [
  [360, 'light'],
  [1280, 'dark'],
] as const) {
  for (const inst of ['piano', 'guitar', 'ukulele'] as const) {
    test(`版面 ${inst} ${width}px ${theme}：不會橫向捲動`, async ({ page }) => {
      await mockPianoApi(page);
      await page.setViewportSize({ width, height: 900 });
      const t = Date.now() - 20 * 864e5;
      const part = inst === 'piano' ? { instrument: undefined, method: undefined } : { instrument: inst };
      const e = (sec: number) => ({ [inst]: { sec, runs: 1, goal: 10 } });
      await seed(page, inst, {
        'yt2midi.practiceDays': { [day(0)]: e(400), [day(1)]: e(700), [day(2)]: e(900), [day(3)]: e(650), [day(5)]: e(30) },
        'yt2midi.pianoRhythmScores': [3, 5, 4, 6, 7, 7, 9].map((n, i) => rhythm(`r${i}`, t + i * 864e5, n, { ...part, title: 'my_very_long_file_name_without_any_spaces_v2_final_final' })),
        'yt2midi.weakSpots': { chords: { [`${inst}|demo:twinkle`]: { sig: 'x', at: Date.now(), changes: [{ from: 'C', to: 'F', index: 5, bad: 3, total: 4 }] } }, tabs: {} },
      });
      await page.addInitScript((theme) => localStorage.setItem('yt2midi.theme', theme), theme);
      await page.goto('/practice');
      await expect(curve(page).getByRole('img')).toBeVisible();
      await curve(page).getByRole('img').hover();
      await expect(curve(page).getByRole('status')).toBeVisible();
      if (inst !== 'piano') await expect(focusItems(page)).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/goals-${inst}-${width}-${theme}.png`, fullPage: true });
    });
  }
}
