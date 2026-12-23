/**
 * 鋼琴跟彈練習：在 /midi 開 MIDI 檔，在開始畫面按「學（等待）」，用假的 Web MIDI 琴（?midimock）、螢幕鍵盤（滑鼠）或電腦鍵盤彈。
 * 用琴彈的練完顯示成績、存到伺服器（page.route 假的 /api/practice/*，存在記憶體裡），/practice 練習紀錄看得到；
 * 螢幕鍵盤、電腦鍵盤是試玩：成績只顯示，不存。第一次按學或考時先選用什麼彈（接上的琴、麥克風、螢幕鍵盤）。
 * （/practice 是練習紀錄頁；跟彈本身在 /midi。）一律無視窗；console.error / pageerror 一律判失敗。
 */
import {
  connectMockPiano,
  expect,
  learnButton,
  midiFixture,
  mockPianoApi,
  openMidiFile,
  sendMock,
  startAsPiano,
  test,
  testButton,
  TWO_HANDS,
  type ApiCalls,
} from './piano-helpers';
import type { Page } from '@playwright/test';
import tonejs from '@tonejs/midi';

const { Midi } = tonejs;

/** 鋼琴鍵盤上的某個鍵（aria-label 是「MIDI 60」或「MIDI 60，電腦鍵盤 A」） */
const key = (page: Page, pitch: number) =>
  page.getByRole('group', { name: /鋼琴鍵盤/ }).getByRole('button', { name: new RegExp(`^MIDI ${pitch}(\\D|$)`) });
const bar = (page: Page) => page.getByRole('group', { name: '跟彈練習' });
const result = (page: Page) => page.locator('.practice-result');
const chooser = (page: Page) => page.getByRole('region', { name: '用什麼彈' });

/** 開練習頁、開測試曲，練右手（4 組，每組一個音：C4 D4 E4 G4） */
async function openSong(page: Page, path = '/midi') {
  await page.goto(path);
  await expect(page.locator('.song-stage .midi-info .count')).toContainText('歡樂頌');
  // 沒有分頁、也不用先按「換一首」：選曲子一直在上面
  await expect(page.getByRole('tab')).toHaveCount(0);
  await openMidiFile(page, { name: TWO_HANDS.name, buffer: midiFixture() });
  await page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('右手').check();
}

async function expectStarted(page: Page) {
  await expect(bar(page)).toBeVisible();
  await expect(bar(page)).toContainText('1 / 4 組');
}

async function startPractice(page: Page) {
  await learnButton(page).click();
  await expectStarted(page);
}

/** 等播放停在這一組（「等你彈：…」）再彈 */
async function waitFor(page: Page, name: string) {
  await expect(bar(page).locator('.practice-hint')).toContainText(`等你彈：${name}`, { timeout: 10_000 });
}

/** 從假琴彈一個音（按下、放開） */
async function tap(page: Page, pitch: number) {
  await sendMock(page, [0x90, pitch, 100]);
  await sendMock(page, [0x80, pitch, 0]);
}

function expectSaved(calls: ApiCalls) {
  expect(calls.sessions).toHaveLength(1);
  const s = calls.sessions[0];
  expect(s).toMatchObject({ songTitle: TWO_HANDS.title, hand: 'right', startStep: 0, steps: 4, totalSteps: 4 });
  expect(s.songKey).toBeTruthy();
  return s;
}

