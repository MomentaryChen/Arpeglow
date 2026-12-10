/**
 * 鋼琴模式的音名：試聽列「音名」關（預設）／字母／唱名，琴鍵與瀑布上標音名，重新整理後保留。
 * - 移調後標的是實際要按的鍵（琴鍵亮起的鍵、瀑布音符上的字都跟著移）。
 * - 跟電腦鍵盤提示並存不重疊；手機（鍵盤 720 px 寬）只標白鍵，唱名只標 Do。
 * 一律無視窗；/api 用 page.route 擋掉。console.error / pageerror 一律判失敗（piano-helpers.ts）。
 */
import { expect, test, midiFixture, mockPianoApi, startAsPiano, TWO_HANDS } from './piano-helpers';
import type { Locator, Page } from '@playwright/test';
import tonejs from '@tonejs/midi';

const { Midi } = tonejs;

const keyboard = (page: Page) => page.getByRole('group', { name: /鋼琴鍵盤/ });
const key = (page: Page, pitch: number) => keyboard(page).getByRole('button', { name: new RegExp(`^MIDI ${pitch}(\\D|$)`) });
const names = (page: Page) => page.getByRole('group', { name: '音名', exact: true });

/** 瀑布畫的字（音名 sprite 用 fillText 畫在離屏 canvas 上）都記下來 */
function recordFillText() {
  const w = window as unknown as { __texts: Set<string> };
  w.__texts = new Set();
  const P = CanvasRenderingContext2D.prototype;
  const orig = P.fillText;
  P.fillText = function (this: CanvasRenderingContext2D, text: string, ...rest: [number, number, number?]) {
    w.__texts.add(text);
    return orig.call(this, text, ...rest);
  };
}
const drawnTexts = (page: Page) => page.evaluate(() => [...(window as unknown as { __texts: Set<string> }).__texts]);

async function openFixture(page: Page) {
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.goto('/midi');
  await expect(page.locator('.song-stage .midi-info .count')).toContainText('歡樂頌');
  await page.getByRole('button', { name: '換一首' }).click();
  await page.locator('#midi-panel-file input[type=file]').first().setInputFiles({ name: TWO_HANDS.name, mimeType: 'audio/midi', buffer: midiFixture() });
  await expect(page.locator('.song-stage .midi-info .count')).toHaveText(TWO_HANDS.title);
}

