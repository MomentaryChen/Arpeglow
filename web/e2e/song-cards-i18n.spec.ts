/** 選歌的兩列譜（/midi、/chords）的語言：沒有寫死的字（假語言）；英文比較長，卡片、索引標籤、隔板不能撐破。docs/i18n.md */
import type { Page } from '@playwright/test';
import { openPseudo, unmarkedText, type UnmarkedOptions } from './i18n-helpers';
import { expect, test } from './piano-helpers';

// 曲名、歌詞、和弦；課程與備份、紀錄是別的元件，之後才翻譯
const OPTIONS: UnmarkedOptions = { skip: ['.shelf-title strong', '.shelf-title-tail', '.shelf-queue-side', '.shelf-say', '.shelf-first-text', '.course', '.my-songs-actions', '.practice-records', '.practice-line', 'code'] };
/** 頁面自己的那一塊；頁首、頁尾另外測 */
const roots = { piano: '.pf-library', guitar: '.practice-hub', ukulele: '.practice-hub' };

async function open(page: Page, instrument: keyof typeof roots, practised: boolean, query = '') {
  await page.route('**/api/**', (r) => r.fulfill({ json: {} }));
  const first = { piano: 'piano-hot-cross-buns', guitar: 'guitar-drunken-sailor', ukulele: 'ukulele-mary' }[instrument];
  await page.addInitScript(
    ([inst, id]) => {
      localStorage.setItem('yt2midi.instrument', inst);
      if (id) localStorage.setItem('yt2midi.courseProgress', JSON.stringify({ [id]: { at: Date.now() - 3 * 86_400_000, score: 0.6, mode: 'wait' } }));
    },
    [instrument, practised ? first : ''],
  );
  await page.goto(`${instrument === 'piano' ? '/midi' : '/chords'}${query}`);
  await expect(page.getByTestId('continue-song')).toBeVisible({ timeout: 20_000 });
}

for (const instrument of ['piano', 'guitar', 'ukulele'] as const) {
  for (const practised of [false, true]) {
    test(`${instrument}${practised ? '' : '（空的）'}：沒有寫死的字`, async ({ page }) => {
      await openPseudo(page);
      await open(page, instrument, practised);
      const text = await unmarkedText(page, { ...OPTIONS, root: roots[instrument] });
      // 課程的曲名在標籤裡：只有曲名沒有記號的不算
      expect(text.filter((s) => !/\[(aria-label|title)\]/.test(s))).toEqual([]);
    });
  }

  for (const [width, height] of [
    [1440, 900],
    [820, 1180],
    [360, 780],
  ]) {
    test(`${instrument} 英文 ${width}×${height}：標籤、隔板、按鈕都放得下`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page, instrument, true, '?lang=en');
      await expect(page.getByRole('heading', { name: 'Carry on' })).toBeVisible();
      for (const by of await page.getByRole('group', { name: 'Group by' }).getByRole('button').all()) {
        await by.click();
        const bad = await page.evaluate(() => {
          const out: string[] = [];
          if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.push('page');
          for (const d of document.querySelectorAll<HTMLElement>('.shelf-divider')) {
            const [b, n] = [...d.children].map((e) => e.getBoundingClientRect());
            if (b.bottom > n.top || d.scrollHeight > d.clientHeight) out.push(`divider ${d.textContent}`);
          }
          const front = document.querySelector('[data-testid=continue-song]')!;
          const box = front.getBoundingClientRect();
          for (const e of front.querySelectorAll('.shelf-face > *')) {
            const r = e.getBoundingClientRect();
            if (r.bottom > box.bottom || r.right > box.right) out.push(`front ${e.className}`);
          }
          return out;
        });
        expect(bad).toEqual([]);
      }
    });
  }
}
