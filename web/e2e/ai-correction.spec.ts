/**
 * 轉譜頁的「AI 校正」。一律無視窗。
 * 不跑真的模型：轉譜 worker 換成回固定結果的假 worker（通訊協定見 engine.ts 的 WorkerRequest / WorkerResponse），
 * AI 服務的網址用 route 攔下來回假的回覆，不會連出去。
 * 設定 AI_SHOTS=<資料夾> 會順便存截圖。
 */
import { expect, test, mockPianoApi, startAsPiano, wavFixture } from './piano-helpers';
import type { Page } from '@playwright/test';

const SHOTS = process.env.AI_SHOTS;
const KEY = 'sk-ant-e2e-secret';

/** 10 個清楚的音（最後一個當泛音刪掉），加一個太弱、沒過門檻的 G4 */
const FAKE_WORKER = `
const nFrames = 1100;
const frames = () => {
  const f = new Float32Array(nFrames * 88), o = new Float32Array(nFrames * 88);
  const add = (t, p, on, e) => { o[t * 88 + p - 21] = on; for (let i = t; i < t + 40; i++) f[i * 88 + p - 21] = e; };
  for (let i = 0; i < 9; i++) add(20 + i * 100, 60 + i, 0.9, 0.8);
  add(20, 72, 0.9, 0.8);
  add(960, 67, 0.6, 0.4);
  return { frames: f, onsets: o, nFrames };
};
self.onmessage = (e) => {
  if (e.data.type === 'load') self.postMessage({ type: 'loaded', backend: 'webgl' });
  if (e.data.type === 'run') self.postMessage({ type: 'result', id: e.data.id, raw: frames() });
};`;

async function transcribe(page: Page) {
  await page.route(/transcribe\.worker\.ts/, (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_WORKER }));
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.goto('/transcribe');
  await page.locator('.dropzone input[type=file]').setInputFiles({ name: 'my-song.wav', mimeType: 'audio/wav', buffer: wavFixture(13) });
  await expect(page.locator('.result-bar .count')).toContainText('轉出 10 個音符');
  await page.locator('.ai-fix > summary').click();
}

