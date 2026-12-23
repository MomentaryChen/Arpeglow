/**
 * 鋼琴模式找曲子（/find，搜尋 MIDI）。一律無視窗；/api 全部用 page.route 擋掉，不會真的打 YouTube。
 * - 同意前不搜尋，同意視窗；同意後搜尋（不帶 instrument）。
 * - 結果清單：有附 MIDI 的先只看 MIDI、篩選（有 MIDI 連結 / 任何下載連結 / 授權明確）、排序、可能不相關的收起來、載入更多。
 * - 影片詳細：MIDI 連結、授權標記，點連結先做安全檢查；Esc 關閉。
 * - 沒有結果、API 錯誤、連不上伺服器。
 * console.error / pageerror 一律判失敗（API 錯誤的測試只放行那一個請求的 Failed to load resource）。
 */
import { expect, test, mockPianoApi, startAsPiano, video, type SearchPage } from './piano-helpers';
import type { Page } from '@playwright/test';

const QUERY = 'Canon in D';

const ITEMS = [
  video('midi1', 'Canon in D Piano Tutorial (MIDI)', {
    hasMidiLink: true,
    mentionsMidi: true,
    likeCount: 500,
    viewCount: 1000,
    publishedAt: '2026-01-01T00:00:00Z',
    links: [
      { url: 'https://example.com/canon.mid', host: 'example.com', label: 'MIDI 下載', kind: 'midi' },
      { url: 'https://example.org/about', host: 'example.org', label: '我的網站', kind: 'other' },
    ],
  }),
  video('midi2', 'Canon in D (Public Domain MIDI)', {
    hasMidiLink: true,
    trustedSource: true,
    likeCount: 100,
    viewCount: 50000,
    publishedAt: '2026-06-01T00:00:00Z',
    links: [{ url: 'https://www.mutopiaproject.org/canon.mid', host: 'www.mutopiaproject.org', label: 'Mutopia', kind: 'midi', trusted: true }],
  }),
  video('dl3', 'Canon in D Sheet Music', {
    hasDownloadLink: true,
    licenseHint: 'creative-commons',
    likeCount: 900,
    viewCount: 2000,
    publishedAt: '2025-01-01T00:00:00Z',
    links: [{ url: 'https://example.net/canon.pdf', host: 'example.net', label: 'PDF', kind: 'download' }],
  }),
  video('plain4', 'Canon in D Cover', { likeCount: null, viewCount: 10, publishedAt: '2024-01-01T00:00:00Z' }),
  video('off5', 'Something else entirely', { relevant: false }),
];

const titles = (page: Page) => page.locator('.results > ul.list .card .title');
const tab = (page: Page, name: string) => page.getByRole('tablist', { name: '篩選' }).getByRole('tab', { name: new RegExp(`^${name}`) });

async function search(page: Page, q = QUERY) {
  const box = page.getByRole('searchbox', { name: '搜尋歌名' }).first();
  await box.fill(q);
  await box.press('Enter');
}

test('同意前不搜尋：先跳出同意視窗；同意後才搜尋，結果只先列有 MIDI 的', async ({ page }) => {
  const calls = await mockPianoApi(page, { search: () => ({ items: ITEMS }) });
  await startAsPiano(page, { consented: false });
  await page.goto('/find');
  await expect(page.getByRole('heading', { level: 1, name: '找曲子' })).toBeVisible();

  await search(page);
  const consent = page.getByRole('dialog', { name: '使用前請先同意' });
  await expect(consent).toBeVisible();
  await expect(consent).toContainText(`即將搜尋：${QUERY}`);
  expect(calls.search).toHaveLength(0);
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.visitorId'))).toBeNull();

  // 取消：不搜尋
  await consent.getByRole('button', { name: '取消' }).click();
  await expect(consent).toHaveCount(0);
  expect(calls.search).toHaveLength(0);

  // 範例關鍵字也會先問；這次同意
  await page.getByRole('button', { name: 'Für Elise' }).click();
  await expect(consent).toContainText('即將搜尋：Für Elise');
  await consent.getByRole('button', { name: '我同意，開始搜尋' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '「Für Elise」的搜尋結果' })).toBeVisible();
  expect(calls.search).toHaveLength(1);
  expect(calls.search[0].searchParams.get('q')).toBe('Für Elise');
  // 鋼琴搜尋不帶樂器（吉他、烏克麗麗找譜才帶）
  expect(calls.search[0].searchParams.get('instrument')).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('yt2midi.consent'))).toBe('1');

  // 有附 MIDI 的相關影片：先只看「有 MIDI 連結」
  await expect(tab(page, '有 MIDI 連結')).toHaveAttribute('aria-selected', 'true');
  await expect(titles(page)).toHaveText(['Canon in D (Public Domain MIDI)', 'Canon in D Piano Tutorial (MIDI)']);
  await expect(page.locator('.results-meta')).toContainText('找到 4 部相關影片，其中 2 部附 MIDI 連結（另有 1 部可能不相關）');
  // 同意之後才記錄使用紀錄
  await expect.poll(() => calls.track.some((t) => t.type === 'page_view')).toBe(true);
});

