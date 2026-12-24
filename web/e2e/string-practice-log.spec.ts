/**
 * /practice（練習紀錄）兩種模式都有，只顯示目前樂器自己的紀錄：
 * 鋼琴是伺服器上的跟彈練習分數，加上這台裝置的節奏成績；吉他、烏克麗麗看這把琴在這台裝置上的 TAB 節奏成績與和弦跟彈摘要，不連伺服器、沒有模式提示。
 * 節奏成績先寫進 localStorage（鋼琴、吉他、烏克麗麗各幾筆，含沒有樂器標記的舊鋼琴成績）。一律無視窗。
 */
import type { Page } from '@playwright/test';
import ToneMidi from '@tonejs/midi';
import { expect, mockPianoApi, test } from './piano-helpers';

/** 截圖（深色）：設定 FOLLOWUP_SHOTS=<資料夾> */
const FOLLOWUP_SHOTS = process.env.FOLLOWUP_SHOTS;

const base = { rate: 1, level: 'standard', judged: 4, early: 0, late: 0, missed: 0, wrong: 0, meanOffsetMs: 3 };
const SCORES = [
  // 舊的鋼琴成績：沒有樂器、沒有曲名
  { ...base, id: 'p1', songKey: 'piano-song', hand: 'right', at: Date.UTC(2026, 10, 1), onTime: 4, late: 0 },
  { ...base, id: 'g1', songKey: 'g-song', hand: 'both', instrument: 'guitar', method: 'melody', title: '吉他小品', at: Date.UTC(2026, 10, 2), onTime: 2, late: 2 },
  { ...base, id: 'g2', songKey: 'g-song', hand: 'both', instrument: 'guitar', method: 'melody', title: '吉他小品', at: Date.UTC(2026, 10, 3), onTime: 3, late: 1 },
  { ...base, id: 'g3', songKey: 'g-song', hand: 'both', instrument: 'guitar', method: 'chords', title: '吉他小品', at: Date.UTC(2026, 10, 4), onTime: 1, late: 3, level: 'strict' },
  { ...base, id: 'u1', songKey: 'u-song', hand: 'both', instrument: 'ukulele', method: 'original', title: '烏克麗麗之歌', at: Date.UTC(2026, 10, 5), onTime: 4 },
];

/** 第一次載入時設定 localStorage（之後的切換要留著） */
async function seed(page: Page, instrument: string, extra: Record<string, string> = {}, scores: object[] = SCORES) {
  await page.addInitScript(
    ({ instrument, scores, extra }) => {
      if (sessionStorage.getItem('e2e.seeded')) return;
      sessionStorage.setItem('e2e.seeded', '1');
      localStorage.setItem('yt2midi.instrument', instrument);
      localStorage.setItem('yt2midi.pianoRhythmScores', JSON.stringify(scores));
      for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, v);
    },
    { instrument, scores, extra },
  );
}

/** 記下打到 /api/practice 的請求（吉他、烏克麗麗的頁面不應該有） */
function practiceRequests(page: Page) {
  const urls: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).pathname.startsWith('/api/practice')) urls.push(r.url());
  });
  return urls;
}

const gate = (page: Page) => page.getByRole('complementary', { name: '練習模式提示' });
const rows = (page: Page) => page.getByTestId('string-log-row');

