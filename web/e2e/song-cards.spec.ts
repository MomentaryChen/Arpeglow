/**
 * 選歌的兩列譜（components/songShelf）：「接著練」一疊、「全部」一條。鋼琴在 /midi，吉他、烏克麗麗在 /chords。
 * 一律無視窗，不需要後端。觸控的滑動用 CDP 送真的觸控手勢（Chromium）；真的手機、平板沒有測。
 */
import type { Locator, Page } from '@playwright/test';
import { LESSON_SONG_KEYS } from '../../packages/midi-core/src/courseSongKeys';
import { expect, midiFixture, test } from './piano-helpers';

const pile = (page: Page) => page.getByTestId('shelf-pile');
const strip = (page: Page) => page.getByTestId('shelf-strip');
const tabs = (page: Page) => page.getByRole('group', { name: '跳到' }).getByRole('button');
const by = (page: Page, name: string) => page.getByRole('group', { name: '隔板依什麼分' }).getByRole('button', { name, exact: true });
const card = (page: Page, title: string) => strip(page).getByRole('listitem').filter({ has: page.getByTitle(`開啟 ${title}`) });
const scrollX = (l: Locator) => l.evaluate((el) => el.scrollLeft);
/** 停下來了：連續幾次量到一樣的位置 */
async function settled(l: Locator) {
  await l.evaluate(
    (el) =>
      new Promise<void>((done) => {
        let last = -1;
        let same = 0;
        const t = setInterval(() => {
          same = el.scrollLeft === last ? same + 1 : 0;
          last = el.scrollLeft;
          if (same >= 5) (clearInterval(t), done());
        }, 60);
      }),
  );
  return scrollX(l);
}
/** 釘在最左邊的隔板是哪一組 */
const pinned = (page: Page) =>
  strip(page).evaluate((box) => {
    const x = box.getBoundingClientRect().left;
    return [...box.querySelectorAll('.shelf-divider')].filter((d) => Math.abs(d.getBoundingClientRect().left - x) < 3).at(-1)?.querySelector('b')?.textContent;
  });
const current = (page: Page) => page.locator('.shelf-tabs [aria-current]');
const overflow = (page: Page) =>
  page.evaluate(() => {
    scrollTo(500, 0);
    return scrollX;
  });

async function start(page: Page, instrument: 'piano' | 'guitar' | 'ukulele', local: Record<string, unknown> = {}) {
  await page.route('**/api/**', (r) => r.fulfill({ json: {} }));
  await page.addInitScript(
    ([inst, values]) => {
      if (sessionStorage.getItem('e2e.seeded')) return;
      sessionStorage.setItem('e2e.seeded', '1');
      localStorage.setItem('yt2midi.instrument', inst);
      for (const [k, v] of Object.entries(values)) localStorage.setItem(k, JSON.stringify(v));
    },
    [instrument, local] as const,
  );
}

/** 直接寫進資料庫（跟 App 一樣的版本與 object store） */
async function put(page: Page, db: string, stores: Record<string, { keyPath: string; rows: unknown[] }>) {
  await page.evaluate(
    async ([name, all]) => {
      const d = await new Promise<IDBDatabase>((resolve, reject) => {
        const r = indexedDB.open(name, 1);
        r.onupgradeneeded = () => {
          for (const [s, { keyPath }] of Object.entries(all)) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath });
        };
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      const tx = d.transaction(Object.keys(all), 'readwrite');
      for (const [s, { rows }] of Object.entries(all)) for (const row of rows as { bytes?: number[] }[]) tx.objectStore(s).put(row.bytes ? { ...row, bytes: new Uint8Array(row.bytes) } : row);
      await new Promise((ok, no) => ((tx.oncomplete = ok), (tx.onerror = no)));
      d.close();
    },
    [db, stores] as const,
  );
}

const DAY = 86_400_000;
const song = (i: number, name: string, x: Record<string, unknown> = {}) => ({ key: `k${i}`, name, source: 'file', size: 4, noteCount: 10 + i, duration: 60 + i, addedAt: Date.now() - i * DAY, openedAt: Date.now() - i * DAY, pinned: false, ...x });

