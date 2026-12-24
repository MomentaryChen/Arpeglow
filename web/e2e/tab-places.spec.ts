/**
 * TAB 指彈的「改指法」（PlaceEditor.tsx）與好不好按的檢查（playCheck.ts）：
 * 換一個音彈的弦與格、重新整理還在；移調、換 4 弦、換練法時不套，切回來就回來；還原；Esc 一次退一層；
 * 等待模式照改過的位置彈。一律無視窗，不開麥克風。
 */
import { expect, test, type Page } from '@playwright/test';

const KEY = 'yt2midi.tabPlaces';

async function setup(page: Page, inst: 'guitar' | 'ukulele' = 'guitar') {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.addInitScript((i) => {
    if (sessionStorage.getItem('e2e-init')) return;
    sessionStorage.setItem('e2e-init', '1');
    localStorage.setItem('yt2midi.instrument', i);
    localStorage.setItem('yt2midi.showFretboard', '1');
    localStorage.setItem('yt2midi.stringPrepare', JSON.stringify({ [i]: { passedAt: 1, tune: 'in' } }));
  }, inst);
}
async function openDemo(page: Page, inst: 'guitar' | 'ukulele' = 'guitar') {
  await setup(page, inst);
  await page.goto('/tab?demo=1');
  await expect(page.locator('.tab-lane canvas')).toBeVisible({ timeout: 20_000 });
}
const dialog = (page: Page) => page.getByTestId('tab-places-dialog');
const entry = (page: Page) => page.getByTestId('tab-places');
const option = (page: Page, text: string) => page.getByTestId('tab-place-option').filter({ hasText: text });
const say = (page: Page) => page.locator('.tab-lane-now');
const play = (page: Page) => page.locator('.player-bar .play');
const phase = (page: Page, p: string) => expect(page.locator('.tab-stage .preview')).toHaveAttribute('data-string-phase', p);
const esc = (page: Page) => page.keyboard.press('Escape');
/** 示範曲第一個音 E4：1 弦空弦 → 2 弦 5 格 */
async function moveFirst(page: Page) {
  await entry(page).click();
  await option(page, '2 弦 5 格').click();
  await expect(page.getByTestId('tab-place-now')).toContainText('現在彈 2 弦 5 格');
  await expect(page.getByTestId('tab-place-now')).toContainText('已改');
  await esc(page);
  await expect(dialog(page)).toBeHidden();
}

const STRINGS = [['E', 2], ['A', 2], ['D', 3], ['G', 3], ['B', 3], ['E', 4]]
  .map(([s, o], i) => `<staff-tuning line="${i + 1}"><tuning-step>${s}</tuning-step><tuning-octave>${o}</tuning-octave></staff-tuning>`)
  .join('');
const tabNote = (step: string, oct: number, string: number, fret: number, chord = false) =>
  `<note>${chord ? '<chord/>' : ''}<pitch><step>${step}</step><octave>${oct}</octave></pitch><duration>1</duration><type>quarter</type><notations><technical><string>${string}</string><fret>${fret}</fret></technical></notations></note>`;
