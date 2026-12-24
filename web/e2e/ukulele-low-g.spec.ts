/**
 * 烏克麗麗低音 G（/tab）。一律無視窗。
 * 4 弦記住最後一次選的烏克麗麗定弦（yt2midi.ukuleleStrings）：調音器選烏克麗麗定弦或 /tab 的「4 弦」切換會改它，
 * 調音器選吉他、半音階不會改；調音器停在烏克麗麗定弦時，切換也會把調音器（yt2midi.tuning）一起改。
 * 示範曲用「照原譜」：第一組有 G3（左手），低音 G 時在 4 弦空弦（G3弦 空弦），高音 G 時要移高八度。
 * TAB 檔寫了低音 G 時照檔案。設定 LOWG_SHOTS=<資料夾> 會順便存截圖（深色）。
 */
import { expect, test, type Page } from '@playwright/test';

const SHOTS = process.env.LOWG_SHOTS;

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

async function setup(page: Page, tuning: string | null) {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript((t) => {
    if (!sessionStorage.getItem('e2e-init')) {
      sessionStorage.setItem('e2e-init', '1');
      localStorage.setItem('yt2midi.instrument', 'ukulele');
      localStorage.setItem('yt2midi.showFretboard', '1');
      if (t) localStorage.setItem('yt2midi.tuning', t);
    }
  }, tuning);
}

/** 練習方式選「照原譜」：示範曲的低音 G3 不會被丟掉 */
async function original(page: Page) {
  const radio = page.getByRole('radiogroup', { name: '練習方式' }).getByRole('radio', { name: '照原譜' });
  await radio.check();
  await expect(radio).toBeChecked();
}

/** 指板最下面一列是 4 弦（index 0） */
const string4 = (page: Page) => page.locator('.fretboard .fretboard-string').last();

const UKE_TUNING = [
  ['G', 3],
  ['C', 4],
  ['E', 4],
  ['A', 4],
]
  .map(([s, o], i) => `<staff-tuning line="${i + 1}"><tuning-step>${s}</tuning-step><tuning-octave>${o}</tuning-octave></staff-tuning>`)
  .join('');

const tabNote = (step: string, oct: number, string: number, fret: number) =>
  `<note><pitch><step>${step}</step><octave>${oct}</octave></pitch><duration>1</duration><type>quarter</type><notations><technical><string>${string}</string><fret>${fret}</fret></technical></notations></note>`;

