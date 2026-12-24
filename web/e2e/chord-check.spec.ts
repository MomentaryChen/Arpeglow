/**
 * 和弦譜編輯頁的「檢查」與 AI 校正（/chords/edit）。一律無視窗。
 * AI 服務的網址用 route 攔下來回假的回覆，不會連出去，也不用真的 key。歌詞是佔位字。
 * 設定 CHECK_SHOTS=<資料夾> 會順便存各尺寸的截圖。
 */
import { expect, test } from './piano-helpers';
import type { Page } from '@playwright/test';
import { PROVIDERS } from '../src/transcribe/aiProviders';

const SHOTS = process.env.CHECK_SHOTS;
const KEY = 'sk-e2e-secret';
/** 預設的服務（照 schema 回）；另一種是 OpenAI 相容介面，只回一段文字，全靠回覆的檢查把關 */
const DEFAULT = PROVIDERS[0];
const COMPATIBLE = PROVIDERS.find((p) => p.limitField)!;
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };

/** 副歌的 E 其實是 Em；前奏的 x2 是註解；沒有調、速度；只有一個段落標籤。歌詞、註解、歌名、方括號裡都放了不能送出去的字 */
const SHEET = `{title: 秘密歌名}
{c: 秘密註解}
{capo: 2}

前奏:
| Em7 | Cadd9 | G | D/F# |
{comment: x2}

[Em7]秘密歌詞[Cadd9]啦啦　[G]啦啦[D/F#]啦
[Em7]啦啦[Cadd9]啦　[G]啦啦[秘密]啦[D/F#]啦
[Em7]啦啦[Cadd9]啦啦[Dsus4]啦[D]

[G]啦啦啦啦 啦[Em7]啦啦
[C]啦啦[D]啦啦[G]啦啦啦
[B]啦啦啦啦[E]啦啦啦啦
啦[C]啦啦啦[Dsus4]啦啦[D]啦`;

const box = (page: Page) => page.getByRole('textbox', { name: '和弦譜' });
const checks = (page: Page) => page.getByTestId('sheet-check-checks').getByRole('listitem');
const review = (page: Page) => page.getByRole('region', { name: 'AI 建議的修改' });

async function openEditor(page: Page, instrument: 'guitar' | 'ukulele' = 'guitar', theme: 'light' | 'dark' = 'light') {
  await page.route('http://localhost:*/api/**', (r) => r.fulfill({ status: 204, body: '' }));
  await page.addInitScript(
    ([i, t]) => {
      localStorage.setItem('yt2midi.instrument', i);
      localStorage.setItem('yt2midi.theme', t);
    },
    [instrument, theme],
  );
  await page.goto('/chords/edit');
  await page.getByRole('textbox', { name: '歌名' }).fill('秘密歌名');
  await box(page).fill(SHEET);
}

/** 照 prompt 回一份修改：E → Em，再加一項不存在的編號 */
function answer(prompt: string) {
  const sheet = /"sheet":"([0-9a-f]{8})"/.exec(prompt)![1];
  const e = Number(/(\d+):E(?=\s)/.exec(prompt)![1]);
  const b = Number(/(\d+):B(?=\s)/.exec(prompt)![1]);
  return JSON.stringify({
    version: 1,
    sheet,
    edits: [
      { index: e, from: 'E', to: 'Em', reason: '其他地方都是 Em7' },
      { index: b, from: 'B', to: 'B7', reason: '接到 Em 更順' },
      { index: 999, from: 'C', to: 'Am', reason: 'x' },
    ],
  });
}

const promptOf = (body: { messages: { content: string }[] }) => body.messages[0].content;
const SECRETS = ['秘密', '啦'];

