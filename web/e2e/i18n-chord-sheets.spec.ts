/**
 * 多國語言：吉他、烏克麗麗的首頁，和弦譜的編輯、檢查與 AI 校正（docs/i18n.md）。一律無視窗，不連外。
 */
import { expect, test, type Page } from '@playwright/test';
import { PROVIDERS } from '../src/transcribe/aiProviders';
import { openPseudo, unmarkedText } from './i18n-helpers';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
/** 每一種檢查都有：可疑的大小調、看不懂的、空的方括號、重複記號、沒有調與速度、只有一個段落 */
const SHEET = `{title: Song}
{artist: Someone}
{capo: 2}
{time: 3/4}

Intro:
| Em7 | Cadd9 | G | D/F# | |
{comment: x2}

[Em7]la la[Cadd9]la [G:2]la la[D/F#]la
[Em7]la la[Cadd9]la [G]la la[Xyz]la[D/F#]la[Cmaj9]la[]la
[Em7]la la[Cadd9]la la[Dsus4]la[D]la

[G]la la[Em7]la la
[C]la la[D]la la[G]la la la
[B]la la la la[E]la la la la
{beats: 2}
la[C]la la la[Dsus4]la la[D]la`;
/** 字少的一對和弦：可能各兩拍 */
const la = (n: number) => '啦'.repeat(n);
const HALF_BARS = `{key: G}\n[G]${la(6)}[Em7]${la(7)}[C]${la(3)}[D]${la(3)}[G]${la(5)}\n[B]${la(6)}[Em]${la(6)}[C]${la(7)}[Dsus4]${la(4)}[D]${la(4)}`;
/** 使用者寫的譜、送給 AI 的資料、選單裡的服務名稱與 key 的樣子 */
const CONTENT = ['.pv-body .pv-text', '.pv-section', '.pv-comment', '.pv-lyrics.plain', '.pv-meta dd', '.chord-chips', '.chk-sent pre', '.chk-reason', '.ai-fix-key option', '.ai-fix-key input[type=password]'];
const CHORDS = [/^[A-G][#b]?(m|maj|sus|add)?\d*(\/[A-G][#b]?)?$/, /^Xyz$/, /^\|[^\p{Script=Han}]*\|$/u, /^\{[a-z]+(: [^}]*)?\}$/, /^\[Chorus\]$/];

async function open(page: Page, path: string, instrument = 'guitar') {
  await page.route('**/api/**', (r) => r.fulfill({ status: 503, json: { error: 'e2e: no backend' } }));
  await page.addInitScript((v) => localStorage.setItem('yt2midi.instrument', v), instrument);
  await page.goto(path);
}
const box = (page: Page) => page.locator('.editor-pane textarea');
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** 模擬貼上：貼上的內容才會提議轉換 */
const paste = (page: Page, text: string) =>
  box(page).evaluate((el: HTMLTextAreaElement, v) => {
    el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true }));
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, text);

/** 假的 AI：good 時把前 count 個和弦都改成 Am，再加一項不能用的；不 good 就不照格式回 */
async function fakeAi(page: Page, reply: { good: boolean; count: number }) {
  await page.route(PROVIDERS[0].endpoint, (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: CORS });
    const prompt = r.request().postDataJSON().messages[0].content as string;
    const sheet = /"sheet":"([0-9a-f]{8})"/.exec(prompt)![1];
    const edits = [...prompt.matchAll(/(\d+):([A-G]\S*)(?=\s)/g)].slice(0, reply.count).map((m) => ({ index: Number(m[1]), from: m[2], to: 'Am', beats: 0, reason: 'x' }));
    const text = reply.good ? JSON.stringify({ version: 1, sheet, edits: [...edits, { index: 999, from: 'A', to: 'B', beats: 0, reason: '' }] }) : 'nope';
    return r.fulfill({ json: { stop_reason: 'end_turn', content: [{ type: 'text', text }] }, headers: CORS });
  });
}