test('篩選、排序、可能不相關的影片、載入更多', async ({ page }) => {
  const calls = await mockPianoApi(page, {
    search: (url) =>
      url.searchParams.get('pageToken') === 'p2'
        ? { items: [video('more6', 'Canon in D Easy MIDI', { hasMidiLink: true, likeCount: 50, viewCount: 20 })], nextPageToken: null }
        : { items: ITEMS, nextPageToken: 'p2' },
  });
  await startAsPiano(page);
  await page.goto('/find');
  await search(page);
  await expect(page.getByRole('heading', { level: 1, name: `「${QUERY}」的搜尋結果` })).toBeVisible();

  // 每個篩選的數量（只算相關的）
  await expect(tab(page, '全部')).toContainText('4');
  await expect(tab(page, '有 MIDI 連結')).toContainText('2');
  await expect(tab(page, '有任何下載連結')).toContainText('3');
  await expect(tab(page, '授權明確')).toContainText('2');

  await tab(page, '授權明確').click();
  await expect(titles(page)).toHaveText(['Canon in D (Public Domain MIDI)', 'Canon in D Sheet Music']);
  await expect(page.locator('.results > ul.list .card').first()).toContainText('自由授權網站連結');

  // 全部：推薦排序（相關 → 授權明確 → 有 MIDI → 讚數）
  await tab(page, '全部').click();
  await expect(titles(page)).toHaveText([
    'Canon in D (Public Domain MIDI)',
    'Canon in D Sheet Music',
    'Canon in D Piano Tutorial (MIDI)',
    'Canon in D Cover',
  ]);
  const sort = page.getByRole('combobox', { name: '排序' });
  await sort.selectOption('likes');
  await expect(titles(page)).toHaveText(['Canon in D Sheet Music', 'Canon in D Piano Tutorial (MIDI)', 'Canon in D (Public Domain MIDI)', 'Canon in D Cover']);
  await sort.selectOption('views');
  await expect(titles(page)).toHaveText(['Canon in D (Public Domain MIDI)', 'Canon in D Sheet Music', 'Canon in D Piano Tutorial (MIDI)', 'Canon in D Cover']);
  await sort.selectOption('newest');
  await expect(titles(page)).toHaveText(['Canon in D (Public Domain MIDI)', 'Canon in D Piano Tutorial (MIDI)', 'Canon in D Sheet Music', 'Canon in D Cover']);

  // 跟歌名對不上的影片收起來
  const offTopic = page.getByRole('button', { name: `顯示 1 部可能和「${QUERY}」無關的影片` });
  await offTopic.click();
  await expect(page.locator('.off-topic .card')).toHaveCount(1);
  await expect(page.locator('.off-topic .card')).toContainText('Something else entirely');
  await page.getByRole('button', { name: /^收起/ }).click();
  await expect(page.locator('.off-topic .card')).toHaveCount(0);

  // 載入更多：第二頁接在後面
  await page.getByRole('button', { name: '載入更多影片' }).click();
  await expect(tab(page, '全部')).toContainText('5');
  await expect(titles(page)).toHaveCount(5);
  await expect(page.getByText('已經是全部的結果了')).toBeVisible();
  expect(calls.search).toHaveLength(2);
  expect(calls.search[1].searchParams.get('pageToken')).toBe('p2');
  expect(calls.search[1].searchParams.get('page')).toBe('2');
});