test('自動檢查：列出可疑的 E（不列 B）、重複記號與小提醒；一鍵修改、還原、選取原文', async ({ page }) => {
  await openEditor(page);
  await expect(checks(page)).toHaveCount(3);
  await expect(checks(page).filter({ hasText: '「E」可能是「Em」' })).toContainText('第 15 行');
  await expect(checks(page).filter({ hasText: '看不懂「秘密」' })).toHaveCount(1);
  await expect(page.getByTestId('sheet-check-checks')).not.toContainText('「B」');
  await expect(page.locator('.transpose-key')).toHaveText('可能是 G 調');
  const hints = page.getByTestId('sheet-check-hints');
  await expect(hints).toContainText('看起來是 G 調');
  await expect(hints).toContainText('沒有寫速度');
  await expect(hints).toContainText('整首都算在「前奏」裡');

  await page.getByRole('button', { name: '到第 15 行' }).click();
  expect(await box(page).evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toBe('E');

  await page.getByRole('button', { name: '改成 Em' }).click();
  await expect(box(page)).toHaveValue(SHEET.replace('[E]', '[Em]'));
  await page.getByRole('button', { name: '還原' }).click();
  await expect(box(page)).toHaveValue(SHEET);

  await page.getByRole('button', { name: '把小節寫成 2 次' }).click();
  await expect(box(page)).toHaveValue(SHEET.replace('{comment: x2}', '| Em7 | Cadd9 | G | D/F# |'));
  await page.getByRole('button', { name: '加上 {key: G}' }).click();
  await expect(box(page)).toHaveValue(/^\{key: G\}\n\{title/);
  await expect(page.locator('.transpose-key')).toHaveText('G 調');
});

test('調看不出來時照實說，還是可以移調；沒有問題的譜不列東西', async ({ page }) => {
  await openEditor(page);
  await box(page).fill('[Am]啦[F]啦');
  await expect(page.locator('.transpose-key')).toHaveText('調不確定');
  await page.getByRole('button', { name: '升半音' }).click();
  await expect(box(page)).toHaveValue(/A#m|Bbm/);
  await box(page).fill('{key: C}\n{tempo: 80}\n[C]一閃[F]亮晶[C]晶');
  await expect(page.getByTestId('sheet-check-summary')).toHaveText('沒有發現問題');
  await box(page).fill('');
  await expect(page.getByTestId('sheet-check')).toHaveCount(0);
});

test('AI 校正（API key）：不送歌詞；看過、取消一項、套用、還原', async ({ page }) => {
  let body: { messages: { content: string }[]; output_config: { format: { schema: unknown } } } | undefined;
  await page.route(DEFAULT.endpoint, async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: CORS });
    body = r.request().postDataJSON();
    return r.fulfill({ json: { stop_reason: 'end_turn', content: [{ type: 'text', text: answer(promptOf(body!)) }] }, headers: CORS });
  });
  const leaked: string[] = [];
  page.on('request', (q) => {
    if (q.url() !== DEFAULT.endpoint && (q.url() + (q.postData() ?? '') + JSON.stringify(q.headers())).includes(KEY)) leaked.push(q.url());
  });
  await openEditor(page);
  await page.getByRole('button', { name: '用自己的 AI 再檢查一次' }).click();
  await expect(page.getByText('不會送出歌詞')).toBeVisible();
  await expect(page.getByText('AI 聽不到這首歌')).toBeVisible();
  const form = page.getByRole('form', { name: '用 API key 校正和弦' });
  const go = form.getByRole('button', { name: '開始校正' });
  await expect(go).toBeDisabled();
  await form.locator('input[type=password]').fill(` ${KEY} `);
  await go.click();

  await expect(review(page)).toContainText('AI 建議改 2 個和弦');
  await expect(review(page)).toContainText('另有 1 項不能用');
  await expect(review(page).getByRole('listitem').filter({ hasText: 'Em' }).first()).toContainText('第 15 行');
  const raw = JSON.stringify(body);
  for (const s of SECRETS) expect(raw).not.toContain(s);
  expect(promptOf(body!)).toContain('Instrument: guitar');
  // Claude 只能照這個格式回：要是和弦的格式，不是音符的
  expect(JSON.stringify(body!.output_config.format.schema)).toContain('"index"');
  // 還沒按套用：譜沒有變
  await expect(box(page)).toHaveValue(SHEET);

  await review(page).getByRole('checkbox', { name: /B7/ }).uncheck();
  await review(page).getByRole('button', { name: '套用勾選的 1 項' }).click();
  await expect(box(page)).toHaveValue(SHEET.replace('[E]', '[Em]'));
  await expect(review(page)).toHaveCount(0);
  await page.getByRole('button', { name: '還原' }).click();
  await expect(box(page)).toHaveValue(SHEET);

  expect(leaked).toEqual([]);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(KEY);
});