/** 照 prompt 回一份修改：刪掉 C5、補上候選的 G4 */
function answer(prompt: string) {
  const head = /\{"version":1,"song":"([0-9a-f]+)","part":(\d+)/.exec(prompt)!;
  const c5 = /^(\d+),[\d.]+,C5,/m.exec(prompt)![1];
  const g4 = /^(c\d+),[\d.]+,G4,/m.exec(prompt)![1];
  return JSON.stringify({
    version: 1,
    song: head[1],
    part: Number(head[2]),
    edits: [{ op: 'delete', id: Number(c5), reason: '高八度泛音' }, { op: 'add', candidate: g4, reason: '音型缺口' }],
  });
}

const review = (page: Page) => page.getByRole('region', { name: 'AI 建議的修改' });
const count = (page: Page) => page.locator('.result-bar .count');

test('API key：直接呼叫 AI，試聽、取消一項、套用、還原；key 不存、不送到本站', async ({ page }) => {
  let prompt = '';
  await page.route('https://api.anthropic.com/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    expect(r.request().headers()['x-api-key']).toBe(KEY);
    prompt = r.request().postDataJSON().messages[0].content;
    return r.fulfill({ json: { stop_reason: 'end_turn', content: [{ type: 'text', text: answer(prompt) }] }, headers: { 'access-control-allow-origin': '*' } });
  });
  const leaked: string[] = [];
  page.on('request', (q) => {
    if (!q.url().startsWith('https://api.anthropic.com/') && (q.url() + (q.postData() ?? '') + JSON.stringify(q.headers())).includes(KEY)) leaked.push(q.url());
  });
  await transcribe(page);

  const form = page.getByRole('form', { name: '用 API key 校正' });
  const go = form.getByRole('button', { name: '開始校正' });
  await expect(go).toBeDisabled();
  await form.locator('input[type=password]').fill(` ${KEY} `);
  await go.click();

  await expect(review(page)).toContainText('AI 建議刪 1 個、補 1 個音');
  expect(prompt).not.toContain('my-song');
  await expect(page.getByText('下面播放的是 AI 校正後的音，還沒套用')).toBeVisible();
  await expect(page.getByRole('button', { name: '編輯', exact: true })).toBeDisabled();
  await expect(count(page)).toContainText('轉出 10 個音符');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ai-correction-review.png`, fullPage: true });

  await review(page).getByRole('radio', { name: '聽校正前' }).check();
  await expect(page.getByText('還沒套用', { exact: false }).filter({ hasText: '下面播放的' })).toHaveCount(0);
  // 不要補的那個音，只套用刪除
  await review(page).getByRole('checkbox', { name: /G4/ }).uncheck();
  await review(page).getByRole('button', { name: '套用勾選的 1 項' }).click();
  await expect(count(page)).toContainText('9 個音符（已修改）');
  await expect(review(page)).toHaveCount(0);
  await page.getByRole('button', { name: '還原校正' }).click();
  await expect(count(page)).toContainText('轉出 10 個音符');

  expect(leaked).toEqual([]);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(KEY);
});

test('API key 不能用時說明原因，可以再試；勾「記住」才存在這個瀏覽器', async ({ page, consoleGuard }) => {
  consoleGuard.allow(/Failed to load resource.*401.*api\.anthropic\.com/);
  await page.route('https://api.anthropic.com/**', (r) => r.fulfill({ status: 401, json: {}, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }));
  await transcribe(page);
  const form = page.getByRole('form', { name: '用 API key 校正' });
  await form.locator('input[type=password]').fill(KEY);
  await form.getByRole('checkbox', { name: /記住這把 key/ }).check();
  await form.getByRole('button', { name: '開始校正' }).click();
  await expect(form.getByRole('alert')).toContainText('API key 不能用');
  await expect(form.getByRole('button', { name: '開始校正' })).toBeEnabled();
  const saved = () => page.evaluate(() => localStorage.getItem('yt2midi.aiKey.anthropic'));
  expect(await saved()).toBe(KEY);
  await form.getByRole('checkbox', { name: /記住這把 key/ }).uncheck();
  expect(await saved()).toBeNull();
});

test('複製 prompt、貼回回覆：格式壞掉可以請 AI 重回，貼對了就能套用；調門檻後舊結果作廢', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await transcribe(page);
  await page.getByRole('radio', { name: '複製 prompt 到自己的 AI' }).check();
  await page.getByRole('button', { name: '複製 prompt' }).click();
  await expect(page.getByRole('button', { name: '複製 prompt（已複製）' })).toBeVisible();
  const prompt = await page.evaluate(() => navigator.clipboard.readText());
  const box = page.getByRole('textbox', { name: '把 AI 的整則回覆貼回來' });
  const read = page.getByRole('button', { name: '讀取回覆' });

  await box.fill(answer(prompt).slice(0, -10));
  await read.click();
  await expect(page.locator('.ai-fix-paste').getByRole('alert')).toContainText('AI 的回覆不完整或格式壞掉');
  await page.getByRole('button', { name: /請 AI 重回一次/ }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('could not be read');

  await box.fill(`以下是我的修改：\n\`\`\`json\n${answer(prompt)}\n\`\`\``);
  await read.click();
  await expect(review(page)).toContainText('AI 建議刪 1 個、補 1 個音');
  if (SHOTS) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: `${SHOTS}/ai-correction-paste-phone.png`, fullPage: true });
    await page.setViewportSize({ width: 1280, height: 720 });
  }

  // 起始門檻調低：候選的 G4 變成轉譜結果，舊的建議對不上了
  await page.getByText('進階設定').click();
  await page.locator('.slider input').first().fill('0.5');
  await expect(count(page)).toContainText('轉出 11 個音符');
  await expect(review(page)).toHaveCount(0);
  await box.fill(answer(prompt));
  await read.click();
  await expect(page.locator('.ai-fix-paste').getByRole('alert')).toContainText('這份回覆不是這次的轉譜');
});
