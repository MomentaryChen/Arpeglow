/**
 * 介紹頁跟著樂器模式換內容：鋼琴是原本的介紹（找 MIDI、轉譜、練習）；吉他、烏克麗麗講和弦模式，
 * 除了明確講鋼琴模式的「彈鋼琴？」和全站共用的「原始碼公開」兩段，都不出現 MIDI。
 * 一律透過畫面操作選樂器，不直接寫 localStorage。
 */
import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
});

/** 明確講鋼琴模式或全站共用（第三方元件、技術架構）的段落，可以出現 MIDI */
const MIDI_OK_SECTIONS = ['#piano', '#open-source'];

async function pickOnHome(page: Page, button: string) {
  await page.goto('/');
  await page.getByRole('button', { name: button }).click();
}

/** 整頁文字（含收起來的 <details>），去掉允許提到 MIDI 的段落 */
async function textOutsideMidiSections(page: Page) {
  return page.evaluate((skip) => {
    const clone = document.body.cloneNode(true) as HTMLElement;
    for (const sel of skip) clone.querySelectorAll(sel).forEach((el) => el.remove());
    return clone.textContent ?? '';
  }, MIDI_OK_SECTIONS);
}

test('吉他模式的介紹頁：講和弦模式，段落外沒有 MIDI', async ({ page }) => {
  await pickOnHome(page, '吉他');
  await expect(page.getByRole('heading', { level: 1, name: /拿起吉他/ })).toBeVisible();
  await page.goto('/intro');

  const intro = page.locator('article.intro');
  await expect(intro.getByRole('heading', { level: 1, name: /^認識/ })).toBeVisible();
  await expect(intro.getByText(/拿起吉他，跟著刷/)).toBeVisible();
  for (const h of ['和弦跟彈', '和弦圖、移調夾與簡化', '調音器']) {
    await expect(intro.getByRole('heading', { level: 3, name: h })).toBeVisible();
  }
  await expect(intro.getByRole('heading', { level: 2, name: /怎麼開始/ })).toBeVisible();
  await expect(intro.getByRole('heading', { level: 2, name: /和弦譜怎麼寫/ })).toBeVisible();
  await expect(intro.locator('#tab')).toContainText('節奏');
  await expect(intro.getByRole('link', { name: /TAB 指彈/ }).first()).toHaveAttribute('href', '/tab?demo=1');
  await expect(intro.locator('#chord-sheet')).toContainText('{title: 小星星}');
  await expect(intro.locator('#chord-sheet')).toContainText('[C]一閃一閃');
  await expect(intro.locator('#privacy')).toContainText('和弦譜只存在這台裝置');
  // 頁尾、關於本站連到 /intro#open-source，和弦模式也要有
  await expect(intro.locator('#open-source')).toHaveCount(1);
  await expect(intro.getByRole('link', { name: /開始練習/ }).first()).toHaveAttribute('href', '/chords');
  await expect(intro.getByRole('link', { name: /調音器/ }).first()).toHaveAttribute('href', '/tuner');

  expect(await textOutsideMidiSections(page)).not.toContain('MIDI');
  expect(await page.title()).not.toContain('MIDI');
  // 鋼琴模式的段落不見了
  await expect(intro.locator('#search, #transcribe, #preview')).toHaveCount(0);
});

test('烏克麗麗模式的介紹頁：跟著換成烏克麗麗', async ({ page }) => {
  await pickOnHome(page, '烏克麗麗');
  await page.goto('/intro');
  await expect(page.getByText(/拿起烏克麗麗，邊彈邊唱/)).toBeVisible();
  await expect(page.locator('#start')).toContainText('4 根弦');
  expect(await textOutsideMidiSections(page)).not.toContain('MIDI');
});

test('鋼琴模式的介紹頁：維持原本的內容', async ({ page }) => {
  await pickOnHome(page, '先不用');
  await page.goto('/intro');
  const intro = page.locator('article.intro');
  await expect(intro.getByText(/找 MIDI/).first()).toBeVisible();
  await expect(intro.getByRole('link', { name: /開始練習/ }).first()).toHaveAttribute('href', '/midi');
  for (const id of ['features', 'search', 'transcribe', 'preview', 'privacy', 'faq', 'open-source']) {
    await expect(intro.locator(`section#${id}`)).toHaveCount(1);
  }
  await expect(intro.getByRole('heading', { level: 2, name: /和弦譜怎麼寫/ })).toHaveCount(0);
  await expect(intro.locator('#preview')).toContainText('TAB 指彈');
});

// ---------- 第一眼、錨點、窄螢幕 ----------