test('OpenAI 相容的服務：回覆夾在說明文字裡也讀得到，不送歌詞', async ({ page }) => {
  let prompt = '';
  await page.route(COMPATIBLE.endpoint, async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: CORS });
    prompt = promptOf(r.request().postDataJSON());
    const content = `我看完了：\n\`\`\`json\n${answer(prompt)}\n\`\`\`\n請參考。`;
    return r.fulfill({ json: { choices: [{ finish_reason: 'stop', message: { content } }] }, headers: CORS });
  });
  await openEditor(page);
  await page.getByRole('button', { name: '用自己的 AI 再檢查一次' }).click();
  const form = page.getByRole('form', { name: '用 API key 校正和弦' });
  await form.getByRole('combobox', { name: 'AI 服務' }).selectOption(COMPATIBLE.id);
  await expect(form).toContainText(`直接傳給 ${COMPATIBLE.label}`);
  await form.locator('input[type=password]').fill(KEY);
  await form.getByRole('button', { name: '開始校正' }).click();
  await expect(review(page)).toContainText('AI 建議改 2 個和弦');
  for (const s of SECRETS) expect(prompt).not.toContain(s);
});

test('AI 沒照格式回：自動請它重回一次；還是不行就說明，譜不變', async ({ page }) => {
  const prompts: string[] = [];
  let good = true;
  await page.route(DEFAULT.endpoint, async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: CORS });
    prompts.push(promptOf(r.request().postDataJSON()));
    const text = good && prompts.length === 2 ? answer(prompts[1]) : '我覺得都很好';
    return r.fulfill({ json: { stop_reason: 'end_turn', content: [{ type: 'text', text }] }, headers: CORS });
  });
  await openEditor(page);
  await page.getByRole('button', { name: '用自己的 AI 再檢查一次' }).click();
  const form = page.getByRole('form', { name: '用 API key 校正和弦' });
  await form.locator('input[type=password]').fill(KEY);
  await form.getByRole('button', { name: '開始校正' }).click();
  await expect(review(page)).toContainText('AI 建議改 2 個和弦');
  expect(prompts).toHaveLength(2);
  expect(prompts[1]).toContain('could not be read');

  good = false;
  await form.getByRole('button', { name: '開始校正' }).click();
  await expect(form.getByRole('alert')).toContainText('AI 沒有照格式回覆');
  expect(prompts).toHaveLength(4);
  await expect(box(page)).toHaveValue(SHEET);
});

test('複製 prompt、貼回回覆：格式壞掉可以請 AI 重回；和弦改過之後舊的回覆不能用', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openEditor(page, 'ukulele');
  await page.getByRole('button', { name: '用自己的 AI 再檢查一次' }).click();
  await page.getByRole('radio', { name: '複製 prompt 到自己的 AI' }).check();
  await page.getByRole('button', { name: '複製 prompt' }).click();
  await expect(page.getByRole('button', { name: '複製 prompt（已複製）' })).toBeVisible();
  const prompt = await page.evaluate(() => navigator.clipboard.readText());
  expect(prompt).toContain('Instrument: ukulele');
  for (const s of SECRETS) expect(prompt).not.toContain(s);

  const reply = page.getByRole('textbox', { name: '把 AI 的整則回覆貼回來' });
  const read = page.getByRole('button', { name: '讀取回覆' });
  await reply.fill(answer(prompt).slice(0, -10));
  await read.click();
  const alert = page.locator('.chk-ai').getByRole('alert');
  await expect(alert).toContainText('不完整或格式壞掉');
  await page.getByRole('button', { name: /請 AI 重回一次/ }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('could not be read');

  await reply.fill(`好的：\n\`\`\`json\n${answer(prompt)}\n\`\`\``);
  await read.click();
  await expect(review(page)).toContainText('AI 建議改 2 個和弦');

  await box(page).fill(SHEET.replace('[Dsus4]啦啦[D]啦', '[D]啦'));
  await expect(review(page)).toHaveCount(0);
  await reply.fill(answer(prompt));
  await read.click();
  await expect(alert).toContainText('不是現在這份和弦');
});