test('用接上的琴（假琴）跟彈右手：彈錯一個音，成績 80%，存起來，練習紀錄頁看得到', async ({ page }) => {
  const calls = await mockPianoApi(page);
  await startAsPiano(page, { input: 'midi' });
  await openSong(page, '/midi?midimock');
  // 選過接上的琴：按「學」就在這次點擊裡連線，只有一台琴時直接用它開始
  await startPractice(page);
  await expect(chooser(page)).toHaveCount(0);
  await expect(page.locator('.input-light.on')).toContainText('鋼琴：模擬鋼琴（開發用）');
  await expect(bar(page).locator('.trial-badge')).toHaveCount(0);

  await waitFor(page, 'C4');
  await tap(page, 60);
  await waitFor(page, 'D4');
  // 按錯：曲子裡沒有的音
  await tap(page, 61);
  await tap(page, 62);
  await waitFor(page, 'E4');
  await tap(page, 64);
  await waitFor(page, 'G4');
  await tap(page, 67);

  // 彈完最後一組就出成績（不必等曲子播完）
  await expect(result(page)).toBeVisible();
  await expect(result(page)).toContainText('練習完成');
  // dt 要整個相同：存完之後下面的歷史會多一個「最佳正確率」
  const stat = (name: string) => result(page).locator('dl > div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${name}$`) }) }).locator('dd');
  await expect(stat('正確率')).toHaveText('80%');
  await expect(stat('一次就彈對')).toHaveText('3 / 4 組');
  await expect(stat('彈對的音')).toHaveText('4');
  await expect(stat('錯音')).toHaveText('1');
  // 彈錯的地方可以點來循環
  await expect(result(page).locator('.practice-misses')).toContainText('C♯4');

  // 存到伺服器，下面列出這首曲子的歷史
  await expect(result(page)).toContainText('✓ 已記錄到「我」');
  const s = expectSaved(calls);
  expect(s).toMatchObject({ correct: 4, wrong: 1, cleanSteps: 3, misses: [61] });
  await expect(result(page).locator('.song-history-table tbody tr')).toHaveCount(1);
  await expect(result(page).locator('.song-history-best')).toContainText('80%');
  // 段落熟練度也記在這台裝置
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.sectionMastery'))).not.toBeNull();

  // 練習紀錄頁
  await result(page).getByRole('link', { name: '所有練習紀錄 →' }).click();
  await expect(page).toHaveURL(/\/practice$/);
  await expect(page.getByRole('heading', { level: 1, name: '練習紀錄' })).toBeVisible();
  const row = page.locator('.practice-log-table tbody tr').first();
  await expect(row).toContainText(TWO_HANDS.title);
  await expect(row.locator('td').nth(1)).toHaveText('1'); // 練習次數
  await expect(row.locator('td').nth(2)).toHaveText('1'); // 完整彈完
  await expect(row.locator('td').nth(3)).toHaveText('80%');
  // 展開看這首的歷史
  await row.getByRole('button', { name: new RegExp(TWO_HANDS.title) }).click();
  await expect(page.locator('.practice-log-detail .song-history-table tbody tr')).toHaveCount(1);
  await expect(page.locator('.practice-log-detail')).toContainText('C♯4');
});

test('螢幕鍵盤／電腦鍵盤是試玩：可以練完看成績，但不存分數與段落熟練度；結束練習回到開始畫面', async ({ page }) => {
  const calls = await mockPianoApi(page);
  await startAsPiano(page, { input: 'screen' });
  await openSong(page);
  // 開始畫面先說清楚是試玩
  await expect(page.getByRole('group', { name: '開始練習' })).toContainText('試玩');
  await expect(page.locator('.input-light')).toContainText('螢幕鍵盤（試玩）');
  // 鍵帽字：A = C4
  await expect(key(page, 60)).toHaveAccessibleName('MIDI 60，電腦鍵盤 A');
  await startPractice(page);
  await expect(bar(page).locator('.trial-badge')).toHaveText('試玩');

  // 電腦鍵盤 A S D，最後一個用滑鼠點螢幕鍵盤
  for (const [letter, name] of [
    ['a', 'C4'],
    ['s', 'D4'],
    ['d', 'E4'],
  ]) {
    await waitFor(page, name);
    await page.keyboard.press(letter);
  }
  await waitFor(page, 'G4');
  await key(page, 67).click();

  await expect(result(page).locator('dd').first()).toHaveText('100%');
  await expect(result(page).locator('.practice-trial-note')).toContainText('不存分數、段落熟練度與練習紀錄');
  await expect(result(page)).not.toContainText('已記錄');
  await page.waitForTimeout(300);
  expect(calls.sessions).toHaveLength(0);
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.sectionMastery'))).toBeNull();

  await bar(page).getByRole('button', { name: '結束練習' }).click();
  await expect(bar(page)).toHaveCount(0);
  await expect(learnButton(page)).toBeVisible();
  await expect(testButton(page)).toBeVisible();
});

test('選了接上的琴、卻用螢幕鍵盤按了一個音：這一輪也當試玩，不存', async ({ page }) => {
  const calls = await mockPianoApi(page);
  await startAsPiano(page, { input: 'midi' });
  await openSong(page, '/midi?midimock');
  await startPractice(page);
  await expect(bar(page).locator('.trial-badge')).toHaveCount(0);
  await waitFor(page, 'C4');
  await key(page, 60).click();
  await expect(bar(page).locator('.trial-badge')).toBeVisible();
  for (const [pitch, name] of [
    [62, 'D4'],
    [64, 'E4'],
    [67, 'G4'],
  ] as const) {
    await waitFor(page, name);
    await tap(page, pitch);
  }
  await expect(result(page)).toContainText('練習完成');
  await expect(result(page).locator('.practice-trial-note')).toBeVisible();
  await page.waitForTimeout(300);
  expect(calls.sessions).toHaveLength(0);

  // 重新開始是新的一輪：全用琴彈就照常記錄
  await result(page).getByRole('button', { name: '再練一次' }).click();
  await expect(bar(page).locator('.trial-badge')).toHaveCount(0);
  for (const [pitch, name] of [
    [60, 'C4'],
    [62, 'D4'],
    [64, 'E4'],
    [67, 'G4'],
  ] as const) {
    await waitFor(page, name);
    await tap(page, pitch);
  }
  await expect(result(page)).toContainText('✓ 已記錄到「我」');
  expectSaved(calls);
});

test('還沒同意隱私權政策：練完不存，按「同意並記錄」才存；練習紀錄頁也先請你同意', async ({ page }) => {
  const calls = await mockPianoApi(page);
  await startAsPiano(page, { consented: false, input: 'midi' });

  await page.goto('/practice');
  await expect(page.getByRole('heading', { level: 1, name: '練習紀錄' })).toBeVisible();
  await expect(page.getByRole('button', { name: '同意並開始記錄' })).toBeVisible();

  await openSong(page, '/midi?midimock');
  await startPractice(page);
  for (const [pitch, name] of [
    [60, 'C4'],
    [62, 'D4'],
    [64, 'E4'],
    [67, 'G4'],
  ] as const) {
    await waitFor(page, name);
    await tap(page, pitch);
  }
  await expect(result(page)).toContainText('練習完成');
  await expect(result(page)).toContainText('請先同意');
  expect(calls.sessions).toHaveLength(0);
  // 同意前不在裝置上產生 ID
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.visitorId'))).toBeNull();

  await result(page).getByRole('button', { name: '同意並記錄' }).click();
  await expect(result(page)).toContainText('✓ 已記錄到「我」');
  expectSaved(calls);

  await page.goto('/practice');
  await expect(page.locator('.practice-log-table')).toContainText(TWO_HANDS.title);
});

test('第一次按「學」：先選用什麼彈；連上假琴後「已連線：…，按一個鍵確認」，按一個鍵就開始，之後點狀態燈可以換', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page, { input: null });
  await openSong(page, '/midi?midimock');
  await expect(page.locator('.input-light')).toHaveCount(0);

  await learnButton(page).click();
  await expect(chooser(page)).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  // 沒按就不開麥克風
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.pianoInput'))).toBeNull();
  await chooser(page).getByRole('button', { name: '連接鋼琴 / 電子琴' }).click();
  await expect(chooser(page)).toContainText('已連線：模擬鋼琴（開發用），按一個鍵確認');
  await sendMock(page, [0x90, 72, 90]);
  await sendMock(page, [0x80, 72, 0]);
  // 確認之後選擇收起來，剛才按的「學」接著開始
  await expect(chooser(page)).toHaveCount(0);
  await expectStarted(page);
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.pianoInput'))).toBe('midi');
  await expect(page.locator('.input-light.on')).toContainText('鋼琴：模擬鋼琴（開發用）');

  // 點狀態燈換成螢幕鍵盤（試玩）
  await page.locator('.input-light').click();
  await expect(chooser(page)).toBeVisible();
  await chooser(page).getByRole('button', { name: '用螢幕鍵盤試玩' }).click();
  await expect(chooser(page)).toHaveCount(0);
  await expect(page.locator('.input-light')).toContainText('螢幕鍵盤（試玩）');
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.pianoInput'))).toBe('screen');

  // 下次開頁面就不再問
  await bar(page).getByRole('button', { name: '結束練習' }).click();
  await page.reload();
  await learnButton(page).click();
  await expect(chooser(page)).toHaveCount(0);
  await expect(bar(page)).toBeVisible();
});