async function piano(page: Page, songs: ReturnType<typeof song>[], local: Record<string, unknown> = {}) {
  await start(page, 'piano', local);
  await page.goto('/intro');
  await put(page, 'yt2midi', { songs: { keyPath: 'key', rows: songs }, songData: { keyPath: 'key', rows: songs.map((s) => ({ key: s.key, bytes: [...midiFixture()] })) } });
  await page.goto('/midi');
  await expect(strip(page)).toBeVisible({ timeout: 20_000 });
}
const PIANO = [song(0, '卡農 Canon in D.mid'), song(1, '月光.mid', { source: 'recording' }), song(2, 'River Flows in You.mid', { source: 'transcription' }), song(3, '土耳其進行曲.mid'), song(4, '夢中的婚禮.mid')];
/** 課程：第 1 課完成（熟了），第 2 課只有六成（練習中） */
const COURSE = { 'yt2midi.courseProgress': { 'piano-hot-cross-buns': { at: Date.now() - DAY, score: 0.95, mode: 'wait' }, 'piano-mary': { at: Date.now() - DAY, score: 0.6, mode: 'wait' } } };

async function strings(page: Page, instrument: 'guitar' | 'ukulele', sheets: { id: string; title: string; text: string }[], pct?: number) {
  await start(page, instrument, {
    'yt2midi.weakSpots': { chords: { [`${instrument}|sheet:a`]: { sig: 's', at: Date.now(), changes: [{ from: 'Em', to: 'C', index: 2, bad: 4, total: 5 }] } }, tabs: {} },
  });
  await page.goto('/intro');
  await put(page, 'arpeglow-chord-sheets', { sheets: { keyPath: 'id', rows: sheets.map((s) => ({ ...s, createdAt: 1, updatedAt: 1 })) } });
  const session = { durationSec: 30, tempo: 80, mic: true, changes: 4, onTime: 2, early: 1, late: 1, missed: 0 };
  await put(page, 'arpeglow-chord-practice', { sessions: { keyPath: 'id', rows: pct === undefined ? [] : [{ ...session, id: 's1', sheetId: 'a', title: sheets[0].title, instrument, startedAt: Date.now() - 1000, onTimePct: pct }] } });
  await put(page, 'arpeglow-tab-files', { files: { keyPath: 'id', rows: [{ id: 't1', name: '愛的羅曼史.gp', kind: 'tab', size: 4, bytes: [], track: null, addedAt: 1, openedAt: Date.now() - DAY }] } });
  await page.goto('/chords');
  await expect(strip(page)).toBeVisible({ timeout: 20_000 });
}
const SHEETS = [
  { id: 'a', title: '小幸運', text: '{key: G}\n[G]我聽見[D]雨滴[Em]落在[C]草地' },
  { id: 'b', title: '童話', text: '{key: C}\n[C]忘了[G]有多久' },
];

test('鋼琴：最上面是剛練的，全部一條；隔板可以換分法，沒有一首不見', async ({ page }) => {
  await piano(page, PIANO, COURSE);
  await expect(page.getByTestId('continue-song')).toContainText('卡農');
  await expect(page.getByTestId('continue-song')).toContainText('開始練');
  const all = strip(page).getByRole('listitem');
  await expect(all).toHaveCount(15); // 5 首加 10 課
  await expect(tabs(page)).toHaveText(['還沒練13', '練習中1', '熟了1']);
  await expect(card(page, '熱十字麵包 Hot Cross Buns')).toContainText('熟了');
  await expect(card(page, '瑪莉有隻小綿羊 Mary Had a Little Lamb')).toContainText('練習中');

  await by(page, '來源').click();
  await expect(tabs(page)).toHaveText(['檔案3', '錄音1', '轉譜1', '課程10']);
  await expect(all).toHaveCount(15);
  await expect(by(page, '種類')).toHaveCount(0);
});

test('索引標籤跳到那一組，捲動時跟著換；每一片隔板都捲得到最左邊', async ({ page }) => {
  await piano(page, PIANO, COURSE);
  await by(page, '來源').click();
  for (const name of ['課程', '檔案', '轉譜', '錄音']) {
    await tabs(page).filter({ hasText: name }).click();
    await settled(strip(page));
    await expect(current(page)).toContainText(name);
    expect(await pinned(page)).toBe(name);
  }
  // 自己捲：一路上標籤都等於釘住的隔板
  for (let i = 0; i < 6; i++) {
    await strip(page).evaluate((el, x) => el.scrollTo({ left: x, behavior: 'instant' }), i * 700);
    await settled(strip(page));
    await expect(current(page)).toContainText((await pinned(page))!);
  }
  await expect(current(page)).toContainText('課程');
});

