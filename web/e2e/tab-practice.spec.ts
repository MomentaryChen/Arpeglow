/**
 * TAB 指彈（/tab）。一律無視窗。
 * 開一份手寫的 MusicXML TAB：指板亮的是檔案寫的位置（C4 在 3 弦 5 品，程式自己會找 2 弦 1 品）；
 * 開 MIDI 檔：標示「指法由程式推算」。設定 TAB_SHOTS=<資料夾> 會順便存截圖。
 */
import { expect, test, type Page } from '@playwright/test';
import ToneMidi from '@tonejs/midi';

const SHOTS = process.env.TAB_SHOTS;

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

async function setup(page: Page, instrument = 'guitar') {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.addInitScript((inst) => {
    if (!sessionStorage.getItem('e2e-init')) {
      sessionStorage.setItem('e2e-init', '1');
      localStorage.setItem('yt2midi.instrument', inst);
      // 這裡看的是指板上的弦、品和手指：先把指板打開（有 TAB 捲軸時預設收起來）
      localStorage.setItem('yt2midi.showFretboard', '1');
    }
  }, instrument);
}

const TUNING = [
  ['E', 2],
  ['A', 2],
  ['D', 3],
  ['G', 3],
  ['B', 3],
  ['E', 4],
]
  .map(([s, o], i) => `<staff-tuning line="${i + 1}"><tuning-step>${s}</tuning-step><tuning-octave>${o}</tuning-octave></staff-tuning>`)
  .join('');

const tabNote = (step: string, oct: number, string: number, fret: number, finger = '') =>
  `<note><pitch><step>${step}</step><octave>${oct}</octave></pitch><duration>1</duration><type>quarter</type><notations><technical><string>${string}</string><fret>${fret}</fret>${finger}</technical></notations></note>`;