test('選麥克風：說明之後按按鈕才開、彈一個音就確認；麥克風不能考節奏', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page, { input: null });
  await openSong(page, '/midi?micmock');
  await learnButton(page).click();
  const mic = chooser(page).locator('.input-option').filter({ hasText: '麥克風' });
  await expect(mic).toContainText('聲音只在這台裝置上即時分析');
  await mic.getByRole('button', { name: '開啟麥克風並試音' }).click();
  // 開發用的 micMock 餵一個 C4
  await page.evaluate(() => (window as unknown as { micMock: { tone(hz: number, ms?: number): void } }).micMock.tone(261.63, 400));
  await expect(chooser(page)).toHaveCount(0, { timeout: 5_000 });
  await expectStarted(page);
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.pianoInput'))).toBe('mic');

  await bar(page).getByRole('button', { name: '結束練習' }).click();
  await expect(testButton(page)).toBeDisabled();
  await expect(page.getByRole('group', { name: '開始練習' })).toContainText('用麥克風時「考（節奏）」不能判定');
});

test('沒有 Web MIDI 的瀏覽器（Safari、iPhone／iPad）：先說明不能接琴，建議 Chrome／Firefox 或麥克風', async ({ page }) => {
  await mockPianoApi(page);
  await page.addInitScript(() => {
    delete (Navigator.prototype as unknown as { requestMIDIAccess?: unknown }).requestMIDIAccess;
  });
  await startAsPiano(page, { input: null });
  await openSong(page);
  await learnButton(page).click();
  await expect(chooser(page)).toContainText('這個瀏覽器不能連接 MIDI 鋼琴');
  await expect(chooser(page)).toContainText('Chrome 或 Firefox');
  await expect(chooser(page).getByRole('button', { name: '連接鋼琴 / 電子琴' })).toHaveCount(0);
  await expect(chooser(page).getByRole('button', { name: '開啟麥克風並試音' })).toBeVisible();
  // 取消就不開始
  await chooser(page).getByRole('button', { name: '取消' }).click();
  await expect(chooser(page)).toHaveCount(0);
  await expect(bar(page)).toHaveCount(0);
});

