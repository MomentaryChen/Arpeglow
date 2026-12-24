/**
 * Esc 結束練習（escape.tsx）：鋼琴 /midi、TAB 指彈 /tab、和弦跟彈 /chords/play。
 * 跟畫面上的按鈕做一樣的事；上面還開著東西時只關那一層；按著不放不會連關兩層。一律無視窗。
 */
import type { Page } from '@playwright/test';
import {
  connectMockPiano,
  continueSong,
  expect,
  learnButton,
  midiFixture,
  mockPianoApi,
  openLibrary,
  openMidiFile,
  openSettings,
  pauseMenu,
  pausePractice,
  practiceStage,
  sendMock,
  songTitle,
  startAsPiano,
  test,
  testButton,
} from './piano-helpers';

test.use({ viewport: { width: 1440, height: 900 } });

const esc = (page: Page) => page.keyboard.press('Escape');
/** 按著不放：第二下起是重複的 keydown */
async function holdEsc(page: Page) {
  for (let i = 0; i < 4; i++) await page.keyboard.down('Escape');
  await page.keyboard.up('Escape');
}
/** 等一下，確定沒有晚一步才發生的事 */
const settle = (page: Page) => page.waitForTimeout(400);

test.describe('鋼琴 /midi', () => {
  const caption = (page: Page) => page.locator('.practice-caption');

  async function openSong(page: Page, input: 'screen' | 'midi' = 'screen') {
    const calls = await mockPianoApi(page);
    await startAsPiano(page, { input });
    await openLibrary(page, input === 'midi' ? '/midi?midimock' : '/midi');
    await openMidiFile(page, { name: 'two-hands.mid', buffer: midiFixture() });
    if (input === 'midi') await connectMockPiano(page);
    await page.getByLabel('右手').check({ force: true });
    return calls;
  }
  async function begin(page: Page) {
    await learnButton(page).click();
    await expect(caption(page)).toContainText('等你彈：C4', { timeout: 10_000 });
  }
  /** 在歌曲頁，練習停了，再退一步是曲庫（沒有多退、沒有多一筆瀏覽紀錄） */
  async function onSongPage(page: Page) {
    await expect(songTitle(page)).toHaveText('two-hands');
    await expect(practiceStage(page)).toHaveCount(0);
    await settle(page);
    await expect(songTitle(page)).toBeVisible();
  }

  test('等你彈的時候按：直接回歌曲頁，不先跳暫停選單；歌曲頁上再按沒有事', async ({ page }) => {
    await openSong(page);
    await begin(page);
    await holdEsc(page);
    await onSongPage(page);
    await esc(page);
    await settle(page);
    await expect(songTitle(page)).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId('piano-library')).toBeVisible();
    expect(page.url()).toContain('/midi');
  });

  test('連按兩下只退一步', async ({ page }) => {
    await openSong(page);
    await begin(page);
    // 同一個工作裡連送兩下：第二下時瀏覽器還沒換到上一筆紀錄
    await page.evaluate(() => {
      for (let i = 0; i < 2; i++) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    await onSongPage(page);
  });

  test('數預備拍時按：回歌曲頁，之後也不會自己開始', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('yt2midi.countIn', '1'));
    await openSong(page);
    await testButton(page).click();
    await expect(caption(page)).toContainText('預備拍');
    await esc(page);
    await onSongPage(page);
    await page.waitForTimeout(2500);
    await expect(practiceStage(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: '播放', exact: true })).toBeVisible();
  });

  test('暫停時：設定開著先關設定（按著不放也只關設定），再按一次回歌曲頁', async ({ page }) => {
    await openSong(page);
    await begin(page);
    const dialog = await openSettings(page, '聲音');
    await holdEsc(page);
    await expect(dialog).toBeHidden();
    await settle(page);
    await expect(pauseMenu(page)).toBeVisible();
    const back = pauseMenu(page).getByRole('button', { name: '回歌曲頁' });
    await expect(back).toHaveAttribute('aria-keyshortcuts', 'Escape');
    await expect(back.locator('.esc-hint')).toBeVisible();
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(back.locator('.esc-hint')).toBeHidden();
    await esc(page);
    await onSongPage(page);
  });

  test('在譜上拖到一半：只放棄這次拖，還在練習；再按一次才結束', async ({ page }) => {
    await openSong(page);
    await begin(page);
    const line = page.locator('.focus-staff .staff-lines > div').nth(3);
    await expect(page.locator('.focus-staff .staff-svg svg')).toBeVisible();
    await settle(page);
    const cursor = (await page.locator('.focus-staff .staff-cursor').boundingBox())!;
    const y = (await line.boundingBox())!.y;
    await page.mouse.move(cursor.x + 60, y);
    await page.mouse.down();
    await page.mouse.move(cursor.x + 260, y, { steps: 5 });
    await expect(page.locator('.staff-loop-band')).toHaveCount(1);
    await holdEsc(page);
    await expect(page.locator('.staff-loop-band')).toHaveCount(0);
    await page.mouse.up();
    await settle(page);
    await expect(practiceStage(page)).toBeVisible();
    await esc(page);
    await onSongPage(page);
  });

  test('彈到一半與成績畫面：Esc 存下的紀錄跟按「回歌曲頁」一樣', async ({ page }) => {
    const calls = await openSong(page, 'midi');
    const note = async (p: number) => {
      await sendMock(page, [0x90, p, 100]);
      await sendMock(page, [0x80, p, 0]);
    };
    const finish = async () => {
      await begin(page);
      for (const [p, name] of [[60, 'C4'], [62, 'D4'], [64, 'E4'], [67, 'G4']] as const) {
        await expect(caption(page)).toContainText(`等你彈：${name}`, { timeout: 10_000 });
        await note(p);
      }
      await expect(page.locator('.practice-result')).toContainText('練習完成', { timeout: 10_000 });
    };
    const half = async () => {
      await begin(page);
      await note(60);
      await expect(caption(page)).toContainText('等你彈：D4', { timeout: 10_000 });
    };
    /** 這次離開之後多了哪些紀錄（不比 id 與時間） */
    const saved = async (from: number) => {
      await settle(page);
      return calls.sessions.slice(from).map(({ steps, totalSteps, startStep, correct, wrong, hand }) => ({ steps, totalSteps, startStep, correct, wrong, hand }));
    };
    const runs: Record<string, unknown[]> = {};
    for (const how of ['button', 'esc'] as const) {
      const from = calls.sessions.length;
      await half();
      if (how === 'esc') await esc(page);
      else {
        await pausePractice(page);
        await pauseMenu(page).getByRole('button', { name: '回歌曲頁' }).click();
      }
      await onSongPage(page);
      runs[`${how} half`] = await saved(from);
      const mid = calls.sessions.length;
      // 從頭：上一次停在第二組
      await page.reload();
      await continueSong(page, 'two-hands');
      await connectMockPiano(page);
      await finish();
      if (how === 'esc') await holdEsc(page);
      else await page.locator('.pf-result').getByRole('button', { name: '回歌曲頁' }).click();
      await onSongPage(page);
      runs[`${how} full`] = await saved(mid);
      await page.reload();
      await continueSong(page, 'two-hands');
      await connectMockPiano(page);
    }
    expect(runs['esc half']).toEqual(runs['button half']);
    expect(runs['esc full']).toEqual(runs['button full']);
    expect(runs['esc full']).toHaveLength(1);
  });
});

