/**
 * 入門課程的多國語言（docs/i18n.md）。一律無視窗。
 * 1. 中文不變  2. 假語言：目錄、練完的結果、從目錄打開的和弦課都沒有寫死的字
 * 3. 英文：曲名、說明、段落名稱是英文，360px 放得下（字距放寬，抵 CI 比較寬的字型）
 */
import type { Page } from '@playwright/test';
import { player } from './chord-page';
import { openPseudo, unmarkedText } from './i18n-helpers';
import { connectMockPiano, expect, mockPianoApi, sendMock, startAsPiano, test } from './piano-helpers';

type Inst = 'piano' | 'guitar' | 'ukulele';
const SHOTS = process.env.COURSE_SHOTS;
const KEY = 'yt2midi.courseProgress';
const COUNT = { piano: 10, guitar: 8, ukulele: 7 };
const FIRST = { piano: 'piano-hot-cross-buns', guitar: 'guitar-drunken-sailor', ukulele: 'ukulele-mary' };
const course = (page: Page) => page.getByTestId('course');
const lesson = (page: Page, id: string) => page.locator(`[data-lesson="${id}"]`);
const result = (page: Page) => page.getByTestId('lesson-result');
/** 第一課：兩遍 */
const BUNS = [64, 62, 60, 64, 62, 60, 60, 60, 60, 60, 62, 62, 62, 62, 64, 62, 60];

/** 打開有課程目錄的頁面，第一課已經完成，「曲子從哪裡來」展開 */
async function openCourse(page: Page, inst: Inst, query = '') {
  await mockPianoApi(page);
  await page.addInitScript(
    ([i, key, id]) => {
      localStorage.setItem('yt2midi.instrument', i);
      localStorage.setItem(key, JSON.stringify({ [id]: { at: 1, score: 0.9, mode: 'wait' } }));
    },
    [inst, KEY, FIRST[inst]],
  );
  await page.goto(`${inst === 'piano' ? '/midi' : '/chords'}${query}`);
  await expect(course(page)).toBeVisible({ timeout: 20_000 });
  await course(page).locator('summary').click();
}

test('中文不變：標題、狀態、說明、來源', async ({ page }) => {
  await openCourse(page, 'ukulele');
  await expect(course(page).getByRole('heading', { name: '入門課程' })).toBeVisible();
  await expect(page.getByTestId('course-count')).toHaveText('完成 1／7 課');
  await expect(lesson(page, 'ukulele-mary')).toContainText('完成');
  await expect(lesson(page, 'ukulele-jingle-bells')).toContainText('聖誕鈴聲 Jingle Bells（副歌）');
  await expect(lesson(page, 'ukulele-jingle-bells')).toContainText('新和弦 F，三個和弦唱完一整段副歌');
  await expect(lesson(page, 'ukulele-jingle-bells')).toContainText('接著練');
  await expect(course(page)).toContainText(
    '從頭到尾彈完一次就算完成一課：等待模式正確率 80%、節奏模式準時率 70%以上；和弦跟彈要開麥克風，換和弦六成準時。麥克風只聽得出刷弦的時間，聽不出和弦按得對不對。放慢速度也算。進度只記在這台裝置。',
  );
  await expect(course(page).locator('.course-about li').last()).toHaveText('友誼萬歲 Auld Lang Syne：蘇格蘭傳統曲調（18 世紀）');
});

test.describe('沒有寫死的字（假語言）', () => {
  test.beforeEach(({ page }) => openPseudo(page));

  for (const inst of ['piano', 'guitar', 'ukulele'] as const) {
    test(`課程目錄：${inst}`, async ({ page }) => {
      await openCourse(page, inst);
      await expect(page.locator('.course-list li')).toHaveCount(COUNT[inst]);
      // 和弦名稱與刷法的箭頭
      expect(await unmarkedText(page, { root: '.course', allow: [/^[A-G][m7]*( [A-G][m7]*)*$/] })).toEqual([]);
    });
  }

  test('練完一課：試玩不算', async ({ page }) => {
    await playFirst(page);
    await expect(result(page)).toHaveAttribute('data-miss', 'trial');
    expect(await unmarkedText(page, { root: '[data-testid="lesson-result"]' })).toEqual([]);
  });

  test('練完一課：完成了但存不下，下一課', async ({ page }) => {
    await page.addInitScript((key) => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k === key) throw new DOMException('full', 'QuotaExceededError');
        set.call(this, k, v);
      };
    }, KEY);
    await mockPianoApi(page);
    await startAsPiano(page, { input: 'midi' });
    await page.goto('/midi?midimock&lesson=piano-hot-cross-buns');
    await connectMockPiano(page);
    await page.locator('.pf-mode').first().click();
    await expect(page.getByTestId('practice-stage')).toBeVisible();
    for (const pitch of [...BUNS, ...BUNS]) {
      await sendMock(page, [0x90, pitch, 90]);
      await sendMock(page, [0x80, pitch, 0]);
    }
    await expect(result(page)).toHaveAttribute('data-passed', 'true');
    await expect(result(page)).toContainText('這個瀏覽器不能存進度');
    expect(await unmarkedText(page, { root: '[data-testid="lesson-result"]' })).toEqual([]);
  });

  test('從目錄打開和弦課：曲名、學什麼、段落名稱', async ({ page }) => {
    await openCourse(page, 'guitar');
    await lesson(page, 'guitar-drunken-sailor').getByRole('link').click();
    await expect(player(page).locator('.cp-title')).toHaveText('⟦醉水手 Drunken Sailor⟧', { timeout: 20_000 });
    await expect(player(page).locator('.cp-hint').first()).toHaveText(/^⟦兩個和弦 Em、D.*⟧$/);
    await expect(player(page)).toContainText('⟦主歌⟧');
    await expect(player(page)).toContainText('⟦副歌⟧');
  });
});

