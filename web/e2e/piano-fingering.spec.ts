/**
 * 鋼琴的建議指法：試聽列「指法」預設關；打開後瀑布的音符上標手指（琥珀色圓底的數字），
 * 跟彈的「等你彈」在音名後面標手指，重新整理後保留。移調後跟著重算（升半音後 C♯4 不用姆指）。
 * 跟音名一起開也都畫得出來。一律無視窗；/api 用 page.route 擋掉。console.error / pageerror 一律判失敗（piano-helpers.ts）。
 */
import { expect, test, midiFixture, mockPianoApi, startAsPiano, TWO_HANDS } from './piano-helpers';
import type { Page } from '@playwright/test';

const fingerButton = (page: Page) => page.getByRole('button', { name: '指法', exact: true });
const bar = (page: Page) => page.getByRole('group', { name: '跟彈練習' });
const key = (page: Page, pitch: number) =>
  page.getByRole('group', { name: /鋼琴鍵盤/ }).getByRole('button', { name: new RegExp(`^MIDI ${pitch}(\\D|$)`) });

/**
 * 數瀑布貼了幾次指法數字：指法 atlas 是用 fillText 畫單一個 1–5 的那張離屏 canvas
 * （音名、時間刻度都不是單一個數字），瀑布從那張 canvas drawImage 就算一次。也記下畫過的字。
 */
function recordFingerDraws() {
  const w = window as unknown as { __fingerDraws: number; __texts: Set<string> };
  w.__fingerDraws = 0;
  w.__texts = new Set();
  const atlases = new WeakSet<object>();
  const P = CanvasRenderingContext2D.prototype;
  const fillText = P.fillText;
  P.fillText = function (this: CanvasRenderingContext2D, text: string, ...rest: [number, number, number?]) {
    w.__texts.add(text);
    if (/^[1-5]$/.test(text)) atlases.add(this.canvas);
    return fillText.call(this, text, ...rest);
  };
  const drawImage = P.drawImage as (...a: unknown[]) => void;
  (P as unknown as { drawImage: unknown }).drawImage = function (this: CanvasRenderingContext2D, ...a: unknown[]) {
    if (atlases.has(a[0] as object) && this.canvas.parentElement?.classList.contains('fall')) w.__fingerDraws++;
    return drawImage.apply(this, a);
  };
}
const fingerDraws = (page: Page) => page.evaluate(() => (window as unknown as { __fingerDraws: number }).__fingerDraws);
const drawnTexts = (page: Page) => page.evaluate(() => [...(window as unknown as { __texts: Set<string> }).__texts]);

async function openFixture(page: Page) {
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.addInitScript(recordFingerDraws);
  await page.goto('/midi');
  await expect(page.locator('.song-stage .midi-info .count')).toContainText('歡樂頌');
  await page.getByRole('button', { name: '換一首' }).click();
  await page.locator('#midi-panel-file input[type=file]').first().setInputFiles({ name: TWO_HANDS.name, mimeType: 'audio/midi', buffer: midiFixture() });
  await expect(page.locator('.song-stage .midi-info .count')).toHaveText(TWO_HANDS.title);
}

async function practiceRight(page: Page) {
  await page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('右手').check();
  await page.getByRole('button', { name: '🎯 跟彈練習' }).click();
  await expect(bar(page)).toContainText('1 / 4 組');
}

const hint = (page: Page) => bar(page).locator('.practice-hint');