test('鍵盤：一條只有一張在 Tab 順序裡，左右鍵、Home、End 換張，焦點看得到', async ({ page }) => {
  await piano(page, PIANO);
  const open = strip(page).locator('.shelf-open');
  await expect(strip(page).locator('.shelf-open[tabindex="0"]')).toHaveCount(1);
  await open.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(open.nth(1)).toBeFocused();
  await page.keyboard.press('End');
  await expect(open.last()).toBeFocused();
  await settled(strip(page));
  await expect(open.last()).toBeInViewport({ ratio: 0.99 });
  expect(await page.evaluate(() => getComputedStyle(document.activeElement!, '::after').outlineStyle)).toBe('solid');
  await page.keyboard.press('Home');
  await expect(open.first()).toBeFocused();
  // 一疊也一樣
  await page.getByTestId('continue-song').focus();
  await page.keyboard.press('ArrowRight');
  await settled(pile(page));
  await expect(page.getByTestId('continue-song')).toContainText('月光');
  await expect(page.getByTestId('continue-song')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('song-title')).toHaveText('月光');
});

test('上一張、下一張：到頭就不出現；翻到底後面還疊著別張', async ({ page }) => {
  await piano(page, PIANO);
  const prev = page.getByRole('button', { name: '接著練：上一張' });
  const next = page.getByRole('button', { name: '接著練：下一張' });
  await expect(prev).toBeHidden();
  for (let i = 0; i < 8 && (await next.isVisible()); i++) {
    await next.click();
    await settled(pile(page));
  }
  await expect(next).toBeHidden();
  await expect(prev).toBeVisible();
  const front = (await page.getByTestId('continue-song').boundingBox())!;
  const rights = await pile(page).getByRole('listitem').evaluateAll((l) => l.map((e) => e.getBoundingClientRect().right));
  expect(rights.filter((r) => r > front.x + front.width + 40).length).toBeGreaterThan(1);
});

test('釘選排到那一組最前面，課程也能釘，重新整理還在；刪除先確認，焦點留在清單裡', async ({ page }) => {
  await piano(page, PIANO);
  const first = strip(page).getByRole('listitem').first();
  await page.getByRole('button', { name: '釘選 小星星 Twinkle Twinkle Little Star' }).click();
  await expect(first).toContainText('小星星');
  await page.getByRole('button', { name: '釘選 夢中的婚禮.mid' }).click();
  await expect(first).toContainText('夢中的婚禮');
  await expect(page.getByRole('button', { name: '取消釘選 夢中的婚禮.mid' })).toBeFocused();
  await page.reload();
  await expect(first).toContainText('夢中的婚禮');
  await expect(page.getByRole('button', { name: /^取消釘選/ })).toHaveCount(2);

  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: '刪除 夢中的婚禮.mid' }).click();
  await expect(card(page, '夢中的婚禮.mid')).toHaveCount(0);
  await expect(first).toContainText('小星星');
  await expect(first.locator('.shelf-open')).toBeFocused();
});

test('曲子多的時候可以用名字找', async ({ page }) => {
  await piano(page, Array.from({ length: 13 }, (_, i) => song(i, `曲子 ${i}.mid`)));
  await page.getByRole('searchbox', { name: '找我的曲子' }).fill('曲子 12');
  await expect(strip(page).getByRole('listitem')).toHaveCount(1);
  await page.getByRole('searchbox', { name: '找我的曲子' }).fill('沒有這首');
  await expect(page.getByText('沒有曲名包含「沒有這首」的曲子。')).toBeVisible();
});