const LOW_G_XML = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0"><work><work-title>低音 G 練習</work-title></work>
<part-list><score-part id="P1"><part-name>Ukulele</part-name></score-part></part-list>
<part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time>
<clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>4</staff-lines>${UKE_TUNING}</staff-details></attributes>
<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>60</per-minute></metronome></direction-type><sound tempo="60"/></direction>
${tabNote('G', 3, 4, 0)}${tabNote('A', 3, 4, 2)}${tabNote('C', 4, 3, 0)}${tabNote('E', 4, 2, 0)}
</measure></part></score-partwise>`;

test.describe('烏克麗麗低音 G', () => {
  test('調音器選了低音 G：/tab 的指板、TAB 捲軸用低音 G；切換回高音 G', async ({ page }) => {
    await setup(page, 'ukulele-low-g');
    await page.goto('/tab?demo=1');
    await expect(page.locator('.song-stage .count')).toHaveText(/歡樂頌/);
    await expect(page.getByTestId('ukulele-strings-low-g')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.fretboard')).toHaveAttribute('data-tuning', 'low-g');
    await expect(page.locator('.tab-lane')).toHaveAttribute('data-tuning', 'low-g');
    await expect(string4(page)).toHaveText('G3');
    await original(page);
    // 第一組的 G3 在 4 弦空弦
    await expect(page.locator('.fretboard-cell.target[aria-label="G3弦 空弦"]')).toHaveCount(1);
    await shot(page, 'lowg-tab-low');
    // 跟彈判定也是低音 G：等你彈的提示寫 G3 弦，點 4 弦空弦（G3）算彈對，不是按錯
    await page.getByTestId(/^(prepare-start|tab-start)$/).click();
    await expect(page.locator('.practice-hint')).toContainText('G3弦 空弦', { timeout: 10_000 });
    const g3 = page.locator('.fretboard-cell[aria-label="G3弦 空弦"]');
    await g3.click();
    await expect(g3).toHaveClass(/\bhit\b/);
    await expect(page.locator('.fretboard-cell.wrong')).toHaveCount(0);

    // 切回高音 G：4 弦的選擇在開始前準備卡裡（開始練習後收成小標籤，暫停時看得到，點了打開）。
    // 寫回調音器的選擇，4 弦是 G4，沒有 G3 了
    await expect(page.getByTestId('prepare-card')).toHaveCount(0);
    await page.locator('.player-bar .play').click();
    await expect(page.getByTestId('tab-strings-chip')).toHaveText('4 弦：低音 G');
    await page.getByTestId('tab-strings-chip').click();
    await expect(page.getByTestId('prepare-card')).toBeVisible();
    await page.getByTestId('ukulele-strings-high-g').click();
    await expect(page.getByTestId('ukulele-strings-high-g')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.fretboard')).not.toHaveAttribute('data-tuning', 'low-g');
    await expect(page.locator('.tab-lane')).not.toHaveAttribute('data-tuning', 'low-g');
    await expect(string4(page)).toHaveText('G4');
    await expect(page.locator('.fretboard-cell.target[aria-label="G3弦 空弦"]')).toHaveCount(0);
    await expect(page.locator('.fretboard-cell.target').first()).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('yt2midi.tuning'))).toBe('ukulele-standard');
    await shot(page, 'lowg-tab-high');

    // 調音器打開時也是同一個選擇
    await page.goto('/tuner');
    await expect(page.getByRole('radio', { name: /烏克麗麗・標準/ })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('radio', { name: /烏克麗麗・低音 G/ }).click();
    await page.goto('/tab?demo=1');
    await expect(page.getByTestId('ukulele-strings-low-g')).toHaveAttribute('aria-pressed', 'true');
    await expect(string4(page)).toHaveText('G3');
  });

  test('沒選過（或調音器是吉他）：烏克麗麗用高音 G', async ({ page }) => {
    await setup(page, 'guitar-standard');
    await page.goto('/tab?demo=1');
    await expect(page.locator('.song-stage .count')).toHaveText(/歡樂頌/);
    await expect(page.getByTestId('ukulele-strings-high-g')).toHaveAttribute('aria-pressed', 'true');
    await expect(string4(page)).toHaveText('G4');
  });

  test('調音器選低音 G 之後換成吉他：烏克麗麗練習仍是低音 G', async ({ page }) => {
    await setup(page, null);
    await page.goto('/tuner');
    await page.getByRole('radio', { name: /烏克麗麗・低音 G/ }).click();
    await expect(page.getByRole('radio', { name: /烏克麗麗・低音 G/ })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('radio', { name: /吉他/ }).click();
    await expect(page.getByRole('radio', { name: /吉他/ })).toHaveAttribute('aria-checked', 'true');
    expect(await page.evaluate(() => localStorage.getItem('yt2midi.tuning'))).toBe('guitar-standard');
    await page.goto('/tab?demo=1');
    await expect(page.locator('.song-stage .count')).toHaveText(/歡樂頌/);
    await expect(page.getByTestId('ukulele-strings-low-g')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.fretboard')).toHaveAttribute('data-tuning', 'low-g');
    await expect(string4(page)).toHaveText('G3');
  });

  test('調音器是吉他時在 /tab 切回高音 G：只改烏克麗麗，調音器仍是吉他', async ({ page }) => {
    await setup(page, 'guitar-standard');
    await page.addInitScript(() => {
      if (sessionStorage.getItem('e2e-uke') !== '1') {
        sessionStorage.setItem('e2e-uke', '1');
        localStorage.setItem('yt2midi.ukuleleStrings', 'low-g');
      }
    });
    await page.goto('/tab?demo=1');
    await expect(page.locator('.song-stage .count')).toHaveText(/歡樂頌/);
    await expect(page.getByTestId('ukulele-strings-low-g')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('ukulele-strings-high-g').click();
    await expect(page.getByTestId('ukulele-strings-high-g')).toHaveAttribute('aria-pressed', 'true');
    await expect(string4(page)).toHaveText('G4');
    expect(await page.evaluate(() => localStorage.getItem('yt2midi.ukuleleStrings'))).toBe('high-g');
    expect(await page.evaluate(() => localStorage.getItem('yt2midi.tuning'))).toBe('guitar-standard');
    await page.goto('/tuner');
    // 烏克麗麗模式打開調音器：先選烏克麗麗的弦；存著的吉他定弦不會被蓋掉
    await expect(page.getByRole('radio', { name: /烏克麗麗・標準/ })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('radio', { name: /吉他/ })).toHaveAttribute('aria-checked', 'false');
    expect(await page.evaluate(() => localStorage.getItem('yt2midi.tuning'))).toBe('guitar-standard');
  });

  test('TAB 檔寫了低音 G：照檔案，切換停用並說明原因', async ({ page }) => {
    await setup(page, null);
    await page.goto('/tab');
    await page.getByTestId('tab-file-input').setInputFiles({ name: 'lowg.musicxml', mimeType: 'application/xml', buffer: Buffer.from(LOW_G_XML) });
    await expect(page.locator('.song-stage .count')).toHaveText('低音 G 練習');
    await expect(page.locator('.tab-strings .tab-note')).toContainText('這個檔案寫的是低音 G 烏克麗麗');
    await expect(page.getByTestId('ukulele-strings-low-g')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('ukulele-strings-low-g')).toBeDisabled();
    await expect(page.locator('.fingering-source')).toHaveText(/照檔案/);
    await expect(page.locator('.fretboard')).toHaveAttribute('data-tuning', 'low-g');
    await expect(page.locator('.fretboard-cell.target')).toHaveAttribute('aria-label', 'G3弦 空弦');
    // 使用者的設定沒有被改
    expect(await page.evaluate(() => localStorage.getItem('yt2midi.tuning'))).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem('yt2midi.ukuleleStrings'))).toBeNull();
    await shot(page, 'lowg-tab-file');
  });
});