test('手機：檢查先收成一行，在預覽和儲存按鈕之間；打開後不橫向捲動、按鈕夠大', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await openEditor(page);
  const panel = page.getByTestId('sheet-check');
  await expect(page.getByTestId('sheet-check-summary')).toContainText('3 個地方要確認');
  const closed = (await panel.boundingBox())!;
  expect(closed.height).toBeLessThanOrEqual(60);
  expect(closed.height).toBeGreaterThanOrEqual(44);
  expect((await box(page).boundingBox())!.y).toBeLessThan(closed.y);
  expect((await page.getByRole('button', { name: '儲存', exact: true }).boundingBox())!.y).toBeGreaterThan(closed.y);
  await panel.locator('summary').first().click();
  await page.getByRole('button', { name: '用自己的 AI 再檢查一次' }).click();
  await expect(page.getByRole('form', { name: '用 API key 校正和弦' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  for (const b of await panel.getByRole('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});

test.describe('截圖（只在設定 CHECK_SHOTS 時）', () => {
  test.skip(!SHOTS, '只用來存截圖');
  for (const instrument of ['guitar', 'ukulele'] as const)
    for (const theme of ['light', 'dark'] as const)
      for (const [w, h] of [[1280, 800], [820, 1180], [375, 812], [844, 390]])
        test(`${instrument} ${theme} ${w}`, async ({ page }) => {
          const shot = (name: string) => page.screenshot({ path: `${SHOTS}/${name}-${instrument}-${theme}-${w}.png`, fullPage: true });
          await page.setViewportSize({ width: w, height: h });
          await page.route(DEFAULT.endpoint, async (r) => {
            if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: CORS });
            return r.fulfill({ json: { stop_reason: 'end_turn', content: [{ type: 'text', text: answer(promptOf(r.request().postDataJSON())) }] }, headers: CORS });
          });
          await openEditor(page, instrument, theme);
          await shot('1-editor');
          if (w <= 860) {
            await page.getByTestId('sheet-check').locator('summary').first().click();
            await shot('2-open');
          }
          await page.getByRole('button', { name: '用自己的 AI 再檢查一次' }).click();
          await page.locator('.chk-ai input[type=password]').fill(KEY);
          await page.getByRole('button', { name: '開始校正' }).click();
          await expect(review(page)).toBeVisible();
          await shot('3-ai');
        });
});

test('拍數建議：字少的一對和弦一鍵改成各 2 拍、還原；AI 也能建議拍數，不送歌詞', async ({ page }) => {
  await openEditor(page);
  const w = (n: number) => '啦'.repeat(n);
  const chorus = `{key: G}\n[G]${w(6)}[Em7]${w(7)}[C]${w(3)}[D]${w(3)}[G]${w(5)}\n[B]${w(6)}[Em]${w(6)}[C]${w(7)}[Dsus4]${w(4)}[D]${w(4)}`;
  const marked = chorus.replace(/\[(C|D)\](啦{3})(?=\[)/g, '[$1:2]$2').replace('[Dsus4]', '[Dsus4:2]').replace(/\[D\](啦{4})$/, '[D:2]$1');
  await box(page).fill(chorus);
  await expect(checks(page)).toHaveCount(1);
  await expect(checks(page)).toContainText('從 10 小節變成 8 小節');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/beats-hint.png`, fullPage: true });
  await page.getByRole('button', { name: '改成各 2 拍' }).click();
  await expect(box(page)).toHaveValue(marked);
  await expect(page.getByTestId('sheet-check-checks')).toHaveCount(0);
  await page.getByRole('button', { name: '還原' }).click();
  await expect(box(page)).toHaveValue(chorus);

  await page.getByRole('button', { name: '用自己的 AI 再檢查一次' }).click();
  await page.getByRole('radio', { name: '複製 prompt 到自己的 AI' }).check();
  await page.getByText('看會送出的和弦資料').click();
  const payload = page.getByTestId('chord-ai-payload');
  await expect(payload).toContainText('2:C (3)');
  await expect(payload).not.toContainText('啦');
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (t: string) => void ((window as unknown as { copied: string }).copied = t);
  });
  await page.getByRole('button', { name: '複製 prompt', exact: true }).click();
  const prompt = await page.evaluate(() => (window as unknown as { copied: string }).copied);
  const id = /"sheet":"([0-9a-f]{8})"/.exec(prompt)![1];
  const edits = [{ index: 2, from: 'C', to: 'C', beats: 2, reason: '字少' }, { index: 3, from: 'D', to: 'D', beats: 2, reason: '字少' }];
  await page.getByRole('textbox', { name: '把 AI 的整則回覆貼回來' }).fill(JSON.stringify({ version: 1, sheet: id, edits }));
  await page.getByRole('button', { name: '讀取回覆' }).click();
  await expect(review(page).getByRole('listitem').first()).toContainText('C → 2 拍');
  await page.getByRole('button', { name: '套用勾選的 2 項' }).click();
  await expect(box(page)).toHaveValue(chorus.replace(/\[(C|D)\](啦{3})(?=\[)/g, '[$1:2]$2'));
});