test.describe('桌機', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('指法：預設關；打開後瀑布標手指、「等你彈」標手指；重新整理後保留，關掉就不標', async ({ page }) => {
    await openFixture(page);
    await expect(fingerButton(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(fingerButton(page)).toHaveAttribute('title', /程式推算的建議指法/);
    // 停在開頭（C3 + C4 落在琴鍵上）重畫幾次也不會貼指法
    await page.getByRole('slider', { name: '播放位置' }).fill('0.2');
    await page.getByRole('slider', { name: '播放位置' }).fill('0');
    expect(await fingerDraws(page)).toBe(0);

    await fingerButton(page).click();
    await expect(fingerButton(page)).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => localStorage.getItem('yt2midi.pianoFingering'))).toBe('on');
    await expect.poll(() => fingerDraws(page)).toBeGreaterThan(0);

    // 跟彈右手：C4 D4 E4 G4 = 1 2 3 5
    await practiceRight(page);
    for (const [pitch, text] of [
      [60, 'C4（1）'],
      [62, 'D4（2）'],
      [64, 'E4（3）'],
      [67, 'G4（5）'],
    ] as const) {
      await expect(hint(page)).toContainText(`等你彈：${text}`, { timeout: 10_000 });
      await key(page, pitch).click();
    }
    await expect(page.locator('.practice-result')).toBeVisible();

    // 重新整理：還是開著
    await page.reload();
    await expect(page.locator('.song-stage .midi-info .count')).toHaveText(TWO_HANDS.title);
    await expect(fingerButton(page)).toHaveAttribute('aria-pressed', 'true');

    // 關掉：「等你彈」只剩音名
    await fingerButton(page).click();
    await expect(fingerButton(page)).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => localStorage.getItem('yt2midi.pianoFingering'))).toBe('off');
    await practiceRight(page);
    await expect(hint(page)).toContainText('等你彈：C4', { timeout: 10_000 });
    await expect(hint(page)).not.toContainText('（1）');
  });

  test('移調後重算：升半音後右手 C♯4 D♯4 F4 G♯4 = 2 3 1 3，姆指不放黑鍵', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('yt2midi.pianoFingering', 'on'));
    await openFixture(page);
    await expect(fingerButton(page)).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: '升一個半音' }).click();
    await expect(page.locator('.semi-value')).toHaveText('+1');
    await practiceRight(page);
    for (const [pitch, text] of [
      [61, 'C♯4（2）'],
      [63, 'E♭4（3）'],
      [65, 'F4（1）'],
      [68, 'A♭4（3）'],
    ] as const) {
      await expect(hint(page)).toContainText(`等你彈：${text}`, { timeout: 10_000 });
      await key(page, pitch).click();
    }
  });

  test('跟音名一起開：音名和指法數字都畫在瀑布上', async ({ page }) => {
    await openFixture(page);
    await page.getByRole('group', { name: '音名', exact: true }).getByRole('button', { name: '字母（C D E）' }).click();
    await fingerButton(page).click();
    // 10 秒時 G4 長音（1.5 秒起按 20 秒）落在琴鍵上，音符夠長放得下兩個
    await page.getByRole('slider', { name: '播放位置' }).fill('10');
    await expect.poll(() => drawnTexts(page)).toContain('G');
    await expect.poll(() => fingerDraws(page)).toBeGreaterThan(0);
    // 指法 atlas 一次畫好五根手指
    expect(await drawnTexts(page)).toEqual(expect.arrayContaining(['1', '2', '3', '4', '5']));
  });
});

test.describe('五線譜', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('指法打開後五線譜也標手指：右手在高音譜上方、左手在低音譜下方，關掉就不標', async ({ page }) => {
    await openFixture(page);
    await page.getByRole('group', { name: '顯示方式（可以多選）' }).getByLabel('五線譜').check();
    await expect(page.locator('.staff-svg svg').first()).toBeVisible();
    const digits = page.locator('.staff-svg .vf-staff-finger text');
    await expect(digits).toHaveCount(0);

    await fingerButton(page).click();
    // 右手 C4 D4 E4 G4 = 1 2 3 5（跟「等你彈」同一份），左手每個音也各有一個
    await expect.poll(() => digits.count()).toBe(TWO_HANDS.notes);
    const all = await digits.allTextContents();
    expect(all.slice().sort()).toEqual(expect.arrayContaining(['1', '2', '3', '5']));
    // 數字放在音符自己的 <g> 裡，正在響、彈過的音變色時一起變
    expect(await page.locator('.staff-svg .vf-stavenote .vf-staff-finger').count()).toBe(TWO_HANDS.notes);
    // 高音譜的數字在第一條譜線上面，低音譜的在最後一條譜線下面
    const lines = await page.locator('.staff-lines > div').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
    const ys = await digits.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2));
    expect(ys.filter((y) => y < lines[0]).length + ys.filter((y) => y > lines[9]).length).toBe(TWO_HANDS.notes);
    expect(ys.some((y) => y < lines[0])).toBe(true);
    expect(ys.some((y) => y > lines[9])).toBe(true);

    await fingerButton(page).click();
    await expect(digits).toHaveCount(0);
  });
});

test.describe('手機', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('鍵盤 720 px 寬：指法開關在、瀑布也標得出來', async ({ page }) => {
    await openFixture(page);
    await fingerButton(page).click();
    await expect(fingerButton(page)).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('slider', { name: '播放位置' }).fill('10');
    await expect.poll(() => fingerDraws(page)).toBeGreaterThan(0);
  });
});