test('空的曲庫：示範曲和第一課；兩首的曲庫照樣排', async ({ page }) => {
  await start(page, 'piano');
  await page.goto('/midi');
  await expect(page.getByRole('heading', { name: '還沒有曲子，先從這裡開始' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('continue-song')).toContainText('歡樂頌');
  await expect(strip(page)).toHaveCount(0);
  await page.getByRole('button', { name: /熱十字麵包.*開始上課/ }).click();
  await expect(page.getByTestId('song-title')).toContainText('熱十字麵包');
});

test('兩首：最上面是剛開的', async ({ page }) => {
  await piano(page, PIANO.slice(0, 2));
  await expect(page.getByTestId('continue-song')).toContainText('卡農');
  await expect(pile(page).getByRole('listitem')).toHaveCount(3); // 兩首加下一課
});

test('滑鼠按住拖：兩列都會捲、停在一張上、不會打開；一般的點照樣打開', async ({ page }) => {
  await piano(page, PIANO);
  for (const row of [strip(page), pile(page)]) {
    const b = (await row.boundingBox())!;
    const y = b.y + b.height / 2;
    await expect(row).toHaveCSS('cursor', 'grab');
    await page.mouse.move(b.x + 600, y);
    await page.mouse.down();
    await page.mouse.move(b.x + 590, y);
    await expect(row).toHaveAttribute('data-dragging', 'true');
    await page.mouse.move(b.x + 250, y, { steps: 8 });
    expect(await scrollX(row)).toBeGreaterThan(300);
    await page.mouse.up();
    await expect(row).not.toHaveAttribute('data-dragging', 'true');
    const x = await settled(row);
    expect(x).toBeGreaterThan(200);
    await expect(page.getByTestId('piano-library')).toBeVisible();
    expect(await page.evaluate(() => String(getSelection()))).toBe('');
    // snap 打開之後位置不再動
    await page.waitForTimeout(800);
    expect(Math.abs((await scrollX(row)) - x)).toBeLessThan(2);
    await expect(row).not.toHaveCSS('scroll-snap-type', 'none');
  }
  // 停在一張上：有一張的左邊正好接在隔板後面
  const gap = await strip(page).evaluate((box) => {
    const x = box.getBoundingClientRect().left + parseFloat(getComputedStyle(box).scrollPaddingLeft);
    return Math.min(...[...box.querySelectorAll('.shelf-card')].map((c) => Math.abs(c.getBoundingClientRect().left - x)));
  });
  expect(gap).toBeLessThan(2);
  await expect(page.getByTestId('continue-song')).not.toContainText('卡農');

  // 直的滾輪捲頁面，不是捲這一列
  const before = await scrollX(strip(page));
  const b = (await strip(page).boundingBox())!;
  await page.mouse.move(b.x + 400, b.y + 100);
  await page.mouse.wheel(0, 200);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(50);
  expect(await scrollX(strip(page))).toBe(before);

  // 動一點點（4 px）還是點
  await page.evaluate(() => scrollTo(0, 0));
  const c = (await page.getByTestId('continue-song').boundingBox())!;
  await page.mouse.move(c.x + 100, c.y + 60);
  await page.mouse.down();
  await page.mouse.move(c.x + 104, c.y + 60);
  await page.mouse.up();
  await expect(page.getByTestId('song-title')).toBeVisible();
});

test('吉他：和弦與 TAB 一樣重；接著練直接到最卡的換和弦；刪掉和弦譜可以復原', async ({ page }) => {
  await strings(page, 'guitar', SHEETS, 70);
  const front = page.getByTestId('continue-song');
  await expect(front).toContainText('小幸運');
  await expect(front).toContainText('練這裡：Em → C');
  await expect(front).toHaveAttribute('href', '/chords/play?id=a&change=3');
  // 第二張是另一種
  await expect(pile(page).getByRole('listitem').nth(1)).toContainText('愛的羅曼史');
  await expect(tabs(page)).toHaveText([/^和弦\d+$/, /^TAB\d+$/]);
  await expect(card(page, '小幸運').locator('.shelf-open')).toHaveAttribute('href', '/chords/play?id=a');
  await by(page, '熟悉度').click();
  await expect(tabs(page).first()).toContainText('還沒練');
  await expect(page.locator('[data-group=learning]').getByRole('listitem')).toHaveCount(1);

  await page.getByRole('button', { name: '童話 的其他動作' }).click();
  await expect(card(page, '童話').getByRole('link', { name: '編輯〈童話〉' })).toHaveAttribute('href', '/chords/edit?id=b');
  await page.getByRole('button', { name: '刪除〈童話〉' }).click();
  await expect(card(page, '童話')).toHaveCount(0);
  await page.getByRole('button', { name: '復原' }).click();
  await expect(card(page, '童話')).toHaveCount(1);
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: '刪除 愛的羅曼史' }).click();
  await expect(card(page, '愛的羅曼史')).toHaveCount(0);
});