const MUSICXML = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0"><work><work-title>小練習</work-title></work>
<part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list>
<part id="P1"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time>
<clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>6</staff-lines>${TUNING}</staff-details></attributes>
<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>60</per-minute></metronome></direction-type><sound tempo="60"/></direction>
${tabNote('C', 4, 3, 5, '<fingering>2</fingering>')}${tabNote('D', 4, 3, 7)}${tabNote('E', 4, 2, 5)}${tabNote('C', 3, 5, 3)}
</measure></part></score-partwise>`;

function midiBytes(): Buffer {
  const midi = new ToneMidi.Midi();
  const track = midi.addTrack();
  track.addNote({ midi: 60, time: 0, duration: 1 });
  track.addNote({ midi: 64, time: 1, duration: 1 });
  return Buffer.from(midi.toArray());
}

async function openFile(page: Page, name: string, mimeType: string, buffer: Buffer) {
  await page.getByTestId('tab-file-input').setInputFiles({ name, mimeType, buffer });
}

/** 畫面上的 MIDI 只能是檔案類型（「MIDI 檔」） */
async function expectMidiOnlyAsFileType(page: Page) {
  const text = await page.locator('main, .app, body').first().innerText();
  expect(text.replaceAll('MIDI 檔', '')).not.toContain('MIDI');
}

test.describe('TAB 指彈', () => {
  test('練習頁有 TAB 指彈的入口', async ({ page }) => {
    await setup(page);
    await page.goto('/chords');
    await page.getByTestId('practice-path-tab').getByRole('link', { name: '先玩示範曲' }).click();
    await expect(page).toHaveURL(/\/tab\?demo=1$/);
    await expect(page.getByRole('heading', { level: 1, name: 'TAB 指彈' })).toBeVisible();
    await expect(page.locator('.song-stage .count')).toHaveText(/歡樂頌/);
    await page.goto('/chords');
    await expect(page.getByRole('link', { name: '先玩示範曲' })).toHaveAttribute('href', '/tab?demo=1');
    await expect(page.getByRole('link', { name: '開自己的譜' })).toHaveAttribute('href', '/tab');
  });

  test('MusicXML TAB：TAB 與指板照檔案的弦、品和手指', async ({ page }) => {
    await setup(page);
    await page.goto('/tab');
    await expect(page.getByText('請只開你有權使用的檔案')).toBeVisible();
    await expectMidiOnlyAsFileType(page);
    await shot(page, '01-empty');

    await openFile(page, 'practice.musicxml', 'application/xml', Buffer.from(MUSICXML));
    await expect(page.locator('.song-stage .count')).toHaveText('小練習');
    await expect(page.locator('.fingering-source')).toHaveText('弦、品和手指照檔案');
    await expect(page.locator('.tab-fingers-hint')).toContainText('檔案有寫左手手指');
    // 第一個音 C4：檔案寫 3 弦（G3）5 品；程式自己找會是 2 弦（B3）1 品
    await expect(page.locator('.fretboard-cell.target')).toHaveCount(1);
    await expect(page.locator('.fretboard-cell.target')).toHaveAttribute('aria-label', 'G3弦 5品');
    // 手指照檔案的 <fingering>2</fingering>（程式自己推算是 3，見下一個測試）
    await expect(page.locator('.fretboard-cell.target .fret-finger')).toHaveText('2');
    await expect(page.locator('.fretboard-cell.target')).toHaveAttribute('title', /中指（檔案寫的）/);
    await expect(page.locator('.fretboard-cell.next')).toHaveAttribute('aria-label', 'G3弦 7品');
    await expect(page.locator('.tab-lane, canvas').first()).toBeVisible();
    // 跟彈練習的提示也用檔案的位置
    await page.getByTestId(/^(prepare-start|tab-start)$/).click();
    await expect(page.locator('.practice-hint')).toContainText('G3弦 5品', { timeout: 10_000 });
    await expectMidiOnlyAsFileType(page);
    await shot(page, '02-musicxml');

    // 網址記住這個檔案（?file=<id>，跟「最近看過」的連結一樣）：重新整理直接打開
    await expect(page).toHaveURL(/\/tab\?file=/);
    await page.reload();
    await expect(page.locator('.song-stage .count')).toHaveText('小練習', { timeout: 20_000 });
    // 最近開過的檔案：重新整理之後還在「換一首」選單裡，換到別首再換回來
    await page.getByTestId('change-song').click();
    await page.getByRole('dialog', { name: '換一首' }).getByRole('button', { name: /歡樂頌/ }).click();
    await expect(page.locator('.song-stage .count')).toHaveText(/歡樂頌/);
    await page.getByTestId('change-song').click();
    await page.getByRole('dialog', { name: '換一首' }).getByRole('button', { name: /^practice/ }).click();
    await expect(page.locator('.fretboard-cell.target')).toHaveAttribute('aria-label', 'G3弦 5品');
  });

  test('MusicXML TAB 沒寫手指：弦與品照檔案，手指由程式推算', async ({ page }) => {
    await setup(page);
    await page.goto('/tab');
    await openFile(page, 'nofingers.musicxml', 'application/xml', Buffer.from(MUSICXML.replace('<fingering>2</fingering>', '')));
    await expect(page.locator('.fingering-source')).toHaveText('弦與品照檔案，手指由程式推算');
    await expect(page.locator('.tab-fingers-hint')).toHaveCount(0);
    await expect(page.locator('.fretboard-cell.target')).toHaveAttribute('aria-label', 'G3弦 5品');
    // 程式推算：第 3 把位（C3 在 3 品），5 品用無名指
    await expect(page.locator('.fretboard-cell.target .fret-finger')).toHaveText('3');
    await expect(page.locator('.fretboard-cell.target')).toHaveAttribute('title', /無名指（程式推算）/);
  });

  test('MIDI 檔：指法由程式推算', async ({ page }) => {
    await setup(page);
    await page.goto('/tab');
    await openFile(page, 'melody.mid', 'audio/midi', midiBytes());
    await expect(page.locator('.fingering-source')).toHaveText('指法由程式推算');
    await expect(page.locator('.fretboard-cell.target')).toHaveAttribute('aria-label', 'B3弦 1品');
    await expectMidiOnlyAsFileType(page);
    await shot(page, '03-midi');
  });

  test('烏克麗麗模式開吉他譜：說明原因，改用程式推算', async ({ page }) => {
    await setup(page, 'ukulele');
    await page.goto('/tab');
    await openFile(page, 'practice.musicxml', 'application/xml', Buffer.from(MUSICXML));
    await expect(page.getByRole('note')).toContainText('這一軌是吉他譜，你目前選的是烏克麗麗');
    await expect(page.locator('.fingering-source')).toHaveText('指法由程式推算');
  });

  test('360px 寬：不會橫向捲動', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await setup(page);
    await page.goto('/tab');
    await openFile(page, 'practice.musicxml', 'application/xml', Buffer.from(MUSICXML));
    await expect(page.locator('.fretboard-cell.target')).toHaveAttribute('aria-label', 'G3弦 5品');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await shot(page, '04-360px');
  });
});