test('鋼琴模式：/practice 是伺服器的跟彈練習分數加上這台的鋼琴節奏成績，看不到吉他、烏克麗麗的成績', async ({ page }) => {
  const calls = await mockPianoApi(page);
  calls.sessions.push({
    id: 's1',
    playerId: 'me',
    songKey: 'piano-song',
    songTitle: '鋼琴練習曲',
    hand: 'both',
    startStep: 0,
    steps: 4,
    totalSteps: 4,
    cleanSteps: 4,
    correct: 4,
    wrong: 0,
    elapsedMs: 3000,
    createdAt: new Date().toISOString(),
  });
  await seed(page, 'piano', { 'yt2midi.consent': '1', 'yt2midi.practicePlayer': 'me' });
  await page.goto('/practice');
  await expect(page.getByRole('heading', { level: 1, name: '練習紀錄' })).toBeVisible();
  await expect(page.locator('.practice-log-table').first()).toContainText('鋼琴練習曲');
  // 節奏成績：只有沒有樂器標記的那筆舊鋼琴成績
  await expect(page.getByTestId('piano-rhythm-log').getByTestId('string-log-row')).toHaveCount(1);
  await expect(rows(page).first()).toContainText('右手');
  await expect(rows(page).first()).toContainText('100%（標準）');
  await expect(page.locator('.string-log')).toHaveCount(0);
  for (const text of ['吉他小品', '烏克麗麗之歌', '旋律', '照原譜', 'TAB 跟彈']) await expect(page.getByText(text)).toHaveCount(0);
  await expect(gate(page)).toHaveCount(0);
});

test('吉他模式：/practice 只列吉他的節奏成績（分練法、最佳標判定），沒有模式提示、不連伺服器', async ({ page }) => {
  const requests = practiceRequests(page);
  await mockPianoApi(page);
  await seed(page, 'guitar');
  await page.goto('/practice');
  await expect(page.getByRole('heading', { level: 1, name: '練習紀錄' })).toBeVisible();
  await expect(page.locator('.string-log')).toHaveAttribute('data-instrument', 'guitar');
  await expect(gate(page)).toHaveCount(0);
  await expect(page.locator('.app')).toHaveAttribute('data-mode', 'chords');

  await expect(rows(page)).toHaveCount(2);
  // 最近練的在前：和弦（11/4）、旋律（11/3）
  await expect(rows(page).nth(0)).toContainText('吉他小品');
  await expect(rows(page).nth(0)).toContainText('和弦');
  await expect(rows(page).nth(0)).toContainText('25%（嚴格）');
  const melody = rows(page).nth(1);
  await expect(melody).toContainText('旋律');
  await expect(melody.locator('td').nth(2)).toHaveText('2');
  await expect(melody.locator('td').nth(3)).toHaveText('75%（標準）');
  // 不混鋼琴、烏克麗麗
  await expect(page.getByText('烏克麗麗之歌')).toHaveCount(0);
  await expect(page.getByText('鋼琴練習曲')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '同意並開始記錄' })).toHaveCount(0);

  // 展開看每一輪
  await melody.getByRole('button', { name: /吉他小品/ }).click();
  await expect(page.locator('.practice-log-detail tbody tr')).toHaveCount(2);

  // 和弦跟彈的摘要與連結
  await expect(page.getByTestId('string-log-chords')).toContainText('還沒有吉他的和弦跟彈紀錄');
  await expect(page.getByTestId('string-log-chords').getByRole('link', { name: '練習', exact: true })).toHaveAttribute('href', '/chords');
  expect(requests).toEqual([]);
});

test('烏克麗麗模式：只列烏克麗麗的成績；在這頁換成鋼琴，留在 /practice 換成鋼琴的紀錄', async ({ page }) => {
  await mockPianoApi(page);
  await seed(page, 'ukulele');
  await page.goto('/practice');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('烏克麗麗之歌');
  await expect(rows(page).first()).toContainText('照原譜');
  await expect(page.getByText('吉他小品')).toHaveCount(0);

  await page.getByRole('menuitemradio', { name: '鋼琴' }).click();
  await expect(page).toHaveURL(/\/practice$/);
  await expect(page.locator('.string-log')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: '練習紀錄' })).toBeVisible();
  await expect(page.getByText('烏克麗麗之歌')).toHaveCount(0);
});