for (const inst of ['guitar', 'ukulele'] as const) {
  test.describe(`TAB 指彈 /tab（${inst}）`, () => {
    const preview = (page: Page) => page.locator('.tab-stage .preview');
    const phase = (page: Page, p: string) => expect(preview(page)).toHaveAttribute('data-string-phase', p);
    const play = (page: Page) => page.locator('.player-bar .play');

    async function open(page: Page, extra: Record<string, string> = {}) {
      await mockPianoApi(page);
      await page.addInitScript(
        ([i, more]) => {
          localStorage.setItem('yt2midi.instrument', i);
          localStorage.setItem('yt2midi.stringPrepare', JSON.stringify({ [i]: { passedAt: 1, tune: 'in' } }));
          for (const [k, v] of Object.entries(more)) localStorage.setItem(k, v);
        },
        [inst, extra] as const,
      );
      await page.goto('/tab?demo=1');
      await expect(page.locator('.tab-lane canvas')).toBeVisible({ timeout: 20_000 });
    }
    async function begin(page: Page) {
      await page.getByTestId('tab-start').click();
      await phase(page, 'play');
    }
    /** 回到開始前：開始鍵在、沒有鋪滿、沒有在走 */
    async function ended(page: Page) {
      await phase(page, 'ready');
      await expect(page.getByTestId('tab-start')).toBeVisible();
      await expect(preview(page)).not.toHaveCSS('position', 'fixed');
      await expect(play(page)).toHaveAttribute('aria-label', '播放');
    }

    test('正在彈、暫停時按一次就結束，跟「結束練習」一樣', async ({ page }) => {
      await open(page);
      const state = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
      await begin(page);
      await play(page).click();
      const end = page.getByRole('button', { name: '結束練習' });
      await expect(end).toHaveAttribute('aria-keyshortcuts', 'Escape');
      await expect(end.locator('.esc-hint')).toBeVisible();
      await end.click();
      await ended(page);
      const byButton = await state();

      await begin(page);
      await holdEsc(page);
      await ended(page);
      expect(await state()).toBe(byButton);

      await begin(page);
      await play(page).click();
      await phase(page, 'pause');
      await esc(page);
      await ended(page);
      expect(await state()).toBe(byButton);
    });

    test('更多設定、全譜、準備卡開著：一次只關一層', async ({ page }) => {
      await open(page);
      await begin(page);
      await play(page).click();
      const tools = page.getByTestId('tab-tools');
      await tools.click();
      await page.getByRole('button', { name: '全譜' }).click();
      const score = page.getByRole('dialog', { name: '全譜' });
      await expect(score).toBeVisible({ timeout: 20_000 });
      await holdEsc(page);
      await expect(score).toHaveCount(0);
      await settle(page);
      await expect(tools).toHaveAttribute('aria-expanded', 'true');
      await page.getByRole('radiogroup', { name: '練習方式' }).getByRole('radio').first().focus();
      await holdEsc(page);
      await expect(tools).toHaveAttribute('aria-expanded', 'false');
      await expect(tools).toBeFocused();
      await phase(page, 'pause');

      await page.getByTestId('prepare-recheck').click();
      await expect(page.getByTestId('prepare-card')).toBeVisible();
      await phase(page, 'done');
      await holdEsc(page);
      await expect(page.getByTestId('prepare-card')).toHaveCount(0);
      await phase(page, 'pause');
      await esc(page);
      await ended(page);
    });

    test('數預備拍時按：取消，之後也不會自己開始', async ({ page }) => {
      await open(page, { 'yt2midi.countIn': '1' });
      await page.getByTestId('tab-start').click();
      await expect(page.getByTestId('tab-start')).toContainText('取消預備拍');
      await esc(page);
      await expect(page.getByTestId('tab-start')).toContainText('開始練習');
      await page.waitForTimeout(4000);
      await ended(page);
    });

    test('設定裡改暱稱時：先取消改名，再關設定，再結束', async ({ page }) => {
      await open(page, { 'yt2midi.consent': '1' });
      await begin(page);
      await play(page).click();
      const tools = page.getByTestId('tab-tools');
      await tools.click();
      await page.getByRole('button', { name: '改暱稱' }).click();
      const name = page.getByLabel('練習人暱稱');
      await expect(name).toBeFocused();
      await holdEsc(page);
      await expect(name).toHaveCount(0);
      await settle(page);
      await expect(tools).toHaveAttribute('aria-expanded', 'true');
      await esc(page);
      await expect(tools).toHaveAttribute('aria-expanded', 'false');
      await phase(page, 'pause');
      await esc(page);
      await ended(page);
    });

    test('成績出來之後：跟成績旁邊的「結束練習」一樣，回到開始前', async ({ page }) => {
      await open(page);
      await begin(page);
      await page.getByRole('button', { name: '顯示指板' }).click();
      // 跳到快結束的地方，把剩下的幾組在指板上點完
      await page.getByRole('slider', { name: '播放位置' }).fill('17');
      const result = page.locator('.practice-result');
      await expect(async () => {
        const target = page.locator('.fretboard-cell.target').first();
        if (await target.isVisible()) await target.click({ timeout: 500 });
        await expect(result).toBeVisible({ timeout: 300 });
      }).toPass({ timeout: 20_000, intervals: [50] });
      await phase(page, 'done');
      await expect(page.getByRole('button', { name: '結束練習' })).toBeVisible();
      await holdEsc(page);
      await ended(page);
      await expect(page.locator('.practice-result')).toHaveCount(0);
    });

    test('全螢幕：先離開全螢幕、還在練習，再按一次才結束', async ({ page }) => {
      await open(page);
      await begin(page);
      await play(page).click();
      await page.getByTestId('tab-tools').click();
      await page.getByRole('button', { name: '滿版' }).click();
      await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
      await page.getByTestId('tab-tools').click();
      await play(page).click();
      await phase(page, 'play');
      await holdEsc(page);
      await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);
      await settle(page);
      await phase(page, 'play');
      await esc(page);
      await ended(page);
    });
  });
}