/** 直接用某個樂器打開（樂器怎麼選由上面的測試管） */
async function openAs(page: Page, instrument: string, path = '/intro') {
  await page.addInitScript((id) => localStorage.setItem('yt2midi.instrument', id), instrument);
  await page.goto(path);
  await expect(page.getByTestId('intro-open')).toBeVisible();
}

const OPENINGS = [
  { instrument: 'piano', title: '譜停下來，等你彈對', cta: /開始練習/, art: [/放大的大譜表.*右手 E4、左手 C3、G3/], order: ['preview', 'features', 'search', 'transcribe', 'privacy', 'faq', 'open-source'] },
  { instrument: 'guitar', title: '拿起吉他，跟著刷', cta: /開始練習/, art: [/大字畫面.*六弦按法/, /TAB 指彈的畫面.*六條弦/], order: ['start', 'tab', 'features', 'chord-sheet', 'privacy', 'faq', 'piano', 'open-source'] },
  { instrument: 'ukulele', title: '拿起烏克麗麗，邊彈邊唱', cta: /彈唱〈小星星〉/, art: [/要唱的「小星」最大.*四弦按法/], order: ['start', 'chord-sheet', 'features', 'tab', 'privacy', 'faq', 'piano', 'open-source'] },
] as const;

for (const o of OPENINGS) {
  test(`${o.instrument}：自己的開頭、示意圖與順序，第一個畫面看得到標題和主要按鈕`, async ({ page }) => {
    for (const viewport of [{ width: 1180, height: 746 }, { width: 375, height: 812 }]) {
      await page.setViewportSize(viewport);
      await openAs(page, o.instrument);
      const open = page.getByTestId('intro-open');
      await expect(open.getByRole('heading', { level: 1 })).toContainText(o.title);
      await expect(open.getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 });
      await expect(open.getByRole('link', { name: o.cta })).toBeInViewport({ ratio: 1 });
      // inert 裡面的練習元件自己也有 role="img"，不算
      await expect(open.locator('[role="img"]:not([inert] *)')).toHaveCount(o.art.length);
      for (const [i, name] of o.art.entries()) {
        const art = open.getByRole('img', { name });
        await expect(art).toBeVisible();
        if (i === 0) await expect(art).toBeInViewport({ ratio: 1 });
      }
    }
    expect(await page.locator('article.intro section[id]').evaluateAll((els) => els.map((el) => el.id))).toEqual(o.order);
    // 目錄的每一項都有對應的段落
    const toc = await page.getByRole('navigation', { name: '本頁目錄' }).getByRole('link').evaluateAll((els) => els.map((el) => el.getAttribute('href')));
    expect(toc.map((h) => h?.slice(1)).sort()).toEqual([...o.order].sort());
  });

  test(`${o.instrument}：錨點捲到那一段（直接打開、點目錄、頁尾連結）`, async ({ page }) => {
    const top = (id: string) => page.locator(`#${id}`).evaluate((el) => el.getBoundingClientRect().top);
    /** 段落的上緣在頁首下面一點 */
    const landed = (id: string) => expect.poll(() => top(id)).toBeLessThan(140);
    await openAs(page, o.instrument, '/intro#open-source');
    await landed('open-source');
    expect(await top('open-source')).toBeGreaterThan(40);

    await page.goto('/intro#faq');
    await landed('faq');
    await page.getByRole('navigation', { name: '本頁目錄' }).getByRole('link', { name: '功能總覽' }).click();
    await landed('features');
    expect(await top('features')).toBeGreaterThan(40);

    await page.goto('/about');
    await page.getByRole('contentinfo').getByRole('link', { name: '原始碼公開' }).click();
    await expect(page).toHaveURL(/\/intro#open-source$/);
    await landed('open-source');
    expect(await top('open-source')).toBeGreaterThan(40);
  });

  test(`${o.instrument}：360 px 寬不會橫向捲動，示意圖不能用鍵盤選到`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openAs(page, o.instrument);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    // 紙沒有超出視窗（溢出的部分被裁掉時，上面那一條看不出來）
    const wide = await page.locator('article.intro section, [data-testid="intro-open"] .paper').evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.id || el.className));
    expect(wide).toEqual([]);
    const focusable = await page.locator('article.intro [role="img"] :is(a, button, input)').evaluateAll((els) => els.filter((el) => !el.closest('[inert]')).length);
    expect(focusable).toBe(0);
  });
}

test('示意的結果都標著「示意」', async ({ page }) => {
  await openAs(page, 'guitar');
  const result = page.getByRole('img', { name: /示意的結果，不是真的成績/ });
  await expect(result).toBeVisible();
  await expect(page.locator('figure').filter({ has: result })).toContainText('示意');
  await expect(result.getByText('練這裡')).toBeVisible();
});
