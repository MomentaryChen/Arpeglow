/**
 * 跟彈的專注版面：滿版時按「🎯 跟彈練習」，譜佔大半個畫面、鍵盤縮成一條，其他控制收進 ⚙ 設定抽屜。
 * 用內建的示範曲（歡樂頌）。一律無視窗；console.error / pageerror 一律判失敗。
 * 截圖：設 FOCUS_SHOTS=資料夾 才存（深色、淺色，1440×900 與 844×390），不放進 repo。
 */
import type { Page } from '@playwright/test';
import tonejs from '@tonejs/midi';
import { expect, test, mockPianoApi, startAsPiano } from './piano-helpers';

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
  await expect(page.locator('.song-stage .midi-info .count')).toContainText('歡樂頌');
  await page.getByRole('button', { name: '滿版' }).click();
  await page.getByRole('button', { name: '🎯 跟彈練習' }).click();
  const top = page.getByRole('group', { name: '跟彈練習' });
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
    const heads = [...el.querySelectorAll('.staff-svg .vf-notehead')]
      .map((h) => h.getBoundingClientRect())
      // 只看一般符頭（高度約一個線距），不看全音符、升降記號之類大小不同的圖形
      .filter((r) => r.width > 0 && r.left > view.left + view.width * 0.2 && r.right < view.right && Math.abs(r.height - gap) < gap * 0.35);
    let worst = 0;
    for (const r of heads) {
      const cy = r.top + r.height / 2;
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
      const xs = [...el.querySelectorAll('.staff-svg .vf-notehead')]
        .map((h) => h.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.top < mid && r.left > cursor.left - 40)
        .map((r) => r.left + r.width / 2)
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

  test('⚙ 設定抽屜：鍵盤打開、控制都在裡面、Esc 關掉後焦點回到 ⚙，還在滿版', async ({ page }) => {
    await openFocus(page, 'dark');
    const gear = page.getByRole('button', { name: '練習設定' });
    await gear.focus();
    await page.keyboard.press('Enter');
    const drawer = page.getByRole('dialog', { name: '練習設定' });
    await expect(drawer).toBeVisible();
    await expect(gear).toHaveAttribute('aria-expanded', 'true');
    // 焦點進到抽屜裡
    expect(await drawer.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    for (const [role, name] of [
      ['radiogroup', '練習哪隻手'],
      ['group', '播放速度'],
      ['group', '跟彈練習選項'],
      ['button', '離開滿版'],
      ['button', '重新開始'],
      ['button', '結束練習'],
    ] as const) {
      await expect(drawer.getByRole(role, { name })).toBeVisible();
    }
    await expect(drawer.getByText('節拍器')).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/focus-dark-1440-drawer.png` });
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(gear).toBeFocused();
    await expect(page.locator('.preview.practice-focus')).toBeVisible();
    // 在抽屜裡換手，練習照樣進行
    await gear.click();
    await drawer.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('右手').check();
    await drawer.getByRole('button', { name: '關閉' }).click();
    await expect(drawer).toBeHidden();
    await expect(page.locator('.focus-title')).toContainText('右手');
    // 在抽屜裡結束練習：抽屜跟專注版面一起收掉，頁面可以照常操作
    await gear.click();
    await drawer.getByRole('button', { name: '結束練習' }).click();
    await expect(drawer).toHaveCount(0);
    await expect(page.locator('.practice-focus')).toHaveCount(0);
    await page.getByRole('button', { name: '🎯 跟彈練習' }).click();
    await expect(page.locator('.preview.practice-focus')).toBeVisible();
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
    // 彈對這一組的一個鍵：提示標 ✓、那個鍵變成「彈對」，其他的還是「要彈」
    const targets = await page.locator('.kbd-strip button.target').count();
    if (targets > 1) {
      await page.locator('.kbd-strip button.target').first().click();
      await expect(caption).toContainText('✓');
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

  test('沒有滿版時練習列上有「專注練習」，按了進到專注版面；抽屜裡可以離開', async ({ page }) => {
    await mockPianoApi(page);
    await startAsPiano(page);
    await page.goto('/midi');
    await expect(page.locator('.song-stage .midi-info .count')).toContainText('歡樂頌');
    await page.getByRole('button', { name: '🎯 跟彈練習' }).click();
    await expect(page.locator('.practice-focus')).toHaveCount(0);
    await page.getByRole('group', { name: '跟彈練習' }).getByRole('button', { name: '專注練習' }).click();
    await expect(page.locator('.preview.practice-focus')).toBeVisible();
    await page.getByRole('button', { name: '練習設定' }).click();
    await page.getByRole('dialog', { name: '練習設定' }).getByRole('button', { name: '離開專注版面' }).click();
    await expect(page.locator('.practice-focus')).toHaveCount(0);
    // 回到原本的滿版：練習列與控制列都在
    await expect(page.getByRole('group', { name: '跟彈練習' }).getByRole('button', { name: '結束練習' })).toBeVisible();
    await expect(page.getByRole('button', { name: '離開滿版' })).toBeVisible();
  });

  test('自動加速循環到最後一組：每一輪練完都留在專注版面（不出成績卡）', async ({ page }) => {
    await mockPianoApi(page);
    await startAsPiano(page);
    await page.goto('/midi');
    await expect(page.locator('.song-stage .midi-info .count')).toContainText('歡樂頌');
    await page.getByRole('button', { name: '換一首' }).click();
    await page.locator('#midi-panel-file .dropzone input[type=file]').setInputFiles({ name: 'two-sections.mid', mimeType: 'audio/midi', buffer: sectionsFixture() });
    await expect(page.locator('.song-stage .midi-info .count')).toHaveText('two-sections');
    await page.getByRole('radiogroup', { name: '練習哪隻手' }).getByLabel('右手').check();
    await page.getByRole('checkbox', { name: '自動加速' }).check();
    await page.getByRole('group', { name: /^段落熟練度/ }).getByRole('button', { name: /^第 2 段/ }).click();
    await page.getByRole('button', { name: '滿版' }).click();
    await page.getByRole('button', { name: '🎯 跟彈練習' }).click();
    await expect(page.locator('.preview.practice-focus')).toBeVisible();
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

  test('專注版面的瀑布：第一次不顯示；在抽屜打開後，下次練習還是開著，一般畫面的檢視開關不變', async ({ page }) => {
    await openFocus(page, 'dark');
    await expect(page.locator('.fall')).toHaveCount(0);
    const views = () => page.evaluate(() => localStorage.getItem('yt2midi.previewViews'));
    const before = await views();
    const gear = page.getByRole('button', { name: '練習設定' });
    const drawer = page.getByRole('dialog', { name: '練習設定' });
    await gear.click();
    const fall = drawer.getByRole('group', { name: /顯示方式/ }).getByLabel('瀑布');
    await expect(fall).not.toBeChecked();
    await expect(drawer.getByRole('group', { name: /顯示方式/ }).getByLabel('五線譜')).toBeDisabled();
    await fall.check();
    await drawer.getByRole('button', { name: '關閉' }).click();
    await expect(page.locator('.practice-focus .fall canvas')).toBeVisible();
    // 譜還是比瀑布大，鍵盤條仍在畫面裡
    const staff = await box(page, '.focus-staff');
    const fallBox = await box(page, '.practice-focus .fall');
    expect(staff.height).toBeGreaterThan(fallBox.height);
    const keys = await box(page, '.kbd-strip .kbd');
    expect(keys.y + keys.height).toBeLessThanOrEqual(900);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/focus-dark-1440-fall.png` });
    // 結束練習再開始：瀑布照樣開著
    await gear.click();
    await drawer.getByRole('button', { name: '結束練習' }).click();
    await expect(page.locator('.practice-focus')).toHaveCount(0);
    await page.getByRole('button', { name: '🎯 跟彈練習' }).click();
    await expect(page.locator('.practice-focus .fall canvas')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('yt2midi.focusWaterfall'))).toBe('1');
    expect(await views()).toBe(before);
    // 關掉後重新整理頁面再練：不顯示
    await gear.click();
    await drawer.getByRole('group', { name: /顯示方式/ }).getByLabel('瀑布').uncheck();
    await drawer.getByRole('button', { name: '關閉' }).click();
    await expect(page.locator('.practice-focus .fall')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.song-stage .midi-info .count')).toContainText('歡樂頌');
    await page.getByRole('button', { name: '滿版' }).click();
    await page.getByRole('button', { name: '🎯 跟彈練習' }).click();
    await expect(page.locator('.preview.practice-focus')).toBeVisible();
    await expect(page.locator('.fall')).toHaveCount(0);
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
      const overflow = await page.locator('.preview').evaluate((el) => {
        const slot = el.querySelector('.stage-slot')!;
        return slot.scrollHeight - slot.clientHeight;
      });
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});

test.describe('滿版縮小的譜（瀑布、五線譜一起開，視窗矮）', () => {
  test.use({ viewport: { width: 1280, height: 760 } });

  test('符頭和譜線一起縮，落在譜線上或兩線中間', async ({ page }) => {
    await mockPianoApi(page);
    await startAsPiano(page);
    await page.addInitScript(() => localStorage.setItem('yt2midi.previewViews', JSON.stringify(['fall', 'staff'])));
    await page.goto('/midi');
    await expect(page.locator('.song-stage .midi-info .count')).toContainText('歡樂頌');
    await page.getByRole('button', { name: '滿版' }).click();
    await expect(page.locator('.staff .staff-svg svg')).toBeVisible();
    await expect
      .poll(async () => (await headsOnGrid(page, '.preview')).gap, { message: '譜有縮小' })
      .toBeLessThan(11);
    const r = await headsOnGrid(page, '.preview');
    expect(r.heads).toBeGreaterThan(2);
    expect(r.worst).toBeLessThan(r.gap * 0.15 + 1);
  });
});