test('TAB 指彈：沒有在練習時 Esc 不關設定、不收準備卡（照舊）', async ({ page }) => {
  await mockPianoApi(page);
  await page.addInitScript(() => localStorage.setItem('yt2midi.instrument', 'guitar'));
  await page.goto('/tab?demo=1');
  await expect(page.getByTestId('prepare-card')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('tab-tools').click();
  await esc(page);
  await settle(page);
  await expect(page.getByTestId('prepare-card')).toBeVisible();
  await expect(page.getByTestId('tab-tools')).toHaveAttribute('aria-expanded', 'true');
});

for (const inst of ['guitar', 'ukulele'] as const) {
  test(`和弦跟彈（${inst}）：設定先關（按著不放也只關設定），再按一次離開；數拍、暫停時也一樣`, async ({ page }) => {
    await mockPianoApi(page);
    await page.addInitScript((i) => {
      localStorage.setItem('yt2midi.instrument', i);
      localStorage.setItem('yt2midi.stringPrepare', JSON.stringify({ [i]: { passedAt: 1, tune: 'in' } }));
    }, inst);
    await page.goto('/chords/play?demo=twinkle');
    const root = page.getByTestId('chord-play');
    const stage = page.getByTestId('cp-stage');
    const left = async () => {
      await expect(stage).toHaveCount(0);
      await expect(root).toHaveAttribute('data-playing', 'false');
      await expect(page.locator('html')).not.toHaveClass(/cp-stage-open/);
      await expect(page).toHaveURL(/\/chords\/play\?demo=twinkle$/);
    };
    // 數預備拍時
    await page.getByTestId('cp-play').click();
    await expect(root).toHaveAttribute('data-countin', /\d/);
    await expect(page.getByTestId('cp-leave')).toHaveAttribute('aria-keyshortcuts', 'Escape');
    await esc(page);
    await left();
    // 設定開著
    await page.getByTestId('cp-play').click();
    await page.getByTestId('cp-settings-open').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await holdEsc(page);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await settle(page);
    await expect(stage).toBeVisible();
    // 暫停時
    await page.getByTestId('cp-play').click();
    await expect(root).toHaveAttribute('data-playing', 'false');
    await esc(page);
    await left();
  });
}

test('和弦跟彈全螢幕：先離開全螢幕，再按一次才離開練習', async ({ page }) => {
  await mockPianoApi(page);
  await page.addInitScript(() => localStorage.setItem('yt2midi.instrument', 'guitar'));
  await page.goto('/chords/play?demo=twinkle');
  await page.getByTestId('cp-play').click();
  await page.getByTestId('cp-settings-open').click();
  await page.getByRole('dialog').getByRole('button', { name: '滿版' }).click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await page.getByRole('dialog').getByRole('button', { name: '關閉' }).click();
  await holdEsc(page);
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);
  await settle(page);
  await expect(page.getByTestId('cp-stage')).toBeVisible();
  await esc(page);
  await expect(page.getByTestId('cp-stage')).toHaveCount(0);
});