test('影片詳細：MIDI 與下載連結、授權標記，點連結先做安全檢查；Esc 關閉', async ({ page }) => {
  const calls = await mockPianoApi(page, { search: () => ({ items: ITEMS }) });
  await startAsPiano(page);
  await page.goto('/find');
  await search(page);
  await page.locator('.results > ul.list .card', { hasText: 'Canon in D (Public Domain MIDI)' }).click();

  const dialog = page.getByRole('dialog', { name: '影片詳細資訊' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { level: 2, name: 'Canon in D (Public Domain MIDI)' })).toBeVisible();
  const side = dialog.getByRole('complementary', { name: 'MIDI 與下載連結' });
  await expect(side).toContainText('共 1 個（1 個 MIDI）');
  await expect(side.locator('.dl-item')).toHaveCount(1);
  await expect(side.locator('.dl-item')).toContainText('www.mutopiaproject.org');
  await expect(dialog.locator('.license-box')).toContainText('自由授權網站連結');
  await expect(dialog.locator('.license-box')).toContainText('僅代表作者的聲明');
  await expect.poll(() => calls.track.some((t) => t.type === 'video_select' && t.videoId === 'midi2')).toBe(true);

  // 點 MIDI 連結：先開「即將離開本站」做安全檢查
  await side.getByRole('button', { name: /Mutopia/ }).click();
  const gate = page.getByRole('dialog', { name: '即將離開本站' });
  await expect(gate).toBeVisible();
  const go = gate.getByRole('link', { name: '前往' });
  await expect(go).toHaveAttribute('href', 'https://www.mutopiaproject.org/canon.mid');
  await expect(go).toHaveAttribute('target', '_blank');
  // 開發模式的 StrictMode 會讓檢查跑兩次，只看問了哪些網址
  expect(new Set(calls.linkChecks)).toEqual(new Set(['https://www.mutopiaproject.org/canon.mid']));
  await gate.getByRole('button', { name: '取消' }).click();
  await expect(gate).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  // 有其他連結的影片：其他連結另外收起來
  await page.locator('.results > ul.list .card', { hasText: 'Canon in D Piano Tutorial (MIDI)' }).click();
  await expect(dialog.locator('.other-links summary')).toHaveText('其他連結（1）');
  await dialog.getByRole('button', { name: '關閉' }).click();
  await expect(dialog).toHaveCount(0);
});

test('沒有結果：顯示「沒有找到相關影片」', async ({ page }) => {
  await mockPianoApi(page, { search: (): SearchPage => ({ items: [] }) });
  await startAsPiano(page);
  await page.goto('/find');
  await search(page, 'zzzz no such song');
  await expect(page.getByRole('heading', { level: 1, name: '「zzzz no such song」的搜尋結果' })).toBeVisible();
  await expect(page.getByText('沒有找到相關影片')).toBeVisible();
  // 找不到 MIDI 的備案：把音檔轉成 MIDI（Beta）
  await expect(page.getByTestId('transcribe-fallback').getByRole('link', { name: '把音檔轉成 MIDI' })).toHaveAttribute('href', '/transcribe');
  await expect(page.locator('.results-meta')).toContainText('找到 0 部相關影片');
  await expect(page.locator('.results .card')).toHaveCount(0);
});

test('有結果但都沒有 MIDI：顯示全部，提示可以用音檔轉 MIDI', async ({ page }) => {
  await mockPianoApi(page, { search: () => ({ items: [ITEMS[3]] }) });
  await startAsPiano(page);
  await page.goto('/find');
  await search(page);
  await expect(tab(page, '全部')).toHaveAttribute('aria-selected', 'true');
  await expect(titles(page)).toHaveText(['Canon in D Cover']);
  await expect(page.locator('.no-midi-note')).toContainText('目前載入的相關影片都沒有附 MIDI 連結');
  await expect(page.locator('.no-midi-note')).toContainText('找不到 MIDI？把音檔轉成 MIDI（Beta，準確度有限）');
  await page.locator('.no-midi-note').getByRole('link', { name: '把音檔轉成 MIDI' }).click();
  await expect(page).toHaveURL(/\/transcribe$/);
  await expect(page.getByRole('heading', { level: 1, name: /音檔轉 MIDI/ })).toBeVisible();
});

test('搜尋失敗：額度用完顯示訊息；連不上伺服器顯示「無法連線」', async ({ page, consoleGuard }) => {
  // 這兩個是故意的：瀏覽器會為失敗的請求印 Failed to load resource，只放行搜尋這個網址
  consoleGuard.allow(/Failed to load resource.* @ http:\/\/localhost:\d+\/api\/search\?/);
  let n = 0;
  await mockPianoApi(page, {
    search: () => (route) =>
      ++n === 1
        ? route.fulfill({ status: 429, json: { error: 'QUOTA_EXCEEDED', message: '今天的搜尋額度已用完', retryAfterSec: 600 } })
        : route.abort('failed'),
  });
  await startAsPiano(page);
  await page.goto('/find');
  await search(page);
  await expect(page.locator('main .error')).toContainText('今天的搜尋額度已用完（約 10 分鐘後）');
  await expect(page.locator('.results .card')).toHaveCount(0);

  await search(page, 'Clair de Lune');
  await expect(page.locator('main .error')).toContainText('無法連線到伺服器，請稍後再試');
  await expect(page.locator('.results .card')).toHaveCount(0);
});
