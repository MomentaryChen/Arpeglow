/**
 * 音檔轉 MIDI 與「AI 校正」的多國語言（docs/i18n.md）。一律無視窗，不跑真的模型（transcribe-helpers.ts），不連 YouTube 與 AI 服務。
 * 1. 假語言：每一種狀態都沒有寫死的字。鍵盤、譜、卷簾、TAB、同意條款是別的檔案的，這裡不看
 * 2. 英文：一開始就是英文，手機上不會橫向捲動，分頁的標題放得下
 * 設定 I18N_SHOTS=<資料夾> 會順便存英文的截圖。
 */
import { expect, mockPianoApi, startAsPiano, test } from './piano-helpers';
import { openPseudo, unmarkedText } from './i18n-helpers';
import { chooseAudio, fakeModel } from './transcribe-helpers';
import type { Page } from '@playwright/test';

const SHOTS = process.env.I18N_SHOTS;

// 一個測試走完很多種狀態，機器忙的時候 30 秒不夠
test.describe.configure({ timeout: 90_000 });
const VIDEO = '/transcribe?yt=dQw4w9WgXcQ';
/** 不是這一頁的文字：別的檔案畫的東西 */
const SKIP = ['.roll', '.kbd', '.tab-lane', '.fretboard', '.fall', '.score-overlay', '.yt-consent > ul', '.yt-consent > p.muted'];
/** 檔名、AI 服務的名稱與模型、key 的樣子 */
const ALLOW = [/^my-song(\.wav)?( ·)?$/, /^(Claude|DeepSeek)$/, /^(sk|xai)-/, /^(claude|gpt|gemini|grok|glm|qwen|deepseek|anthropic|openai|google|z-ai)[-\d/]/];

const clean = async (page: Page, state: string) => expect(await unmarkedText(page, { root: '.tx-page', skip: SKIP, allow: ALLOW }), state).toEqual([]);
const stepIs = (page: Page, step: 'choose' | 'result' | 'fix') => expect(page.locator('.tx-page')).toHaveAttribute('data-step', step);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const tab = (page: Page, id: string) => page.locator(`#tx-tab-${id}`);

async function setUp(page: Page, instrument = 'piano', consented = true) {
  await fakeModel(page);
  await mockPianoApi(page);
  await page.route(/^https:\/\/([a-z0-9-]+\.)*(youtube|youtube-nocookie|ytimg)\.com\//, (r) =>
    r.request().url().includes('iframe_api')
      ? r.fulfill({
          contentType: 'text/javascript',
          body: 'window.YT = { Player: function (el, o) { window.__yt = o.events; } }; setTimeout(() => window.onYouTubeIframeAPIReady?.(), 0);',
        })
      : r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>player</title>' }),
  );
  await startAsPiano(page, { consented });
  await page.addInitScript((id) => localStorage.setItem('yt2midi.instrument', id), instrument);
}

/** 轉好一個檔案，停在結果 */
async function toResult(page: Page, url = '/transcribe') {
  await page.goto(url);
  await chooseAudio(page);
  await stepIs(page, 'result');
  await expect(page.locator('.tx-go')).toBeEnabled();
}

async function toFix(page: Page, id: string) {
  await page.locator('.tx-second').last().click();
  await stepIs(page, 'fix');
  await tab(page, id).click();
}

/** 一份看得懂的 AI 回覆：刪掉 C5、補上 G4 */
function reply(prompt: string) {
  const head = /\{"version":1,"song":"([0-9a-f]+)","part":(\d+)/.exec(prompt)!;
  const edits = [
    { op: 'delete', id: Number(/^(\d+),[\d.]+,C5,/m.exec(prompt)![1]), reason: '' },
    { op: 'add', candidate: /^(c\d+),[\d.]+,G4,/m.exec(prompt)![1], reason: '' },
  ];
  return JSON.stringify({ version: 1, song: head[1], part: Number(head[2]), edits });
}

/** 假的麥克風：一直響的聲音 */
const mockMic = (page: Page) =>
  page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const dest = ctx.createMediaStreamDestination();
      osc.connect(dest);
      osc.start();
      return dest.stream;
    };
  });