function overlaps(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

async function box(l: Locator) {
  const b = await l.boundingBox();
  expect(b).not.toBeNull();
  return b!;
}

test.describe('桌機', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('音名：預設關；字母、唱名都標在琴鍵上，跟電腦鍵盤提示不重疊；關掉就消失；重新整理後保留', async ({ page }) => {
    await openFixture(page);
    // 預設關：琴鍵跟以前一樣，只有 C 標八度
    await expect(names(page).getByRole('button', { name: '不標音名' })).toHaveAttribute('aria-pressed', 'true');
    await expect(keyboard(page).locator('.kbd-name')).toHaveCount(0);
    await expect(key(page, 60)).toHaveText(/C4/);
    await expect(key(page, 60)).toHaveAccessibleName('MIDI 60，電腦鍵盤 A');
    // 桌機的鍵盤夠寬，黑鍵也標
    expect((await box(keyboard(page))).width).toBeGreaterThanOrEqual(1040);

    await names(page).getByRole('button', { name: '字母（C D E）' }).click();
    await expect(names(page).getByRole('button', { name: '字母（C D E）' })).toHaveAttribute('aria-pressed', 'true');
    await expect(key(page, 60).locator('.kbd-name')).toHaveText('C4');
    await expect(key(page, 62).locator('.kbd-name')).toHaveText('D');
    await expect(key(page, 61).locator('.kbd-name')).toBeVisible();
    await expect(key(page, 61).locator('.kbd-name')).toHaveText('C♯');
    await expect(key(page, 60)).toHaveAccessibleName('MIDI 60，C4，電腦鍵盤 A');
    // 電腦鍵盤提示（A、W）和音名都在、不重疊，也都在鍵裡面
    for (const p of [60, 61]) {
      const hint = await box(key(page, p).locator('.kbd-hint'));
      const name = await box(key(page, p).locator('.kbd-name'));
      const k = await box(key(page, p));
      expect(overlaps(hint, name), `MIDI ${p} 的提示和音名重疊`).toBe(false);
      expect(name.x).toBeGreaterThanOrEqual(k.x - 0.5);
      expect(name.x + name.width).toBeLessThanOrEqual(k.x + k.width + 0.5);
    }

    await names(page).getByRole('button', { name: '唱名（Do Re Mi）' }).click();
    await expect(key(page, 60).locator('.kbd-name')).toHaveText('Do4');
    await expect(key(page, 67).locator('.kbd-name')).toHaveText('Sol');
    await expect(key(page, 71).locator('.kbd-name')).toHaveText('Si');
    // 黑鍵的唱名（最寬的是 Sol♯）也放得進黑鍵
    for (const [p, text] of [[66, 'Fa♯'], [68, 'Sol♯']] as const) {
      await expect(key(page, p).locator('.kbd-name')).toHaveText(text);
      const name = await box(key(page, p).locator('.kbd-name'));
      const k = await box(key(page, p));
      expect(name.x, `MIDI ${p} 的音名超出黑鍵`).toBeGreaterThanOrEqual(k.x - 0.5);
      expect(name.x + name.width, `MIDI ${p} 的音名超出黑鍵`).toBeLessThanOrEqual(k.x + k.width + 0.5);
    }
    expect(await page.evaluate(() => localStorage.getItem('yt2midi.noteNames'))).toBe('solfege');

    // 重新整理：還是唱名
    await page.reload();
    await expect(page.locator('.song-stage .midi-info .count')).toHaveText(TWO_HANDS.title);
    await expect(names(page).getByRole('button', { name: '唱名（Do Re Mi）' })).toHaveAttribute('aria-pressed', 'true');
    await expect(key(page, 64).locator('.kbd-name')).toHaveText('Mi');

    // 關掉：音名消失，C 的八度標回來
    await names(page).getByRole('button', { name: '不標音名' }).click();
    await expect(keyboard(page).locator('.kbd-name')).toHaveCount(0);
    await expect(key(page, 60)).toHaveText(/C4/);
    await page.reload();
    await expect(page.locator('.song-stage .midi-info .count')).toHaveText(TWO_HANDS.title);
    await expect(keyboard(page).locator('.kbd-name')).toHaveCount(0);
  });

  test('移調後標的是實際要按的鍵：琴鍵亮起的鍵、瀑布音符上的字都跟著移', async ({ page }) => {
    await page.addInitScript(recordFillText);
    await openFixture(page);
    await names(page).getByRole('button', { name: '字母（C D E）' }).click();
    // 10 秒時只有 G4（1.5 秒起按 20 秒）在響
    await page.getByRole('slider', { name: '播放位置' }).fill('10');
    const lit = keyboard(page).locator('button.on');
    await expect(lit).toHaveCount(1);
    await expect(lit).toHaveAccessibleName(/^MIDI 67，G4/);
    await expect(lit.locator('.kbd-name')).toHaveText('G');
    // 瀑布：G4 的音符上畫了「G」；檔案裡全是白鍵的音，還沒有出現過升記號
    await expect.poll(() => drawnTexts(page)).toContain('G');
    expect((await drawnTexts(page)).filter((t) => t.includes('♯') || t.includes('♭'))).toEqual([]);

    // 升一個半音：要按的是 G♯4 那個黑鍵（曲子音太少猜不出調，用升記號）
    await page.getByRole('button', { name: '升一個半音' }).click();
    await expect(page.locator('.semi-value')).toHaveText('+1');
    await expect(lit).toHaveCount(1);
    await expect(lit).toHaveAccessibleName(/^MIDI 68，G♯4/);
    await expect(lit.locator('.kbd-name')).toHaveText('G♯');
    await expect.poll(() => drawnTexts(page)).toContain('G♯');

    // 降回去再降兩個半音：F4
    await page.getByRole('button', { name: '降一個半音' }).click();
    await page.getByRole('button', { name: '降一個半音' }).click();
    await page.getByRole('button', { name: '降一個半音' }).click();
    await expect(page.locator('.semi-value')).toHaveText('-2');
    await expect(lit).toHaveAccessibleName(/^MIDI 65，F4/);
    await expect(lit.locator('.kbd-name')).toHaveText('F');
  });
});

/** F 大調（調號一個降記號）的小曲：B♭4 從 1.5 秒按到 21.5 秒 */
function fMajorFixture(): Buffer {
  const midi = new Midi();
  midi.header.setTempo(120);
  midi.header.name = 'f-major';
  midi.header.keySignatures.push({ key: 'F', scale: 'major', ticks: 0 });
  const right = midi.addTrack();
  for (const [p, time, duration] of [
    [65, 0, 0.45],
    [67, 0.5, 0.45],
    [69, 1, 0.45],
    [70, 1.5, 20],
  ]) right.addNote({ midi: p, time, duration, velocity: 0.8 });
  midi.addTrack().addNote({ midi: 53, time: 0, duration: 1.4, velocity: 0.7 });
  // @tonejs/midi 寫調號時把升降記號數算錯（索引 + 7），直接改 meta 事件（FF 59 02 sf mi）的 sf：-1 = 一個降記號
  const buf = Buffer.from(midi.toArray());
  const at = buf.indexOf(Buffer.from([0xff, 0x59, 0x02]));
  expect(at).toBeGreaterThan(0);
  buf[at + 3] = 0xff;
  buf[at + 4] = 0;
  return buf;
}