for (const inst of [
  { id: 'guitar', label: '吉他' },
  { id: 'ukulele', label: '烏克麗麗' },
] as const) {
  test(`${inst.label}模式：從導覽列的「紀錄」、/tab 與練習頁的連結進練習紀錄`, async ({ page }) => {
    await mockPianoApi(page);
    await seed(page, inst.id);
    await page.goto('/tab');
    const nav = page.getByRole('navigation', { name: '主要功能' });
    await expect(nav.getByRole('link', { name: '紀錄', exact: true })).toHaveAttribute('href', '/practice');
    await page.locator('.credits').getByRole('link', { name: '練習紀錄' }).click();
    await expect(page).toHaveURL(/\/practice$/);
    await expect(page.locator('.string-log')).toHaveAttribute('data-instrument', inst.id);

    await page.goto('/chords');
    await page.getByRole('link', { name: '練習紀錄 →' }).click();
    await expect(page).toHaveURL(/\/practice$/);
    await expect(rows(page).first()).toBeVisible();
  });
}

test('吉他模式沒有任何紀錄：提示到 TAB 指彈', async ({ page }) => {
  await mockPianoApi(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('e2e.seeded')) return;
    sessionStorage.setItem('e2e.seeded', '1');
    localStorage.setItem('yt2midi.instrument', 'guitar');
  });
  await page.goto('/practice');
  await expect(page.getByTestId('string-log-empty')).toContainText('還沒有吉他的節奏成績');
  await page.getByTestId('string-log-empty').getByRole('link', { name: 'TAB 指彈' }).click();
  await expect(page).toHaveURL(/\/tab$/);
});

