/**
 * 音檔轉 MIDI（/transcribe）與鋼琴模式的提示列。一律無視窗。
 * 轉譜：真的跑 Basic Pitch 模型太重（CI 沒有 GPU），模型檔（/models/basic-pitch/**）一律用 route 擋住：
 * - 先卡住不回：確認選了音檔就開始（檔名、「載入模型…」、步驟 2），按「取消」回到選檔。
 * - 回 404：確認模型載入失敗時顯示錯誤、可以再選一次。
 * 模式提示列：鋼琴模式打開鋼琴的頁面不顯示「這是鋼琴模式的功能」（mode-gate.spec.ts 測的是另一個模式的情況）。
 */
import { expect, test, mockPianoApi, startAsPiano, wavFixture } from './piano-helpers';
import type { Page } from '@playwright/test';

const MODEL = '**/models/basic-pitch/**';

async function openTranscribe(page: Page) {
  await mockPianoApi(page);
  await startAsPiano(page);
  await page.goto('/transcribe');
  await expect(page.getByRole('heading', { level: 1, name: /音檔轉 MIDI/ })).toBeVisible();
}

async function pickAudio(page: Page) {
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.tx-card .dropzone').click();
  const fc = await chooser;
  // 只收音檔
  expect(await fc.element().getAttribute('accept')).toContain('audio/*');
  await fc.setFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: wavFixture() });
}

test('轉譜頁：著作權提醒、檔案不上傳；選了音檔就開始轉，可以取消', async ({ page }) => {
  // 模型檔卡住不回（worker 裡的請求也要擋，所以掛在 context 上）
  await page.context().route(MODEL, () => {});
  await openTranscribe(page);
  await expect(page.getByText('轉出的 MIDI 會重現原曲的旋律與和聲。如果原曲受著作權保護')).toBeVisible();
  await expect(page.getByText('請只轉換你有權使用的音訊')).toBeVisible();
  await expect(page.getByText('轉譜在你的電腦上完成，檔案不會上傳到伺服器')).toBeVisible();
  const steps = page.getByRole('list', { name: '步驟' });
  await expect(steps.locator('[aria-current="step"]')).toContainText('選擇音檔');

  await pickAudio(page);
  await expect(page.locator('.tx-card .dropzone')).toContainText('tone.wav');
  const progress = page.locator('.progress-row');
  await expect(progress).toContainText('載入模型…');
  await expect(steps.locator('[aria-current="step"]')).toContainText('AI 轉譜');

  await progress.getByRole('button', { name: '取消' }).click();
  await expect(progress).toHaveCount(0);
  await expect(page.locator('.tx-card .dropzone')).toContainText('點此選擇檔案');
  await expect(steps.locator('[aria-current="step"]')).toContainText('選擇音檔');
});

test('轉譜模型載入失敗：顯示錯誤，可以再選一次', async ({ page, consoleGuard }) => {
  // 故意讓模型 404：瀏覽器印的 Failed to load resource、inference.ts 印的 tfjs 錯誤（worker 與主執行緒各一次）
  // 和頁面自己的 console.error(e) 都是預期的
  consoleGuard.allow(/Failed to load resource.* @ http:\/\/localhost:\d+\/models\/basic-pitch\//);
  consoleGuard.allow(/^console\.error: Error: Request to \/models\/basic-pitch\/model\.json failed with status code 404/);
  consoleGuard.allow(/^console\.error: Error: 模型載入失敗/);
  await page.context().route(MODEL, (route) => route.fulfill({ status: 404, body: 'not found' }));
  await openTranscribe(page);
  await pickAudio(page);
  await expect(page.locator('.tx-card .error')).toContainText('模型載入失敗，請檢查網路後重試', { timeout: 20_000 });
  await expect(page.locator('.progress-row')).toHaveCount(0);
  await expect(page.locator('.tx-card .dropzone')).toContainText('點這裡或拖曳換一個檔案');
});

test('鋼琴模式打開鋼琴的頁面：不顯示「這是鋼琴模式的功能」，導覽列是鋼琴的', async ({ page }) => {
  await mockPianoApi(page);
  await startAsPiano(page);
  const gate = page.getByRole('complementary', { name: '練習模式提示' });
  const nav = page.getByRole('navigation', { name: '主要功能' });
  for (const [path, heading] of [
    ['/', /打開琴，\s*跟著彈/],
    ['/midi', '練習'],
    ['/practice', '練習紀錄'],
    ['/transcribe', /音檔轉 MIDI/],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading }), path).toBeVisible();
    await expect(page.locator('.app')).toHaveAttribute('data-mode', 'notes');
    await expect(gate, path).toHaveCount(0);
    await expect(page.getByText('這是鋼琴模式的功能')).toHaveCount(0);
    await expect(nav.getByRole('link', { name: '練習', exact: true })).toHaveAttribute('href', '/midi');
    await expect(nav.getByRole('link', { name: '練習紀錄' })).toBeVisible();
  }
});

test('沒選過樂器（預設鋼琴）打開 /midi：也不顯示提示', async ({ page }) => {
  await mockPianoApi(page);
  await page.goto('/midi');
  await expect(page.getByRole('heading', { level: 1, name: '練習' })).toBeVisible();
  await expect(page.locator('.app')).toHaveAttribute('data-mode', 'notes');
  await expect(page.getByRole('complementary', { name: '練習模式提示' })).toHaveCount(0);
});
