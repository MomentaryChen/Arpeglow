/**
 * 整頁練習的版面：譜佔大半個畫面、鍵盤縮成一條，其他控制收進暫停選單和設定。
 * 用內建的示範曲（歡樂頌）。一律無視窗；console.error / pageerror 一律判失敗。
 * 截圖：設 FOCUS_SHOTS=資料夾 才存（深色、淺色，1440×900 與 844×390），不放進 repo。
 */
import type { Page } from '@playwright/test';
import tonejs from '@tonejs/midi';
import {
  closeSettings,
  expect,
  learnButton,
  leavePractice,
  mockPianoApi,
  openSettings,
  pauseMenu,
  pausePractice,
  practiceStage,
  resumePractice,
  startAsPiano,
  test,
} from './piano-helpers';

const { Midi } = tonejs;

/** 同 piano-practice-loop.spec.ts：480 BPM，右手 C4 D4 E4 F4 | G4 A4 B4 C5，分成兩段 */
function sectionsFixture(): Buffer {
  const midi = new Midi();
  midi.header.setTempo(480);
  midi.header.name = 'two-sections';
  const right = midi.addTrack();
  [60, 62, 64, 65, 67, 69, 71, 72].forEach((p, i) => right.addNote({ midi: p, time: i * 0.5, duration: 0.45, velocity: 0.8 }));
  const left = midi.addTrack();
  left.addNote({ midi: 48, time: 0, duration: 0.9, velocity: 0.7 });
  left.addNote({ midi: 48, time: 2, duration: 0.9, velocity: 0.7 });
  return Buffer.from(midi.toArray());
}

const SHOTS = process.env.FOCUS_SHOTS;

async function openFocus(page: Page, theme?: 'dark' | 'light') {
  await mockPianoApi(page);
  await startAsPiano(page);
  if (theme) await page.addInitScript((t) => localStorage.setItem('yt2midi.theme', t), theme);
  await page.goto('/midi');
  await expect(page.getByTestId('continue-song')).toContainText('歡樂頌');
  await page.getByTestId('continue-song').click();
  await learnButton(page).click();
  const top = page.getByTestId('practice-stage');
  await expect(top).toContainText(/1 \/ \d+ 組/);
  // 五線譜延後載入、排好、放大之後才量
  await expect(page.locator('.focus-staff .staff-svg svg')).toBeVisible();
  await expect(page.locator('.practice-caption')).toContainText('等你彈', { timeout: 10_000 });
  return top;
}

/** 元件在畫面上的範圍（px） */
const box = async (page: Page, selector: string) => {
  const b = await page.locator(selector).first().boundingBox();
  expect(b, selector).not.toBeNull();
  return b!;
};


/**
 * 譜上看得到的符頭，中心要落在線上或兩線中間（以最近那一行譜的第一條線為起點，每半格一級）。
 * 回傳譜線間距（px）和偏最多的符頭差了幾 px（譜線位置取整數 px，容許 1px 左右的誤差）
 */
async function headsOnGrid(page: Page, root: string) {
  return page.locator(root).evaluate((el) => {
    const view = el.querySelector('.staff-view')!.getBoundingClientRect();
    const lines = [...el.querySelectorAll('.staff-lines > div')].map((d) => {
      const r = d.getBoundingClientRect();
      return r.top + r.height / 2;
    });
    const gap = (lines[4] - lines[0]) / 4;
    const tops = [lines[0], lines[5]];
    // 符頭是音樂字型的字，外框是整個字型的行高，不是符頭的高度：看字的基準點，Bravura 的符頭基準點就在垂直中心。
    // 只看一般符頭（SMuFL 的 U+E0A3 二分、U+E0A4 實心），不看休止符、升降記號
    const heads = [...el.querySelectorAll<SVGTextElement>('.staff-svg .vf-notehead text')]
      .filter((t) => /[\uE0A3\uE0A4]/.test(t.textContent ?? ''))
      .map((t) => t.getStartPositionOfChar(0).matrixTransform(t.getScreenCTM()!))
      .filter((p) => p.x > view.left + view.width * 0.2 && p.x < view.right - gap * 1.5);
    let worst = 0;
    for (const { y: cy } of heads) {
      const top = Math.abs(cy - tops[0]) < Math.abs(cy - tops[1] - 2 * gap) ? tops[0] : tops[1];
      const steps = (cy - top) / (gap / 2);
      worst = Math.max(worst, Math.abs(steps - Math.round(steps)) * (gap / 2));
    }
    return { gap, heads: heads.length, worst };
  });
}

