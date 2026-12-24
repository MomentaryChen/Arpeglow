/**
 * 每種語言一份的長文（docs/i18n.md「Long prose」）：關於、服務條款、隱私權政策、功能介紹。
 * 內文不在文字目錄裡，假語言看不出來，所以英文版直接檢查「沒有漢字」；目錄裡的部分（外框、示意圖、對話框）用假語言檢查。
 */
import { expect, test, type Page } from '@playwright/test';
import { openPseudo, unmarkedText } from './i18n-helpers';

const CONFIG = {
  siteName: 'Arpeglow',
  operatorName: 'Test Operator',
  contactEmail: 'hello@example.org',
  contactGithub: 'https://github.com/example',
  governingLaw: 'Test Law',
  legalEffectiveDate: '2026-12-01',
  consentVersion: '1',
  eventsRetentionDays: 123,
  searchCacheHours: 7,
  takedownResponseDays: 3,
};
const LEGAL = [
  { path: '/about', h1: 'About Arpeglow', zh: '關於 Arpeglow' },
  { path: '/terms', h1: 'Terms of service', zh: '服務條款' },
  { path: '/privacy', h1: 'Privacy policy', zh: '隱私權政策' },
];
const INSTRUMENTS = ['piano', 'guitar', 'ukulele'] as const;
/** 別的區塊負責的元件：示意圖裡的練習畫面（示範曲的歌詞是中文）、和弦圖與「最近看過」的開關 */
const OTHERS = '[inert], .in-chords svg, .in-easy svg, .history-settings';

async function open(page: Page, path: string, { instrument = 'piano', config = CONFIG as object | null } = {}) {
  await page.route('**/api/**', (route) =>
    config && route.request().url().endsWith('/api/config') ? route.fulfill({ json: config }) : route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }),
  );
  await page.route('https://raw.githubusercontent.com/**', (route) => route.fulfill({ status: 404 }));
  await page.addInitScript((id) => localStorage.setItem('yt2midi.instrument', id), instrument);
  await page.goto(path);
  await expect(page.locator('article h1')).toBeVisible();
}

/** 文章裡（含收起來的 <details> 與標籤）有漢字或全形標點的地方 */
const chinese = (page: Page) =>
  page.locator('article').evaluate((article, others) => {
    const HAN = /[\p{Script=Han}\u3000-\u303f\uff00-\uffef]/u;
    const out: string[] = [];
    const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const { nodeValue, parentElement } = walker.currentNode;
      if (HAN.test(nodeValue ?? '') && !parentElement!.closest(others)) out.push(nodeValue!);
    }
    for (const el of article.querySelectorAll('[aria-label], [title]'))
      for (const a of ['aria-label', 'title']) if (HAN.test(el.getAttribute(a) ?? '') && !el.closest(others)) out.push(`${a}: ${el.getAttribute(a)}`);
    return out;
  }, OTHERS);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const { path, h1, zh } of LEGAL) {
  test(`${path} 英文：沒有中文、放得下，最上面說明以中文版為準並連到中文版`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await open(page, `${path}?lang=en`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(h1);
    await expect(page.locator('article')).toContainText('Effective date: 2026-12-01');
    expect(await chinese(page)).toEqual([]);
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    const notice = page.getByRole('note');
    await expect(notice).toContainText('The Traditional Chinese version is the authoritative one and prevails');
    await expect(notice).toBeInViewport({ ratio: 1 });
    await notice.getByRole('link').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(zh);
    await expect(page.getByRole('note')).toHaveCount(0);
  });
}

test('條款與隱私權政策英文：營運者資訊來自設定，沒設定時用紅字寫 not set', async ({ page }) => {
  await open(page, '/terms?lang=en');
  const article = page.locator('article');
  await expect(article).toContainText('operated by Test Operator');
  await expect(article).toContainText('within 3 working days');
  await expect(article).toContainText('Test Law');
  await expect(article.locator('.missing')).toHaveCount(0);
  await page.goto('/privacy');
  await expect(article).toContainText('deleted automatically after 123 days');
  await expect(article).toContainText('kept for 7 hours');
  await expect(article.getByRole('link', { name: 'hello@example.org' }).first()).toHaveAttribute('href', 'mailto:hello@example.org');

  await page.unrouteAll();
  await open(page, '/terms', { config: null });
  await expect(article.locator('.missing')).toHaveText([
    '[Effective date LEGAL_EFFECTIVE_DATE: not set]',
    '[Operator name OPERATOR_NAME: not set]',
    '[Contact email CONTACT_EMAIL: not set]',
    '[Governing law GOVERNING_LAW: not set]',
  ]);
});

const VISITOR = '11111111-1111-4111-8111-111111111111';
async function openPrivacyWithId(page: Page, path: string, ok: boolean) {
  await page.addInitScript((id) => localStorage.setItem('yt2midi.visitorId', id), VISITOR);
  await open(page, path);
  await page.route('**/api/privacy/delete', (route) => (ok ? route.fulfill({ json: { events: 1, practicePlayers: 2 } }) : route.fulfill({ status: 503, json: {} })));
}

