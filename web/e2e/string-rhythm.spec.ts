/**
 * 吉他、烏克麗麗的「節奏」模式：用麥克風聽，播放不停，每一組判早、準、晚、漏彈。一律無視窗。
 *
 * 麥克風是假的：getUserMedia 回傳一條沒有聲音的串流（起音偵測聽不到任何東西），音高用開發用的 micMock（?micmock）餵。
 * 沒有起音時，note on 的時間照 attributeOnset 減掉固定的偵測延遲（MIC_PITCH_LAG_SEC = 120 ms）。
 * micMock.tone 每 30 ms 送一幀，音高穩定 70 ms 之後（第 4 幀，約 90 ms）才送 note on，
 * 所以在「那一組的時間 + 30 ms」開始餵，換算回來大約準時（計時器在無視窗瀏覽器裡會晚一點，所以只確認有判到）。延遲都先存成 0 ms（已校準）。
 */
import { expect, test, type Page } from '@playwright/test';
import ToneMidi from '@tonejs/midi';

const bar = (page: Page) => page.getByRole('group', { name: '跟彈練習' });

function midiBytes(): Buffer {
  const midi = new ToneMidi.Midi();
  const track = midi.addTrack();
  track.addNote({ midi: 60, time: 0, duration: 0.8 });
  track.addNote({ midi: 64, time: 1, duration: 0.8 });
  return Buffer.from(midi.toArray());
}

async function setup(page: Page) {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('e2e-init')) {
      sessionStorage.setItem('e2e-init', '1');
      localStorage.setItem('yt2midi.instrument', 'guitar');
      const zero = JSON.stringify({ ms: 0, spreadMs: 0, used: 8, at: 1 });
      localStorage.setItem('yt2midi.chordLatency', zero);
      localStorage.setItem('yt2midi.pianoLatency', zero);
    }
    // 沒有聲音的假麥克風
    const md = navigator.mediaDevices ?? ({} as MediaDevices);
    md.getUserMedia = async () => new AudioContext().createMediaStreamDestination().stream;
    if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { value: md });
  });
}

test('吉他用麥克風練節奏：模式另外記、單音照音高與時間判、沒彈判漏彈、成績跟鋼琴分開', async ({ page }) => {
  await setup(page);
  await page.goto('/tab?micmock');
  await page.getByTestId('tab-file-input').setInputFiles({ name: 'melody.mid', mimeType: 'audio/midi', buffer: midiBytes() });
  await expect(page.locator('.fingering-source')).toHaveText('指法由程式推算');

  const mode = page.getByRole('radiogroup', { name: '跟彈模式' });
  await expect(mode.getByLabel('等待')).toBeChecked();
  await mode.getByLabel('節奏').check();
  await expect(page.getByRole('group', { name: '節奏延遲校準' })).toContainText('麥克風延遲');
  await expect(page.getByRole('group', { name: '節奏延遲校準' })).toContainText('0 ms');
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.stringPracticeMode'))).toBe('rhythm');
  // 鋼琴的模式不動
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.practiceMode'))).toBeNull();

  await page.getByTestId(/^(prepare-start|tab-start)$/).click();
  await expect(bar(page)).toContainText('跟彈練習（節奏）', { timeout: 10_000 });
  await expect(bar(page)).toContainText('在聽', { timeout: 10_000 });

  // C4 準時彈；E4 不彈
  const shown = await page.evaluate(async () => {
    const w = window as unknown as {
      __rhythmClock: { songToPerf(sec: number): number | null };
      micMock: { tone(hz: number, ms?: number): void };
    };
    let at: number | null = null;
    for (let i = 0; i < 200 && at === null; i++) {
      at = w.__rhythmClock.songToPerf(0);
      if (at === null) await new Promise((r) => setTimeout(r, 20));
    }
    if (at === null) throw new Error('節奏模式的時鐘還沒開始');
    while (performance.now() < at + 30) await new Promise((r) => setTimeout(r, 4));
    w.micMock.tone(261.63, 300);
    await new Promise((r) => setTimeout(r, 400));
    return document.querySelector('.rhythm-last')?.textContent ?? '';
  });
  // 無視窗瀏覽器的計時器會晚幾十到一兩百毫秒，這裡只確認麥克風的音有判到這一組（時間的換算由單元測試驗）
  expect(shown).toMatch(/^(準|早了|晚了) [+−±]\d+ ms$/);
  await expect(page.locator('.rhythm-last')).toHaveText('漏彈', { timeout: 5_000 });

  const result = page.locator('.practice-result');
  await expect(result).toContainText('練習完成（節奏）', { timeout: 10_000 });
  await expect(result).toContainText('和弦只聽刷下去的時間');
  // 在 TAB 指彈頁沒有曲子的識別碼時不記成績；有記的話一定帶著樂器
  const scores = await page.evaluate(() => JSON.parse(localStorage.getItem('yt2midi.pianoRhythmScores') ?? '[]') as { instrument?: string }[]);
  for (const s of scores) expect(s.instrument).toBe('guitar');

  // 成績記下曲名（檔名），練完的畫面連到練習紀錄，那裡看得到這一首（吉他・旋律）
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('yt2midi.pianoRhythmScores') ?? '[]') as { title?: string; method?: string }[]);
  expect(saved.map((s) => [s.title, s.method])).toEqual([['melody', 'melody']]);
  await result.getByRole('link', { name: '練習紀錄' }).click();
  await expect(page).toHaveURL(/\/practice$/);
  const row = page.getByTestId('string-log-row');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('melody');
  await expect(row).toContainText('旋律');
});