test.describe('調號跟著移調', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('移調後五線譜、全譜（MusicXML）的調號跟琴鍵音名的升降一致', async ({ page }) => {
    await mockPianoApi(page);
    await startAsPiano(page);
    await page.goto('/midi');
    await expect(page.locator('.song-stage .midi-info .count')).toContainText('歡樂頌');
    await page.getByRole('button', { name: '換一首' }).click();
    await page.locator('#midi-panel-file input[type=file]').first().setInputFiles({ name: 'f-major.mid', mimeType: 'audio/midi', buffer: fMajorFixture() });
    await expect(page.locator('.song-stage .midi-info .count')).toHaveText('f-major');
    await names(page).getByRole('button', { name: '字母（C D E）' }).click();
    await page.getByRole('group', { name: '顯示方式（可以多選）' }).getByLabel('五線譜').check();
    const staff = page.locator('.roll.staff');
    await expect(page.locator('.staff-svg svg').first()).toBeVisible();
    await page.getByRole('slider', { name: '播放位置' }).fill('10');
    const lit = keyboard(page).locator('button.on');

    // 左側譜號區（譜號 + 調號 + 拍號）的寬度：調號記號越多越寬，用來確認真的重畫了調號
    const clefW = () => page.locator('.staff-clefs svg').evaluate((el) => el.getBoundingClientRect().width);

    // 檔案的調：F 大調（一個降記號），B♭ 寫成降記號
    await expect(staff).toHaveAttribute('data-fifths', '-1');
    await expect.poll(clefW).toBeGreaterThan(0);
    const oneFlat = await clefW();
    await expect(lit).toHaveAccessibleName(/^MIDI 70，B♭4/);
    await expect(key(page, 61).locator('.kbd-name')).toHaveText('D♭');

    // 升一個半音：F♯ 大調（六個升記號，不寫成 G♭ 的六個降記號），黑鍵寫升記號
    const up = page.getByRole('button', { name: '升一個半音' });
    await up.click();
    await expect(page.locator('.semi-value')).toHaveText('+1');
    await expect(staff).toHaveAttribute('data-fifths', '6');
    await expect.poll(clefW).toBeGreaterThan(oneFlat + 20);
    await expect(key(page, 70).locator('.kbd-name')).toHaveText('A♯');
    await expect(key(page, 61).locator('.kbd-name')).toHaveText('C♯');

    // 再升兩個：A♭ 大調（四個降記號），亮著的 D♭5、譜上也是降記號
    await up.click();
    await up.click();
    await expect(page.locator('.semi-value')).toHaveText('+3');
    await expect(staff).toHaveAttribute('data-fifths', '-4');
    await expect(lit).toHaveAccessibleName(/^MIDI 73，D♭5/);

    // 全譜與下載的 MusicXML 用同一個調號
    await page.getByRole('button', { name: '🎼 全譜' }).click();
    const score = page.getByRole('dialog', { name: '全譜' });
    await expect(score).toBeVisible();
    const download = page.waitForEvent('download');
    await score.getByRole('button', { name: '下載 MusicXML' }).click();
    const xml = await (await download).createReadStream().then(async (st) => {
      const chunks: Buffer[] = [];
      for await (const c of st) chunks.push(c as Buffer);
      return Buffer.concat(chunks).toString('utf8');
    });
    expect(xml).toContain('<fifths>-4</fifths>');
    // D♭5 寫成 D 降（不是 C 升）
    expect(xml).toMatch(/<step>D<\/step>\s*<alter>-1<\/alter>\s*<octave>5<\/octave>/);
  });
});

test.describe('手機', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('鍵盤 720 px 寬：字母只標白鍵，唱名只標 Do；字都在鍵裡面', async ({ page }) => {
    await openFixture(page);
    await names(page).getByRole('button', { name: '字母（C D E）' }).click();
    await expect(key(page, 62).locator('.kbd-name')).toBeVisible();
    await expect(key(page, 62).locator('.kbd-name')).toHaveText('D');
    await expect(key(page, 61).locator('.kbd-name')).toBeHidden();
    for (const p of [60, 64, 67]) {
      const name = await box(key(page, p).locator('.kbd-name'));
      const k = await box(key(page, p));
      expect(name.width, `MIDI ${p} 的音名比鍵寬`).toBeLessThanOrEqual(k.width + 0.5);
    }

    await names(page).getByRole('button', { name: '唱名（Do Re Mi）' }).click();
    await expect(key(page, 62).locator('.kbd-name')).toBeHidden();
    await expect(key(page, 60).locator('.kbd-name')).toBeVisible();
    await expect(key(page, 60).locator('.kbd-name')).toHaveText('Do4');
    const name = await box(key(page, 60).locator('.kbd-name'));
    const k = await box(key(page, 60));
    expect(name.width).toBeLessThanOrEqual(k.width + 0.5);
  });
});