test('隱私權政策英文：刪除自己的紀錄', async ({ page }) => {
  await openPrivacyWithId(page, '/privacy?lang=en', true);
  await expect(page.locator('article')).toContainText(`Your anonymous visitor ID on this site: ${VISITOR}`);
  let asked = '';
  page.once('dialog', (d) => ((asked = d.message()), void d.accept()));
  await page.getByRole('button', { name: 'Delete my usage records' }).click();
  await expect(page.getByText('Deleted 1 record and the scores of 2 players, and removed this browser’s anonymous ID.')).toBeVisible();
  expect(asked).toContain('Data in a signed-in account is not deleted.');
  await expect(page.getByText('This browser currently has no anonymous visitor ID')).toBeVisible();
});

for (const instrument of INSTRUMENTS) {
  test(`/intro 英文 ${instrument}：沒有中文，手機到桌面都放得下，第一個畫面看得到標題與主要按鈕`, async ({ page }) => {
    await open(page, '/intro?lang=en', { instrument });
    await expect(page.locator('article h1')).toContainText('Meet Arpeglow');
    expect(await chinese(page)).toEqual([]);
    for (const [width, height] of [[360, 780], [768, 1024], [1180, 746], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      // 示意圖改視窗寬度後要一下子才重新排好
      await expect.poll(() => overflow(page), `${width}px`).toBeLessThanOrEqual(0);
      const wide = await page
        .locator('article section, [data-testid="intro-open"] .paper')
        .evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.id || el.className));
      expect(wide, `${width}px`).toEqual([]);
      await expect(page.locator('article h1'), `${width}px`).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.desk-bar .btn.primary'), `${width}px`).toBeInViewport({ ratio: 1 });
    }
    // 除了講鋼琴與原始碼的兩段，吉他、烏克麗麗不提 MIDI（跟中文版一樣，intro-modes.spec.ts）
    if (instrument !== 'piano') {
      const text = await page.locator('article').evaluate((a) => {
        const clone = a.cloneNode(true) as HTMLElement;
        clone.querySelectorAll('#piano, #open-source').forEach((el) => el.remove());
        return clone.textContent;
      });
      expect(text).not.toContain('MIDI');
    }
  });
}

test('只下載目前語言的內文', async ({ page }) => {
  const prose: string[] = [];
  page.on('request', (r) => {
    const m = /components\/(?:legal|intro)\/([\w.-]+\.(?:en|zh-TW)\.tsx)/.exec(r.url());
    if (m) prose.push(m[1]);
  });
  await open(page, '/terms');
  await page.goto('/intro');
  await expect(page.getByTestId('intro-open')).toBeVisible();
  expect(new Set(prose)).toEqual(new Set(['Terms.zh-TW.tsx', 'Intro.zh-TW.tsx', 'PianoIntro.zh-TW.tsx', 'StringIntro.zh-TW.tsx', 'Common.zh-TW.tsx']));
  prose.length = 0;
  await page.goto('/privacy?lang=en');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy policy');
  await page.goto('/intro');
  await expect(page.getByTestId('intro-open')).toBeVisible();
  expect(new Set(prose)).toEqual(new Set(['Privacy.en.tsx', 'Intro.en.tsx', 'PianoIntro.en.tsx', 'StringIntro.en.tsx', 'Common.en.tsx']));
});

test.describe('目錄裡的部分沒有寫死的字（假語言，內文用的是中文版）', () => {
  test.beforeEach(({ page }) => openPseudo(page));

  test('法律頁面的外框、「未設定」、刪除紀錄', async ({ page }) => {
    await open(page, '/terms', { config: null });
    for (const root of ['article > p:nth-of-type(1)', 'article > p:last-child']) expect(await unmarkedText(page, { root }), root).toEqual([]);
    const missing = page.locator('.missing');
    await expect(missing).toHaveCount(4);
    for (const text of await missing.allInnerTexts()) expect(text).toMatch(/^⟦.*⟧$/);

    await page.unrouteAll();
    await openPrivacyWithId(page, '/privacy', false);
    const button = page.locator('article > p > button');
    await expect(button).toHaveText(/^⟦.*⟧$/);
    let asked = '';
    page.once('dialog', (d) => ((asked = d.message()), void d.accept()));
    await button.click();
    expect(await unmarkedText(page, { root: 'article > p.note' })).toEqual([]);
    expect(asked).toMatch(/^⟦[\s\S]*⟧$/);
  });

  for (const instrument of INSTRUMENTS) {
    test(`介紹頁的示意圖、標籤、第三方元件：${instrument}`, async ({ page }) => {
      await open(page, '/intro', { instrument });
      const labels = await page
        .locator('article :is([role="img"], nav, .in-chords)')
        .evaluateAll((els, others) => els.filter((el) => !el.closest(others)).map((el) => el.getAttribute('aria-label')), OTHERS);
      expect(labels.length).toBeGreaterThan(3);
      for (const label of labels) expect(label).toMatch(/^⟦.*⟧$/);
      for (const text of await page.locator('.in-sample b, #faq h2, .in-v text, .in-easy figcaption').allTextContents()) expect(text).toMatch(/^(F )?⟦.*⟧$/); // F：和弦名稱
      // 專案名稱與授權不翻譯
      expect(await unmarkedText(page, { root: '.os-table', skip: ['td a', 'td code'] })).toEqual([]);
      if (instrument === 'piano') {
        await expect(page.locator('.intro-demo-status').first()).toBeVisible();
        expect(await unmarkedText(page, { root: '.intro-demo-status' })).toEqual([]);
      }
    });
  }
});