test.describe('手機 360px 寬', () => {
  test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
  test('吉他的練習紀錄（展開一首、很長的檔名）不會橫向捲動', async ({ page }) => {
    await mockPianoApi(page);
    const long = { ...SCORES[1], id: 'long', songKey: 'long', title: 'my_very_long_guitar_tab_file_name_without_any_spaces_v2_final', at: Date.UTC(2026, 9, 1) };
    await seed(page, 'guitar', {}, [...SCORES, long]);
    await page.goto('/practice');
    await expect(rows(page).last()).toContainText('my_very_long_guitar_tab_file_name');
    await rows(page).nth(1).getByRole('button', { name: /吉他小品/ }).click();
    await expect(page.locator('.practice-log-detail')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

// ---------- 吉他、烏克麗麗等待模式的成績（localStorage yt2midi.stringWaitScores） ----------

const waitRows = (page: Page) => page.getByTestId('string-wait-row');

function midiBytes(): Buffer {
  const midi = new ToneMidi.Midi();
  const track = midi.addTrack();
  track.addNote({ midi: 60, time: 0, duration: 0.8 });
  track.addNote({ midi: 64, time: 1, duration: 0.8 });
  track.addNote({ midi: 67, time: 2, duration: 0.8 });
  return Buffer.from(midi.toArray());
}

const waitBase = { method: 'melody', correct: 4, wrong: 1, steps: 4, cleanSteps: 3, startStep: 0, totalSteps: 4, elapsedMs: 65_000 };
const WAIT_SEED = [
  // 別首吉他曲（較早練的）與烏克麗麗的：烏克麗麗的不出現在吉他的頁面
  { ...waitBase, id: 'w-g-old', songKey: 'other-song', instrument: 'guitar', title: '早一點練的曲子', at: Date.UTC(2026, 10, 1), accuracy: 0.8 },
  { ...waitBase, id: 'w-u', songKey: 'u-song', instrument: 'ukulele', title: '烏克麗麗等待曲', at: Date.UTC(2026, 10, 2), accuracy: 0.5 },
];

test.describe('等待模式的成績', () => {
  if (FOLLOWUP_SHOTS) test.use({ colorScheme: 'dark' });

  test('吉他在 /tab 用指板練完等待模式：成績記在這台裝置，/practice 列出這首（練法、次數、最佳正確率）', async ({ page }) => {
    const requests = practiceRequests(page);
    await mockPianoApi(page);
    await seed(page, 'guitar', { 'yt2midi.showFretboard': '1', 'yt2midi.stringWaitScores': JSON.stringify(WAIT_SEED) });
    await page.goto('/tab');
    await page.getByTestId('tab-file-input').setInputFiles({ name: '等待練習.mid', mimeType: 'audio/midi', buffer: midiBytes() });
    await expect(page.getByRole('radiogroup', { name: '跟彈模式' }).getByLabel('等待')).toBeChecked();

    // 練兩次：在指板上點亮的那一格，直到練完
    const board = page.getByRole('group', { name: '吉他指板' });
    const result = page.locator('.practice-result');
    for (let pass = 0; pass < 2; pass++) {
      if (pass === 0) await page.getByTestId(/^(prepare-start|tab-start)$/).click();
      else await result.getByRole('button', { name: '再練一次' }).click();
      const target = board.locator('.fretboard-cell.target');
      for (let i = 0; i < 10 && !(await result.count()); i++) {
        await expect(target.first().or(result)).toBeVisible();
        if (await result.count()) break;
        await target.first().click();
      }
      await expect(result).toContainText('練習完成');
      await expect(result).toContainText('100%');
    }
    // 結果卡不再說「不寫進練習紀錄」，連到練習紀錄
    await expect(result).not.toContainText('不寫進練習紀錄');
    await expect(result).toContainText('等待模式的成績只記在這台裝置的瀏覽器');

    const saved = await page.evaluate(
      () => JSON.parse(localStorage.getItem('yt2midi.stringWaitScores') ?? '[]') as { instrument: string; method: string; title?: string; accuracy: number; steps: number }[],
    );
    const mine = saved.filter((s) => s.title === '等待練習');
    expect(mine.map((s) => [s.instrument, s.method, s.accuracy, s.steps])).toEqual([
      ['guitar', 'melody', 1, 3],
      ['guitar', 'melody', 1, 3],
    ]);
    // 節奏成績不動
    expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('yt2midi.pianoRhythmScores') ?? '[]') as unknown[]).length)).toBe(SCORES.length);

    await result.getByRole('link', { name: '練習紀錄' }).click();
    await expect(page).toHaveURL(/\/practice$/);
    await expect(waitRows(page)).toHaveCount(2);
    const row = waitRows(page).first();
    await expect(row).toContainText('等待練習');
    await expect(row).toContainText('旋律');
    await expect(row.locator('td').nth(2)).toHaveText('2');
    await expect(row.locator('td').nth(3)).toHaveText('100%');
    await expect(waitRows(page).nth(1)).toContainText('早一點練的曲子');
    await expect(page.getByText('烏克麗麗等待曲')).toHaveCount(0);
    // 節奏成績照舊
    await expect(rows(page)).toHaveCount(2);

    await row.getByRole('button', { name: /等待練習/ }).click();
    const detail = page.locator('.practice-log-detail tbody tr');
    await expect(detail).toHaveCount(2);
    await expect(detail.first()).toContainText('3 / 3 組');
    if (FOLLOWUP_SHOTS) {
      await page.addStyleTag({ content: '.topbar { position: static !important; }' });
      await page.screenshot({ path: `${FOLLOWUP_SHOTS}/followup-guitar-practice-wait.png`, fullPage: true });
    }
    expect(requests).toEqual([]);
  });

  test('烏克麗麗模式只看烏克麗麗的等待成績；沒有時提示', async ({ page }) => {
    await mockPianoApi(page);
    await seed(page, 'ukulele', { 'yt2midi.stringWaitScores': JSON.stringify(WAIT_SEED) });
    await page.goto('/practice');
    await expect(waitRows(page)).toHaveCount(1);
    await expect(waitRows(page).first()).toContainText('烏克麗麗等待曲');
    await expect(waitRows(page).first().locator('td').nth(3)).toHaveText('50%');
    await expect(page.getByText('早一點練的曲子')).toHaveCount(0);
  });

  test('沒有等待成績、資料壞掉：顯示提示，不會出錯', async ({ page }) => {
    await mockPianoApi(page);
    await seed(page, 'guitar', { 'yt2midi.stringWaitScores': '{bad' });
    await page.goto('/practice');
    await expect(page.getByTestId('string-wait-empty')).toContainText('還沒有吉他的等待模式成績');
    await expect(rows(page)).toHaveCount(2);
  });
});