test.describe('沒有寫死的字（假語言）', () => {
  test.beforeEach(({ page }) => openPseudo(page));
  /** 編輯框裡有字以後就是使用者的內容；提示文字在還沒有字的時候檢查 */
  const clean = async (page: Page, state: string, skip = [...CONTENT, 'textarea']) =>
    expect(await unmarkedText(page, { root: '.chord-lib', skip, allow: CHORDS }), state).toEqual([]);

  for (const id of ['guitar', 'ukulele'])
    test(`首頁：${id}`, async ({ page }) => {
      await open(page, '/', id);
      await expect(page.locator('.home h1')).toContainText('⟦');
      // 示範曲的歌詞是內容；和弦圖是共用元件，有自己的目錄；最近看過也是
      expect(await unmarkedText(page, { root: '.home', skip: ['.art-song-line', '.chord-row > *', '.home-paper:not(.home-notes)'], allow: CHORDS })).toEqual([]);
    });

  test('編輯頁：空的、寫法說明、轉換、檢查的每一種結果、修改與還原、移調、存檔', async ({ page }) => {
    await open(page, '/chords/edit');
    await page.locator('.sheet-help summary').click();
    await clean(page, '空的', CONTENT);

    await paste(page, 'C        G  Xyz Am F\nla la la la la la la\nC        G\nla la la la la la');
    await expect(page.getByTestId('convert-offer')).toBeVisible();
    await clean(page, '提議轉換');

    await box(page).fill(SHEET);
    for (const id of ['sheet-check-checks', 'sheet-check-hints']) await expect(page.getByTestId(id)).toBeVisible();
    await clean(page, '檢查');
    await box(page).fill(HALF_BARS);
    await clean(page, '拍數');
    await page.locator('.chk-list .btn').first().click();
    await expect(page.locator('.chk-undo')).toBeVisible();
    await clean(page, '改過，可以還原');
    await box(page).fill('| Am | F | C | G | Am | F | C | G |');
    await clean(page, '分不出大小調');

    await page.locator('.transpose .btn').last().click();
    await clean(page, '移調');
    await page.locator('.editor-bar .btn').nth(1).click();
    await expect(page).toHaveURL(/id=/);
    await clean(page, '存好了');
    await page.getByTestId('import-input').setInputFiles({ name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.alloc(600 * 1024, 'a') });
    await expect(page.locator('.chord-note.warn')).toBeVisible();
    await clean(page, '檔案太大');
  });

  test('找不到和弦譜', async ({ page }) => {
    await open(page, '/chords/edit?id=nope');
    await expect(page.locator('.chord-empty')).toBeVisible();
    await clean(page, '找不到');
  });

  test('AI 校正：兩種方式、建議、套用、沒照格式回', async ({ page }) => {
    const reply = { good: true, count: 12 };
    await fakeAi(page, reply);
    await open(page, '/chords/edit');
    await box(page).fill(SHEET);
    await page.locator('.chk-body > button').last().click();
    await page.locator('.chk-ai input[type=password]').fill('k');
    await clean(page, '用 API key');
    const start = page.locator('.ai-fix-key button[type=submit]');
    await start.click();
    await expect(page.locator('.chk-many')).toBeVisible();
    await clean(page, '建議很多');
    await page.locator('.chk-review input').first().check();
    await page.locator('.chk-review .btn.primary').click();
    await clean(page, '套用了');

    reply.good = false;
    await start.click();
    await expect(page.locator('.chk-error')).toBeVisible();
    await clean(page, '沒照格式回');

    await page.locator('.chk-modes input').nth(1).check();
    await page.evaluate(() => (navigator.clipboard.writeText = () => Promise.reject(new Error('x'))));
    await page.locator('.chk-form .btn').first().click();
    await expect(page.locator('.chk-form textarea')).toHaveCount(2);
    for (const bad of ['x', '{"version":1', '{"a":1}', '{"version":1,"sheet":"00000000","edits":[]}']) {
      await page.locator('.chk-form textarea').last().fill(bad);
      await page.locator('.chk-form .btn.primary').click();
      await expect(page.locator('.chk-form .chk-error')).toBeVisible();
      await clean(page, bad);
    }
  });
});

test.describe('英文', () => {
  test.use({ locale: 'en-GB' });

  for (const [id, title] of [
    ['guitar', 'Pick up your guitar and strum along'],
    ['ukulele', 'Pick up your ukulele and sing along'],
  ])
    test(`首頁 ${id}：各種寬度都不橫向捲動`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 780 });
      await open(page, '/?lang=en', id);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await expect(page.locator('.desk-bar').getByRole('link', { name: 'Start practising' })).toBeVisible();
      for (const width of [360, 768, 1024, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        expect(await overflow(page), `${width}px`).toBeLessThanOrEqual(0);
      }
    });

  test('編輯頁：檢查、一鍵修改、AI 校正都是英文，各種寬度都不橫向捲動', async ({ page }) => {
    await fakeAi(page, { good: true, count: 1 });
    await open(page, '/chords/edit?lang=en');
    await expect(page.getByRole('heading', { level: 1, name: 'New chord sheet' })).toBeVisible();
    // 示範的寫法照著用要看得懂
    const example = await box(page).getAttribute('placeholder');
    await box(page).fill(example!);
    await expect(page.getByTestId('chord-summary')).toContainText('3 chords used');

    await box(page).fill(SHEET);
    await expect(page.locator('.transpose-key')).toHaveText('Key: G?');
    const checks = page.getByTestId('sheet-check-checks');
    await expect(checks).toContainText('“Xyz” is not recognised');
    await expect(checks).toContainText('To play it twice, write that line twice.');
    await page.getByRole('button', { name: 'Write the bars twice' }).click();
    await expect(page.locator('.chk-undo')).toContainText('Bars written twice');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(box(page)).toHaveValue(SHEET);

    await page.getByRole('button', { name: 'Check again with your own AI' }).click();
    await page.locator('.chk-ai input[type=password]').fill('k');
    await page.getByRole('button', { name: 'Start correction' }).click();
    const review = page.getByRole('region', { name: 'Changes suggested by AI' });
    await expect(review).toContainText('The AI suggests changing 1 chord (1 more could not be used and was skipped)');
    await expect(review.getByRole('listitem')).toContainText('Line 7: Em7 → Am');
    for (const width of [360, 768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await overflow(page), `${width}px`).toBeLessThanOrEqual(0);
    }
    const form = page.getByRole('form', { name: 'Correct chords with an API key' });
    await expect(form).toContainText('run by Anthropic in the United States');
    await review.getByRole('button', { name: 'Apply 1 selected' }).click();
    await expect(page.locator('.chk-undo')).toContainText('Applied 1 AI suggestion');
    await form.getByRole('combobox').first().selectOption('deepseek');
    await expect(form).toContainText('in mainland China');
  });
});