test.describe('沒有寫死的字（假語言）', () => {
  test.beforeEach(({ page }) => openPseudo(page));

  for (const instrument of ['piano', 'guitar', 'ukulele']) {
    test(`選音檔、結果、修正：${instrument}`, async ({ page }) => {
      await setUp(page, instrument);
      await page.goto('/transcribe');
      await expect(page.locator('.tx-example')).toBeVisible();
      await clean(page, '選音檔');
      for (const i of [0, 1, 2]) {
        await page.locator('.tx-source input').nth(i).check();
        await clean(page, `來源 ${i}`);
      }
      if (instrument !== 'piano') {
        await page.locator('#yt-link-input').fill('not a video');
        await page.locator('.yt-link-row button').click();
        await expect(page.locator('#yt-link-error')).toBeVisible();
        await clean(page, '認不出網址');
      }
      await page.route('**/samples/examples/**', () => {});
      await page.locator('.tx-example button').click();
      await expect(page.locator('.progress-row')).toBeVisible();
      await clean(page, '下載範例');
      await page.locator('.progress-row button').click();

      await chooseAudio(page);
      await stepIs(page, 'result');
      await expect(page.locator('.tx-go')).toBeEnabled();
      await clean(page, '結果');
      await page.goBack();
      await expect(page.locator('.tx-kept')).toBeVisible();
      await clean(page, '上一個結果');
      await page.locator('.tx-kept button').click();

      await toFix(page, 'settings');
      if (instrument === 'piano') {
        await tab(page, 'edit').click();
        await clean(page, '改音符');
      }
      for (const id of ['settings', 'tempo', 'ai']) {
        await tab(page, id).click();
        if (id === 'ai') await expect(page.locator('.ai-fix-key')).toBeVisible();
        await clean(page, id);
      }
      await tab(page, 'tempo').click();
      await page.locator('.pf-stepper button').last().click();
      await page.locator('#tx-panel-tempo input[type=checkbox]').check();
      await clean(page, '自己設的速度');
    });
  }

  test('檔案打不開、範例下載失敗、不能存檔', async ({ page, consoleGuard }) => {
    consoleGuard.allow(/.*/);
    await setUp(page);
    await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { configurable: true, value: undefined }));
    await page.goto('/transcribe');
    const error = page.locator('.tx-file .error');
    await page.locator('.dropzone input[type=file]').setInputFiles({ name: 'my-song.wav', mimeType: 'audio/wav', buffer: Buffer.from('not audio') });
    await expect(error).toContainText('瀏覽器無法解碼這個檔案');
    await clean(page, '解不開');
    await page.reload();
    await page.route('**/samples/examples/**', (r) => r.fulfill({ status: 404 }));
    await page.locator('.tx-example button').click();
    await expect(error).toContainText('範例下載失敗');
    await clean(page, '範例下載失敗');
    await chooseAudio(page);
    await stepIs(page, 'result');
    await expect(page.getByTestId('tx-result').getByRole('status')).toBeVisible();
    await clean(page, '不能存檔');
  });

  test('AI 校正：每個服務、錯誤、貼回覆、建議、套用', async ({ page, context, consoleGuard }) => {
    consoleGuard.allow(/Failed to load resource/);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await setUp(page);
    await page.route('https://api.deepseek.com/**', (r) => r.fulfill({ status: 401, json: {}, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }));
    await toResult(page);
    await toFix(page, 'ai');
    const service = page.locator('.ai-fix-key select');
    for (const id of await service.locator('option').evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value))) {
      await service.selectOption(id);
      await clean(page, id);
    }
    await service.selectOption('deepseek');
    await page.locator('.ai-fix-key input[type=password]').fill('sk-x');
    await page.locator('.ai-fix-key [type=submit]').click();
    await expect(page.locator('.ai-fix-key .error')).toBeVisible();
    await clean(page, 'key 不能用');

    await page.locator('.ai-fix-mode input').last().check();
    await clean(page, '複製 prompt');
    await page.locator('.ai-fix-paste li').first().getByRole('button').click();
    await expect(page.locator('.ai-fix-paste li').first()).toContainText('（已複製）');
    const prompt = await page.evaluate(() => navigator.clipboard.readText());
    const box = page.locator('.ai-fix-paste textarea');
    const read = page.locator('.ai-fix-paste .btn.primary');
    await box.fill('?');
    await read.click();
    await expect(page.locator('.ai-fix-paste .error')).toBeVisible();
    await clean(page, '看不懂的回覆');
    await box.fill(reply(prompt));
    await read.click();
    await expect(page.locator('.ai-fix-review')).toBeVisible();
    await expect(page.locator('.tx-preview')).toBeVisible();
    await clean(page, '建議');
    await page.locator('.ai-fix-review .btn.primary').click();
    await expect(page.locator('.ai-fix-applied')).toBeVisible();
    await clean(page, '套用了');
    await tab(page, 'settings').click();
    await expect(page.locator('#tx-panel-settings .tx-warn')).toBeVisible();
    await clean(page, '改過音符的提醒');
  });

  test('YouTube：同意、錄音卡片、麥克風視窗、錄音中、錄不成的原因', async ({ page, consoleGuard }) => {
    consoleGuard.allow(/Failed to load resource/);
    await setUp(page, 'piano', false);
    await mockMic(page);
    await page.goto(VIDEO);
    await expect(page.locator('.yt-consent')).toBeVisible();
    await clean(page, '同意');
    await page.locator('.yt-consent .pf-main').click();
    const card = page.locator('.yt-capture');
    await expect(card.locator('iframe')).toBeVisible();
    await clean(page, '錄音卡片');
    await card.locator('.link-btn').click();
    const dialog = page.locator('.yt-mic-dialog');
    await clean(page, '麥克風視窗');

    for (const name of ['NotAllowedError', 'NotFoundError', 'NotReadableError', 'UnknownError']) {
      await page.evaluate((n) => {
        const w = window as unknown as { __realMic?: MediaDevices['getUserMedia'] };
        w.__realMic ??= navigator.mediaDevices.getUserMedia;
        navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('x', n));
      }, name);
      if (!(await dialog.isVisible())) await card.locator('.link-btn').click();
      await dialog.locator('.primary').click();
      await expect(card.locator('.error')).toBeVisible();
      await clean(page, name);
    }
    await page.evaluate(() => (navigator.mediaDevices.getUserMedia = (window as unknown as { __realMic: MediaDevices['getUserMedia'] }).__realMic));
    await card.locator('.link-btn').click();
    await dialog.locator('.primary').click();
    await expect(card.getByRole('status')).toBeVisible();
    await clean(page, '錄音中');

    for (const code of [100, 150]) {
      await page.evaluate((data) => (window as unknown as { __yt: { onError(e: { data: number }): void } }).__yt.onError({ data }), code);
      await expect(card.locator('.warn').first()).toBeVisible();
      await clean(page, `播放器錯誤 ${code}`);
    }
  });

  for (const secure of [true, false]) {
    test(`不能錄音：${secure ? '瀏覽器不支援' : '不是 https'}`, async ({ page }) => {
      await setUp(page);
      await page.addInitScript((ok) => {
        for (const m of ['getUserMedia', 'getDisplayMedia']) Object.defineProperty(MediaDevices.prototype, m, { configurable: true, value: undefined });
        if (!ok) Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false });
      }, secure);
      await page.goto(VIDEO);
      await expect(page.locator('.yt-capture .warn')).toBeVisible();
      await clean(page, '不能錄音');
    });
  }
});