test.describe('桌機 1440×900', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('譜佔畫面六成以上、放大，鍵盤是一條，沒有瀑布', async ({ page }) => {
    await openFocus(page, 'dark');
    const stage = await box(page, '.focus-staff');
    expect(stage.height).toBeGreaterThanOrEqual(900 * 0.6);
    // 譜真的有放大（不是只有盒子變大）
    const zoom = await page.locator('.focus-staff-zoom').evaluate((el) => Number(getComputedStyle(el).zoom));
    expect(zoom).toBeGreaterThan(1.3);
    const staff = await box(page, '.focus-staff .staff-view');
    expect(staff.y).toBeGreaterThanOrEqual(stage.y - 1);
    expect(staff.y + staff.height).toBeLessThanOrEqual(stage.y + stage.height + 1);
    // 譜用掉直向的空間：低音譜最後一條線下面不留一大片空白（以前 1440×900 大約空 200 px）
    const lastLine = await page.locator('.focus-staff .staff-lines > div').last().boundingBox();
    expect(stage.y + stage.height - lastLine!.y).toBeLessThan(150);
    expect(zoom).toBeGreaterThan(2.6);
    // 放大了，播放線右邊還是看得到大約 5–6 拍（歡樂頌開頭是四分音符，一拍 = 兩個符頭的距離）
    const beats = await page.locator('.focus-staff').evaluate((el) => {
      const view = el.querySelector('.staff-view')!.getBoundingClientRect();
      const cursor = el.querySelector('.staff-cursor')!.getBoundingClientRect();
      const mid = (el.querySelectorAll('.staff-lines > div')[4].getBoundingClientRect().top + el.querySelectorAll('.staff-lines > div')[5].getBoundingClientRect().top) / 2;
      // 位置看字的基準點（見 headsOnGrid）；這裡只用到兩個符頭的距離
      const xs = [...el.querySelectorAll<SVGTextElement>('.staff-svg .vf-notehead text')]
        .map((t) => t.getStartPositionOfChar(0).matrixTransform(t.getScreenCTM()!))
        .filter((p) => p.y < mid && p.x > cursor.left - 40)
        .map((p) => p.x)
        .sort((a, b) => a - b);
      return (view.right - cursor.left) / (xs[1] - xs[0]);
    });
    expect(beats).toBeGreaterThan(4.5);
    expect(beats).toBeLessThan(7);
    const keys = await box(page, '.kbd-strip');
    expect(keys.height).toBeLessThanOrEqual(90);
    expect(keys.y + keys.height).toBeLessThanOrEqual(900);
    await expect(page.locator('.fall')).toHaveCount(0);
    // 原本的控制列都收起來了
    await expect(page.getByRole('radiogroup', { name: '練習哪隻手' })).toBeHidden();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/focus-dark-1440.png` });
  });

  test('暫停選單的設定：鍵盤打開、Esc 關掉後焦點回到按鈕，還停在暫停；換手之後照樣練', async ({ page }) => {
    const top = await openFocus(page, 'dark');
    await pausePractice(page);
    const button = pauseMenu(page).getByRole('button', { name: '設定', exact: true });
    await button.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: '練習設定' });
    await expect(dialog).toBeVisible();
    // 焦點進到彈窗裡
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(button).toBeFocused();
    await expect(pauseMenu(page)).toBeVisible();
    // 換手：練習照樣進行
    await (await openSettings(page, '練法')).getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('右手').check();
    await closeSettings(page);
    await expect(pauseMenu(page)).toBeVisible();
    await resumePractice(page);
    await expect(top).toContainText('右手');
    await expect(page.locator('.practice-caption')).toContainText('等你彈', { timeout: 10_000 });
    // 離開再開始
    await leavePractice(page);
    await learnButton(page).click();
    await expect(practiceStage(page)).toBeVisible();
  });

  test('彈對的鍵、按錯的鍵出現在譜下的提示和鍵盤條上', async ({ page }) => {
    await openFocus(page, 'dark');
    const caption = page.locator('.practice-caption');
    const text = (await caption.innerText()).replace(/\s+/g, ' ');
    const want = text.match(/等你彈：\s*([A-G][♯♭]?\d)/)?.[1];
    expect(want, text).toBeTruthy();
    // 要彈的鍵在鍵盤條上標出來
    await expect(page.locator('.kbd-strip button.target').first()).toBeVisible();
    // 按住一個不在這一組的鍵（最低音 A0）：提示說不對、鍵盤條上標紅（放開就清掉）
    const keys = page.getByRole('group', { name: /鋼琴鍵盤/ });
    await keys.getByRole('button', { name: /^MIDI 21(\D|$)/ }).hover();
    await page.mouse.down();
    await expect(caption).toContainText('A0 不對');
    await expect(page.locator('.kbd-strip button.wrong')).toHaveCount(1);
    await page.mouse.up();
    // 彈對這一組的一個鍵：提示寫「彈對」、那個鍵變成「彈對」，其他的還是「要彈」
    const targets = await page.locator('.kbd-strip button.target').count();
    if (targets > 1) {
      await page.locator('.kbd-strip button.target').first().click();
      await expect(caption).toContainText('彈對');
      await expect(caption).toContainText('還差');
      await expect(page.locator('.kbd-strip button.target')).toHaveCount(targets - 1);
      await expect(page.locator('.kbd-strip button.on')).toHaveCount(1);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/focus-dark-1440-partial.png` });
    }
  });

  test('譜放大後，滑鼠指的位置和要跳去的位置對得上', async ({ page }) => {
    await openFocus(page);
    const view = await box(page, '.focus-staff .staff-view');
    const x = view.x + view.width * 0.62;
    await page.mouse.move(x, view.y + view.height / 2);
    const hover = await box(page, '.focus-staff .staff-hover');
    // 會對齊到最近的音，所以不會剛好在滑鼠下；放大倍數沒換算的話會差到畫面外
    expect(Math.abs(hover.x - x)).toBeLessThan(160);
  });

  test('自動加速循環到最後一組：每一輪練完都留在專注版面（不出成績卡）', async ({ page }) => {
    await mockPianoApi(page);
    await startAsPiano(page);
    await page.goto('/midi');
    await expect(page.getByTestId('continue-song')).toContainText('歡樂頌');
    await page.getByTestId('midi-file').setInputFiles({ name: 'two-sections.mid', mimeType: 'audio/midi', buffer: sectionsFixture() });
    await expect(page.getByTestId('song-title')).toHaveText('two-sections');
    await page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('右手').check();
    await (await openSettings(page, '練法')).getByLabel('自動加速').check();
    await closeSettings(page);
    await page.getByRole('group', { name: /^段落熟練度/ }).getByRole('button', { name: /^第 2 段/ }).click();
    await learnButton(page).click();
    await expect(practiceStage(page)).toBeVisible();
    // 記下專注版面有沒有離開過（離開再回來會重排整條譜）
    await page.evaluate(() => {
      const w = window as unknown as { __focusLeft?: boolean };
      w.__focusLeft = false;
      new MutationObserver(() => {
        if (!document.querySelector('.practice-focus')) w.__focusLeft = true;
      }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    });
    const caption = page.locator('.practice-caption');
    const keys = page.getByRole('group', { name: /鋼琴鍵盤/ });
    for (const [pitch, name] of [
      [67, 'G4'],
      [69, 'A4'],
      [71, 'B4'],
      [72, 'C5'],
    ] as const) {
      await expect(caption).toContainText(`等你彈：${name}`, { timeout: 10_000 });
      await keys.getByRole('button', { name: new RegExp(`^MIDI ${pitch}(\\D|$)`) }).click();
    }
    // 回到 A 又在等 G4
    await expect(caption).toContainText('等你彈：G4', { timeout: 10_000 });
    await expect(page.locator('.practice-result')).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __focusLeft?: boolean }).__focusLeft)).toBe(false);
  });

  test('放大的譜：符頭落在譜線上或兩線中間', async ({ page }) => {
    await openFocus(page);
    const r = await headsOnGrid(page, '.focus-staff');
    expect(r.gap).toBeGreaterThan(20); // 原大是 11.5px，放大過了
    expect(r.heads).toBeGreaterThan(2);
    expect(r.worst).toBeLessThan(r.gap * 0.15 + 1);
  });

  test('練習時顯示：預設五線譜；可以改成瀑布、兩個都要，記住上次的選擇，試聽的檢視不變', async ({ page }) => {
    await openFocus(page, 'dark');
    const fall = page.locator('.pf-stage .fall canvas');
    const staff = page.locator('.focus-staff');
    await expect(fall).toHaveCount(0);
    // 練習畫面上沒有切換鈕，只在設定的「畫面」
    await expect(practiceStage(page).getByRole('button', { name: '瀑布' })).toHaveCount(0);
    const views = () => page.evaluate(() => localStorage.getItem('yt2midi.previewViews'));
    const before = await views();
    const choose = async (name: string) => {
      const button = (await openSettings(page, '畫面')).getByRole('group', { name: '練習時顯示' }).getByRole('button', { name });
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await closeSettings(page);
      await resumePractice(page);
    };

    await choose('兩個都要');
    await expect(fall).toBeVisible();
    // 譜還是比瀑布大，鍵盤條仍在畫面裡
    expect((await box(page, '.focus-staff')).height).toBeGreaterThan((await box(page, '.pf-stage .fall')).height);
    const inView = async () => {
      const keys = await box(page, '.kbd-strip .kbd');
      expect(keys.y + keys.height).toBeLessThanOrEqual(900);
    };
    await inView();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/focus-dark-1440-both.png` });

    // 只看瀑布：譜拿掉，瀑布用滿剩下的高度，照樣能彈
    await choose('瀑布');
    await expect(staff).toHaveCount(0);
    expect((await box(page, '.pf-stage .fall')).height).toBeGreaterThan(900 * 0.6);
    await inView();
    await expect(page.locator('.practice-caption')).toContainText('等你彈', { timeout: 10_000 });
    await page.locator('.kbd-strip button.target').first().click();
    await expect(page.locator('.practice-caption')).toContainText('彈對');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/focus-dark-1440-fall.png` });

    // 離開、重新整理：記得上次的選擇
    await leavePractice(page);
    await page.reload();
    await page.getByTestId('continue-song').click();
    await learnButton(page).click();
    await expect(fall).toBeVisible();
    await expect(staff).toHaveCount(0);
    expect(await views()).toBe(before);

    // 改回五線譜：譜照樣放大
    await choose('五線譜');
    await expect(fall).toHaveCount(0);
    await expect(page.locator('.focus-staff .staff-svg svg')).toBeVisible();
    await expect.poll(() => page.locator('.focus-staff-zoom').evaluate((el) => Number(getComputedStyle(el).zoom))).toBeGreaterThan(2);
  });

  for (const theme of ['dark', 'light'] as const) {
    test(`瀑布的左右手都有顏色：左手藍色，只練右手時左手變淡（${theme}）`, async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('yt2midi.focusWaterfall', '1'));
      await openFocus(page, theme);
      const fall = page.locator('.pf-stage .fall canvas');
      await expect(fall).toBeVisible();
      /** 瀑布上接近某個色票（沒變淡）的像素數 */
      const solid = (token: string) =>
        fall.evaluate((el, name) => {
          const cv = el as HTMLCanvasElement;
          const hex = getComputedStyle(cv).getPropertyValue(name).trim();
          const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
          const { data } = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height);
          let n = 0;
          for (let i = 0; i < data.length; i += 4) if (Math.hypot(data[i] - r, data[i + 1] - g, data[i + 2] - b) < 50) n++;
          return n;
        }, token);
      await expect.poll(() => solid('--sc-left')).toBeGreaterThan(300);
      await expect.poll(() => solid('--sc-inst')).toBeGreaterThan(300);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/hands-${theme}-both.png` });

      await pausePractice(page);
      await pauseMenu(page).getByLabel('右手').check({ force: true });
      await resumePractice(page);
      await expect.poll(() => solid('--sc-left')).toBeLessThan(50);
      await expect.poll(() => solid('--sc-inst')).toBeGreaterThan(300);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/hands-${theme}-right.png` });
    });
  }

  test('以前開過練習瀑布的人：進來是兩個都要', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('yt2midi.focusWaterfall', '1'));
    await openFocus(page);
    await expect(page.locator('.pf-stage .fall canvas')).toBeVisible();
  });

  test('淺色主題', async ({ page }) => {
    await openFocus(page, 'light');
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');
    const stage = await box(page, '.focus-staff');
    expect(stage.height).toBeGreaterThanOrEqual(900 * 0.6);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/focus-light-1440.png` });
  });
});

test.describe('手機橫放 844×390', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  for (const theme of ['dark', 'light'] as const) {
    test(`譜和鍵盤條都完整在畫面裡，不用捲動（${theme}）`, async ({ page }) => {
      await openFocus(page, theme);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/focus-${theme}-844.png` });
      const staff = await box(page, '.focus-staff .staff-view');
      const keys = await box(page, '.kbd-strip');
      for (const b of [staff, keys]) {
        expect(b.y).toBeGreaterThanOrEqual(0);
        expect(b.y + b.height).toBeLessThanOrEqual(390 + 0.5);
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width).toBeLessThanOrEqual(844 + 0.5);
      }
      expect(keys.height).toBeLessThanOrEqual(50);
      // 舞台本身不用捲動（滿版是蓋在頁面上的固定一層）
      const overflow = await practiceStage(page).evaluate((el) => el.scrollHeight - el.clientHeight);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});