test('烏克麗麗：先唱歌，卡片上是第一句歌詞；TAB 的卡片小一點', async ({ page }) => {
  await strings(page, 'ukulele', SHEETS, 92);
  await expect(page.getByTestId('continue-song')).toContainText('我聽見雨滴落在草地');
  await expect(page.getByTestId('continue-song')).toContainText('最好 92%');
  await expect(tabs(page).first()).toContainText('和弦');
  const chord = (await card(page, '小幸運').boundingBox())!;
  const tab = (await card(page, '愛的羅曼史').boundingBox())!;
  expect(tab.width).toBeLessThan(chord.width * 0.85);
});

for (const [name, width, height] of [
  ['平板直放', 820, 1180],
  ['平板橫放', 1180, 820],
  ['小平板直放', 768, 1024],
  ['手機', 375, 812],
] as const) {
  test.describe(`${name} ${width}×${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true });

    test('手指左右滑：兩列都會動、停在一張上；上下滑捲頁面；頁面不會左右捲', async ({ page }) => {
      await piano(page, PIANO);
      expect(await overflow(page)).toBe(0);
      // 下一張露出來；上一張／下一張的按鈕不蓋到譜
      const right = await strip(page).evaluate((b) => b.getBoundingClientRect().right);
      expect(await strip(page).locator('.shelf-card').evaluateAll((l, r) => l.some((c) => c.getBoundingClientRect().left < r - 8 && c.getBoundingClientRect().right > r), right)).toBe(true);
      const cdp = await page.context().newCDPSession(page);
      const swipe = async (l: Locator, dx: number, dy: number, from: number) => {
        const b = (await l.boundingBox())!;
        const [x, y] = [b.x + b.width * from, b.y + 60];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        for (let i = 1; i <= 15; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 15, y: y + (dy * i) / 15 }] });
        // 停一下再放開：無視窗的 Chromium 對甩出去的合成觸控不做 snap（空白頁上的一般 snap 盒子也一樣）
        await page.waitForTimeout(200);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      };
      // 從不同的地方起手：卡片上、隔板上（一條的最左邊）、露出來的那幾張上
      for (const [row, from] of [[strip(page), 0.9], [strip(page), 0.06], [pile(page), 0.7], [pile(page), 0.9]] as const) {
        await row.evaluate((el) => el.scrollTo({ left: 0, behavior: 'instant' }));
        await settled(row);
        // 隔板釘在最左邊，往左沒有路：先捲過去，再從隔板上往右滑回來
        const back = from < 0.1;
        if (back) await row.evaluate((el) => el.scrollTo({ left: 1200, behavior: 'instant' }));
        const x0 = await settled(row);
        await swipe(row, width * (back ? 0.55 : -0.55), 0, from);
        expect(((await settled(row)) - x0) * (back ? -1 : 1), `從 ${from} 起手`).toBeGreaterThan(100);
        await expect(page.getByTestId('piano-library')).toBeVisible();
      }
      // 一疊用 mandatory snap：停下來時正好是一張
      const off = await pile(page).evaluate((el) => {
        const step = el.querySelectorAll<HTMLElement>('.shelf-snap')[1].offsetLeft;
        return Math.abs(el.scrollLeft / step - Math.round(el.scrollLeft / step));
      });
      expect(off).toBeLessThan(0.02);
      await expect(page.getByTestId('continue-song')).not.toContainText('卡農');

      await swipe(strip(page), 0, -200, 0.5);
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(50);
    });

    test('點一下照樣打開', async ({ page }) => {
      await strings(page, 'guitar', SHEETS, 70);
      expect(await overflow(page)).toBe(0);
      await page.getByTestId('continue-song').tap();
      await expect(page).toHaveURL(/\/chords\/play\?id=a&change=3$/);
    });
  });
}

/** 手機直放：頁面的動作固定在下緣。卡片的下緣要在動作列的上緣之上 */
const box = async (l: Locator) => {
  const b = (await l.boundingBox())!;
  return { top: b.y, bottom: b.y + b.height };
};
async function expectClear(page: Page, target: Locator) {
  const bar = await box(page.locator('.shelf-actions'));
  const header = await box(page.getByRole('banner'));
  await expect
    .poll(async () => {
      const b = await box(target);
      return b.top >= header.bottom && b.bottom <= bar.top;
    }, { message: `卡片要在頁首（${header.bottom}）與動作列（${bar.top}）之間` })
    .toBe(true);
}
for (const [width, height] of [
  [360, 640],
  [375, 812],
  [414, 896],
] as const) {
  test.describe(`手機的動作列 ${width}×${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true });

    for (const instrument of ['piano', 'guitar', 'ukulele'] as const) {
      test(`${instrument}：「全部」的卡片不會被蓋住`, async ({ page }) => {
        if (instrument === 'piano') await piano(page, PIANO, COURSE);
        else await strings(page, instrument, SHEETS, 70);
        const first = strip(page).getByRole('listitem').first();
        await expectClear(page, pile(page).getByRole('listitem').first());
        // 640 高放不下兩列：按索引標籤就捲上來；其他尺寸一打開就整張看得到
        if (height > 700) await expectClear(page, first);
        await tabs(page).first().tap();
        await expectClear(page, first);
        // 鍵盤（外接鍵盤、輔助功能）移到卡片上：同一張的按鈕也看得到
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
        await page.getByRole('group', { name: '隔板依什麼分' }).getByRole('button').last().focus();
        await page.keyboard.press('Tab');
        await expect(first.locator('.shelf-open')).toBeFocused();
        await expectClear(page, first);
        // 內容沒有掉出最上面那張
        const front = page.getByTestId('continue-song');
        expect(await front.evaluate((e) => [...e.querySelectorAll('.shelf-face > *')].every((x) => x.getBoundingClientRect().bottom <= e.getBoundingClientRect().bottom))).toBe(true);
        // 捲到底：頁尾在動作列上面
        await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
        const [footer, bar] = [await box(page.getByRole('contentinfo')), await box(page.locator('.shelf-actions'))];
        expect(footer.bottom).toBeLessThanOrEqual(bar.top + 1);
      });
    }
  });
}