test.describe('英文', () => {
  test('文案、檔名與播放器都是英文，晚一點才下載的部分不先閃中文', async ({ page }) => {
    await setUp(page, 'guitar');
    await page.addInitScript(() => {
      const seen = ((window as any).seen = new Set<string>());
      new MutationObserver(() => {
        for (const el of document.querySelectorAll('.tx-listen .pf-song-tools, .ai-fix, .tx-steps')) if (/\p{Script=Han}/u.test(el.textContent!)) seen.add(el.textContent!);
      }).observe(document, { childList: true, subtree: true, characterData: true });
    });
    await page.goto('/transcribe?lang=en');
    await expect(page.getByRole('heading', { level: 1, name: 'Audio to TAB' })).toBeVisible();
    await expect(page.locator('.tx-example')).toContainText('“Ode to Joy”, 9 seconds, synthesised with this site’s guitar sound');
    await chooseAudio(page);
    await expect(page.locator('.tx-count:visible')).toHaveText('10 notes');
    await expect(page.getByRole('region', { name: 'Listen' }).getByRole('button', { name: 'Play', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Fix', exact: true }).click();
    await expect(page.getByRole('tab')).toHaveText(['Settings', 'Tempo', 'AI correction']);
    await page.getByRole('tab', { name: 'AI correction' }).click();
    const form = page.getByRole('form', { name: 'Correct with an API key' });
    await expect(form).toContainText('run by Anthropic in the United States');
    await form.getByRole('combobox', { name: 'AI service' }).selectOption({ label: 'Alibaba Cloud Bailian (Zhipu GLM, Qwen)' });
    await expect(form.getByRole('link', { name: 'create one at Alibaba Cloud Bailian' })).toBeVisible();
    expect(await page.evaluate(() => [...(window as any).seen])).toEqual([]);
  });

  for (const instrument of ['piano', 'ukulele']) {
    test(`${instrument}：各種寬度都不會橫向捲動，分頁的標題放得下`, async ({ page }) => {
      await setUp(page, instrument);
      const check = async (state: string) => {
        for (const width of [360, 768, 1280]) {
          await page.setViewportSize({ width, height: 800 });
          expect(await overflow(page), `${state} ${width}px`).toBeLessThanOrEqual(0);
          const cut = await page.evaluate(() =>
            [...document.querySelectorAll<HTMLElement>('.tx-page :is(.pf-btn, .btn, [role=tab], .tx-steps li, .toggle-group label)')]
              .filter((el) => el.checkVisibility() && !el.closest('.roll, .fretboard') && el.scrollWidth > el.clientWidth + 1)
              .map((el) => el.textContent),
          );
          expect(cut, `${state} ${width}px`).toEqual([]);
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/${instrument}-${state}-${width}.png`, fullPage: true });
        }
      };
      await page.goto(`${VIDEO}&lang=en`);
      await expect(page.locator('.yt-capture')).toBeVisible();
      await check('capture');
      await page.goto('/transcribe');
      await expect(page.locator('.tx-example')).toBeVisible();
      await check('choose');
      await chooseAudio(page);
      await stepIs(page, 'result');
      await check('result');
      await toFix(page, 'settings');
      for (const id of ['settings', 'tempo', 'ai']) {
        await tab(page, id).click();
        await check(id);
      }
      await page.locator('.ai-fix-mode input').last().check();
      await check('paste');
    });
  }
});