/** 用電腦鍵盤把第一課彈完（試玩） */
async function playFirst(page: Page, query = '') {
  await mockPianoApi(page);
  await startAsPiano(page, { input: 'screen' });
  await page.goto(`/midi?lesson=piano-hot-cross-buns${query}`);
  await page.locator('.pf-mode').first().click({ timeout: 20_000 });
  await expect(page.getByTestId('practice-stage')).toBeVisible();
  const keys: Record<number, string> = { 60: 'a', 62: 's', 64: 'd' };
  for (const pitch of [...BUNS, ...BUNS]) await page.keyboard.press(keys[pitch]);
}

test.describe('英文', () => {
  const HAN = /\p{Script=Han}/u;
  /** 字距放寬後，橫向撐破的地方 */
  const tooWide = (page: Page, root: string) =>
    page.evaluate((sel) => {
      const style = document.createElement('style');
      style.textContent = `${sel}, ${sel} * { letter-spacing: 0.05em !important; }`;
      document.head.append(style);
      const out = document.documentElement.scrollWidth > document.documentElement.clientWidth ? ['page'] : [];
      const box = document.querySelector(sel)!.getBoundingClientRect();
      for (const el of document.querySelectorAll<HTMLElement>(`${sel} *`)) {
        const r = el.getBoundingClientRect();
        if (r.right > box.right + 1 || r.left < box.left - 1) out.push(`${el.className || el.tagName}: ${el.textContent}`);
      }
      return out;
    }, root);

  for (const inst of ['piano', 'guitar', 'ukulele'] as const) {
    test(`課程目錄：${inst}，手機到桌面都放得下`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 780 });
      await openCourse(page, inst, '?lang=en');
      await expect(course(page).getByRole('heading', { name: 'Starter course' })).toBeVisible();
      await expect(page.getByTestId('course-count')).toHaveText(`1 of ${COUNT[inst]} lessons done`);
      await expect(lesson(page, FIRST[inst]).locator('.course-state')).toHaveText('Done');
      await expect(page.locator('[data-state="next"] .course-state').first()).toHaveText('Carry on');
      expect(await course(page).textContent()).not.toMatch(HAN);
      for (const width of [360, 768, 1024, 1280]) {
        await page.setViewportSize({ width, height: 780 });
        expect(await tooWide(page, '.course'), `${width}px`).toEqual([]);
        if (SHOTS) await course(page).screenshot({ path: `${SHOTS}/en-${inst}-${width}.png` });
      }
      for (const a of await page.locator('.course-list a').all()) expect((await a.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    });
  }

  test('360px：練完的結果', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await playFirst(page, '&lang=en');
    await expect(result(page)).toHaveText(
      'Starter course, lesson 1: This run was a trial on the screen or computer keyboard, so it does not count. Connect your piano or use the microphone, then play from start to finish.',
    );
    expect(await tooWide(page, '.course-result')).toEqual([]);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-result-360.png` });
  });

  test('從目錄打開和弦課：曲名、學什麼、段落名稱', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await openCourse(page, 'guitar', '?lang=en');
    await lesson(page, 'guitar-drunken-sailor').getByRole('link').click();
    await expect(player(page).locator('.cp-title')).toHaveText('Drunken Sailor', { timeout: 20_000 });
    await expect(player(page)).toContainText('Two chords, Em and D: strum down on every beat');
    await expect(player(page)).toContainText('Verse');
    await expect(player(page)).toContainText('Chorus');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/en-play-360.png` });
  });
});
