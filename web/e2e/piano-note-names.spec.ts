/**
 * 鋼琴模式的音名：試聽列「音名」關（預設）／字母／唱名，琴鍵與瀑布上標音名，重新整理後保留。
 * - 移調後標的是實際要按的鍵（琴鍵亮起的鍵、瀑布音符上的字都跟著移）。
 * - 跟電腦鍵盤提示並存不重疊；手機（鍵盤 720 px 寬）只標白鍵，唱名只標 Do。
 * 一律無視窗；/api 用 page.route 擋掉。console.error / pageerror 一律判失敗（piano-helpers.ts）。
 */
import { expect, test, midiFixture, mockPianoApi, startAsPiano, TWO_HANDS } from './piano-helpers';
import type { Locator, Page } from '@playwright/test';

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