test('課名、兩行曲名、英文名、和弦都有的卡片：和弦那一行整行看得到', async ({ page }) => {
  await strings(page, 'guitar', SHEETS);
  for (const size of [{ width: 375, height: 812 }, { width: 1280, height: 720 }]) {
    await page.setViewportSize(size);
    const cut = await strip(page).locator('.shelf-say.chords').evaluateAll((l) => l.filter((e) => e.scrollHeight > e.clientHeight + 1).map((e) => e.textContent));
    expect(cut).toEqual([]);
  }
});

for (const [instrument, id, title] of [
  ['guitar', 'guitar-tab-frere-jacques', '兩隻老虎'],
  ['ukulele', 'ukulele-tab-lightly-row', '小蜜蜂'],
] as const) {
  test(`${instrument}：TAB 課從最弱的一段接著練，/tab 設好循環；從「全部」開就是整首`, async ({ page }) => {
    await start(page, instrument, {
      'yt2midi.weakSpots': { chords: {}, tabs: { [`${instrument}|${LESSON_SONG_KEYS[id]}|melody|rhythm`]: { sig: 's', at: Date.now(), s: [1, 0.4] } } },
    });
    await page.goto('/chords');
    const front = page.getByTestId('continue-song');
    await expect(front).toContainText(title, { timeout: 20_000 });
    await expect(front).toContainText('練這裡：第 2 段');
    await expect(front).toHaveAttribute('href', `/tab?lesson=${id}&section=2&part=melody&mode=rhythm`);
    await expect(strip(page).locator(`[data-id="lesson:${id}"] .shelf-open`)).toHaveAttribute('href', `/tab?lesson=${id}`);
    await front.click();
    const note = page.getByTestId('tab-loop-note');
    await expect(note).toContainText('開始後會循環', { timeout: 20_000 });
    await expect(note).not.toContainText('循環 0:00');
    await expect(page.locator('.midi-info')).toContainText('入門課程第');
    await expect(page).toHaveURL(new RegExp(`/tab\\?lesson=${id}$`));

    await page.goto(`/tab?lesson=${id}`);
    await expect(page.locator('.midi-info')).toContainText('入門課程第', { timeout: 20_000 });
    await expect(note).toHaveCount(0);
  });
}