test('鋼琴的節奏成績已經 100 筆：吉他練完一輪，舊的吉他成績不會被擠掉（上限每一把琴分開算）', async ({ page }) => {
  await setup(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('e2e-cap-seeded')) return;
    sessionStorage.setItem('e2e-cap-seeded', '1');
    const base = { rate: 1, level: 'standard', judged: 4, onTime: 4, early: 0, late: 0, missed: 0, wrong: 0, meanOffsetMs: 0 };
    const guitar = { ...base, id: 'g-old', songKey: 'g-old', hand: 'both', instrument: 'guitar', method: 'melody', title: '舊的吉他曲', at: 1 };
    // 沒有樂器標記的舊格式：算鋼琴
    const piano = Array.from({ length: 100 }, (_, i) => ({ ...base, id: `p${i}`, songKey: 'piano-song', hand: 'right', at: 2 + i }));
    localStorage.setItem('yt2midi.pianoRhythmScores', JSON.stringify([guitar, ...piano]));
  });
  await page.goto('/tab?micmock');
  await page.getByTestId('tab-file-input').setInputFiles({ name: 'melody.mid', mimeType: 'audio/midi', buffer: midiBytes() });
  await page.getByRole('radiogroup', { name: '跟彈模式' }).getByLabel('節奏').check();
  await page.getByTestId(/^(prepare-start|tab-start)$/).click();
  // 一個音都不彈：兩組都判漏彈，一樣記一筆
  await expect(page.locator('.practice-result')).toContainText('練習完成（節奏）', { timeout: 15_000 });

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('yt2midi.pianoRhythmScores') ?? '[]') as { id: string; instrument?: string }[]);
  expect(saved.filter((s) => (s.instrument ?? 'piano') === 'piano')).toHaveLength(100);
  const guitar = saved.filter((s) => s.instrument === 'guitar').map((s) => s.id);
  expect(guitar).toHaveLength(2);
  expect(guitar[0]).toBe('g-old');

  await page.goto('/practice');
  await expect(page.getByTestId('string-log-row')).toHaveCount(2);
  await expect(page.getByTestId('string-log-row').filter({ hasText: '舊的吉他曲' })).toBeVisible();
});