/** 第 1 小節好按；第 2 小節第一拍 6 弦 1 格配 2 弦 8 格，手張不開 */
const HARD = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0"><work><work-title>難按</work-title></work><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list>
<part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>6</staff-lines>${STRINGS}</staff-details></attributes>
<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>60</per-minute></metronome></direction-type><sound tempo="60"/></direction>
${tabNote('C', 4, 2, 1)}${tabNote('E', 4, 1, 0)}${tabNote('C', 4, 2, 1)}${tabNote('E', 4, 1, 0)}</measure>
<measure number="2">${tabNote('F', 2, 6, 1)}${tabNote('G', 4, 2, 8, true)}${tabNote('C', 4, 2, 1)}${tabNote('E', 4, 1, 0)}${tabNote('C', 4, 2, 1)}</measure></part></score-partwise>`;
async function openHard(page: Page) {
  await setup(page);
  await page.goto('/tab');
  await page.getByTestId('tab-file-input').setInputFiles({ name: 'hard.musicxml', mimeType: 'application/xml', buffer: Buffer.from(HARD) });
  await expect(page.locator('.song-stage .count')).toHaveText('難按');
}

test('換一個音的位置：TAB、指板跟著換，重新整理還在；復原、還原這個音、全部還原', async ({ page }) => {
  await openDemo(page);
  await expect(say(page)).toHaveText(/^1 弦空弦/);
  await expect(entry(page)).toHaveText('改指法');
  await moveFirst(page);
  await expect(say(page)).toHaveText(/^2 弦 5 格/);
  await expect(page.locator('.fretboard-cell.target')).toHaveAttribute('aria-label', 'B3弦 5品');

  await page.reload();
  await expect(say(page)).toHaveText(/^2 弦 5 格/, { timeout: 20_000 });
  await entry(page).click();
  await expect(dialog(page).getByRole('status')).toContainText('只存在這台裝置');
  await dialog(page).getByRole('button', { name: '還原這個音' }).click();
  await expect(page.getByTestId('tab-place-now')).toContainText('1 弦空弦');
  await dialog(page).getByRole('button', { name: '復原', exact: true }).click();
  await expect(page.getByTestId('tab-place-now')).toContainText('2 弦 5 格');
  // 下一個音也改，再全部還原
  await dialog(page).getByRole('button', { name: '後一個' }).click();
  await option(page, '2 弦 5 格').click();
  await dialog(page).getByRole('button', { name: '全部還原（2）' }).click();
  await expect(page.getByTestId('tab-place-now')).toContainText('1 弦空弦');
  await expect(dialog(page).getByRole('button', { name: '全部還原' })).toBeDisabled();
  expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe('{}');
});

test('移調、換練法時不套，切回來就回來', async ({ page }) => {
  await openDemo(page);
  await moveFirst(page);
  await page.getByTestId('tab-tools').click();
  await page.getByRole('button', { name: '升一個半音' }).click();
  await expect(say(page)).toHaveText(/^1 弦 1 格/);
  await page.getByRole('button', { name: '降一個半音' }).click();
  await expect(say(page)).toHaveText(/^2 弦 5 格/);

  const method = (name: string) => page.getByRole('radiogroup', { name: '練習方式' }).getByLabel(name);
  for (const m of ['和弦', '照原譜']) {
    await method(m).check();
    await expect(say(page)).not.toHaveText(/2 弦 5 格/);
    await entry(page).click();
    await expect(dialog(page).getByRole('status')).toContainText('改過 1 個，切回去就會出現');
    await esc(page);
  }
  await method('旋律').check();
  await expect(say(page)).toHaveText(/^2 弦 5 格/);
});

test('烏克麗麗換 4 弦（高音 G／低音 G）：各記各的', async ({ page }) => {
  await openDemo(page, 'ukulele');
  await expect(say(page)).toHaveText(/^2 弦空弦/);
  await expect(entry(page)).toHaveText('改指法');
  await entry(page).click();
  await option(page, '3 弦 4 格').click();
  await esc(page);
  await expect(say(page)).toHaveText(/^3 弦 4 格/);
  const strings = async (name: string) => {
    if (await page.getByTestId('tab-strings-chip').isVisible()) await page.getByTestId('tab-strings-chip').click();
    await page.getByTestId('prepare-card').getByRole('button', { name }).or(page.getByTestId('prepare-card').getByRole('radio', { name })).first().click();
  };
  await strings('低音 G');
  await expect(page.locator('.tab-lane')).toHaveAttribute('data-tuning', 'low-g');
  await expect(say(page)).toHaveText(/^2 弦空弦/);
  await expect(entry(page)).toHaveText('改指法');
  await strings('高音 G');
  await expect(say(page)).toHaveText(/^3 弦 4 格/);
});

test('等待模式照改過的位置彈：指板亮新的格子，點了往下走；彈的時候不能改', async ({ page }) => {
  await openDemo(page);
  await moveFirst(page);
  await page.getByTestId('tab-start').click();
  await phase(page, 'play');
  await expect(entry(page)).toHaveCount(0);
  const cell = page.locator('.fretboard-cell.target');
  await expect(cell).toHaveAttribute('aria-label', 'B3弦 5品');
  await page.locator('.tab-lane canvas').click();
  await expect(dialog(page)).toBeHidden();
  await cell.click();
  await expect(page.getByRole('group', { name: '跟彈練習' })).toContainText(/2 \/ \d+ 組/);
  await expect(page.locator('.tab-lane-stats')).toContainText('×1');
});

test('點 TAB 上的數字打開那個音；暫停時 Esc 一次退一層，練到哪裡不變', async ({ page }) => {
  await openDemo(page);
  await page.getByTestId('tab-start').click();
  await phase(page, 'play');
  await page.locator('.fretboard-cell.target').click();
  const bar = page.getByRole('group', { name: '跟彈練習' });
  await expect(bar).toContainText(/2 \/ 30 組/);
  // 走到第 2 個音停下來：位置往前了，而且連續兩次讀到一樣
  const seek = page.locator('.player-bar input[type="range"]').first();
  let last = '0';
  await expect.poll(async () => {
    const now = await seek.inputValue();
    const still = Number(now) > 0 && now === last;
    last = now;
    return still;
  }, { intervals: [250] }).toBe(true);
  await play(page).click();
  await phase(page, 'pause');
  // 判定線上（停著等的第 2 個音）的 1 弦
  const at = await page.locator('.tab-lane').evaluate((el) => {
    const c = el.querySelector('canvas')!.getBoundingClientRect();
    const d = (el as HTMLElement).dataset;
    return { x: c.left + Number(d.hitX), y: c.top + Number(d.lineTop) };
  });
  await page.mouse.click(at.x, at.y);
  await expect(dialog(page)).toContainText('第 2 / 30 個');
  await dialog(page).getByRole('button', { name: '後一個' }).click();
  await expect(say(page)).toHaveText(/^1 弦 1 格/);
  for (let i = 0; i < 4; i++) await page.keyboard.down('Escape');
  await page.keyboard.up('Escape');
  await expect(dialog(page)).toBeHidden();
  await page.waitForTimeout(300);
  await phase(page, 'pause');
  await expect(bar).toContainText(/2 \/ 30 組/);
  await esc(page);
  await phase(page, 'ready');
});

test('檢查結果：TAB 檔寫的位置手張不開，點小節過去換掉就沒有了；Esc 先回檢查結果', async ({ page }) => {
  await openHard(page);
  await expect(entry(page)).toHaveText('1 處不好按');
  await entry(page).click();
  await expect(dialog(page)).toContainText('手張不開（1 處）');
  await expect(dialog(page)).toContainText('第 1 格到第 8 格要同時按');
  await dialog(page).getByRole('button', { name: '第 2 小節' }).click();
  await expect(page.getByTestId('tab-place-now')).toContainText('G4 現在彈 2 弦 8 格');
  await expect(page.locator('.player-bar .time')).toContainText('0:04');
  // 按得到的排第一個，不好按的寫原因
  await expect(page.getByTestId('tab-place-option').first()).toContainText('1 弦 3 格');
  await expect(option(page, '3 弦 12 格')).toContainText('手張不開');
  await option(page, '1 弦 3 格').click();
  await expect(entry(page)).toHaveText('改指法');
  await esc(page);
  await expect(dialog(page)).toContainText('沒有發現不好按的地方');
  await esc(page);
  await expect(dialog(page)).toBeHidden();
  await phase(page, 'ready');
  await page.reload();
  await expect(entry(page)).toHaveText('改指法', { timeout: 20_000 });
});

test('存不進瀏覽器：照樣能改，說明重新整理後不見', async ({ page }) => {
  await page.addInitScript((k) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === k) throw new DOMException('full', 'QuotaExceededError');
      set.call(this, key, value);
    };
  }, KEY);
  await openDemo(page);
  await entry(page).click();
  await option(page, '2 弦 5 格').click();
  await expect(dialog(page).getByRole('status')).toContainText('重新整理後會回到原本的位置');
  await esc(page);
  await expect(say(page)).toHaveText(/^2 弦 5 格/);
});

for (const size of [{ width: 1280, height: 800 }, { width: 820, height: 1106 }, { width: 375, height: 812 }, { width: 844, height: 390 }]) {
  test(`${size.width}×${size.height}：選項與按鈕至少 44 px、不會橫向超出`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openDemo(page);
    expect((await entry(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await entry(page).click();
    const box = (await dialog(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    expect(await dialog(page).locator('.tp-body').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    for (const b of await dialog(page).locator('button, label').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // 暫停的那一條也一樣
    await esc(page);
    await expect(dialog(page)).toBeHidden();
    await page.getByTestId('tab-start').click();
    await phase(page, 'play');
    await play(page).click();
    await phase(page, 'pause');
    expect((await entry(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
}