test('每首曲子記住上次的手、速度與學或考', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  await openSong(page);
  const speed = page.getByRole('group', { name: '開始速度' });
  await speed.getByRole('button', { name: '放慢' }).click();
  await expect(speed.locator('.step-value')).toHaveText('×0.75');
  await testButton(page).click();
  await expect(bar(page)).toContainText('跟彈練習（節奏）');
  await bar(page).getByRole('button', { name: '結束練習' }).click();

  // 重新整理：自動開最近一首，手、速度與上次選的「考」照這首記下的
  await page.reload();
  await expect(page.locator('.song-stage .midi-info .count')).toHaveText(TWO_HANDS.title);
  await expect(page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('右手')).toBeChecked();
  await expect(page.getByRole('group', { name: '開始速度' }).locator('.step-value')).toHaveText('×0.75');
  await expect(testButton(page)).toHaveClass(/last/);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('yt2midi.pianoSongPrefs') ?? '{}'));
  expect(Object.values(stored)).toEqual([expect.objectContaining({ hand: 'right', mode: 'rhythm', rate: 0.75 })]);
});

test('照檔案的分軌分左右手：左手軌跨到中央 C 上面的音，練右手時不會要你彈，按了也不算錯', async ({ page }) => {
  // 兩軌同名、同聲道。左手第 7 拍單獨跨到 G4，依音高猜會算成右手（右手就變成 9 組）
  const midi = new Midi();
  midi.header.setTempo(120);
  const right = [[76, 0], [77, 0.5], [79, 1], [81, 1.5], [79, 2], [77, 2.5], [76, 3.5], [72, 4]];
  const left = [[48, 0], [55, 0.5], [52, 1], [55, 1.5], [48, 2], [55, 2.5], [67, 3], [55, 3.5]];
  for (const notes of [right, left]) {
    const track = midi.addTrack();
    track.name = 'Piano\0';
    for (const [pitch, time] of notes) track.addNote({ midi: pitch, time, duration: 0.4, velocity: 0.8 });
  }

  await mockPianoApi(page);
  await startAsPiano(page, { input: 'midi' });
  await page.goto('/midi?midimock');
  await openMidiFile(page, { name: 'crossing.mid', buffer: Buffer.from(midi.toArray()) });
  await page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('右手').check();
  await learnButton(page).click();
  await expect(bar(page)).toContainText('1 / 8 組');

  for (const [pitch, name] of [[76, 'E5'], [77, 'F5'], [79, 'G5'], [81, 'A5'], [79, 'G5'], [77, 'F5']] as const) {
    await waitFor(page, name);
    await tap(page, pitch);
  }
  // 左手的 G4 在這裡：直接等下一個右手的音，順手彈了 G4 不算錯
  await waitFor(page, 'E5');
  await tap(page, 67);
  await tap(page, 76);
  await waitFor(page, 'C5');
  await tap(page, 72);
  await expect(result(page)).toContainText('練習完成');
  await expect(result(page)).toContainText('100%');
});
