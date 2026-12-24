/**
 * 音檔轉 MIDI 的測試共用。不跑真的模型：轉譜 worker 換成回固定結果的假 worker
 * （通訊協定見 engine.ts 的 WorkerRequest / WorkerResponse），選了音檔馬上有結果。
 */
import { expect, type Page } from '@playwright/test';
import { wavFixture } from './piano-helpers';

/** 10 個清楚的音（C4 到 G#4 各一個，另加一個同時的 C5），加一個太弱、沒過門檻的 G4 */
export const FAKE_WORKER = `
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

export async function fakeModel(page: Page) {
  await page.route(/transcribe\.worker/, (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_WORKER }));
}

export async function chooseAudio(page: Page, name = 'my-song.wav') {
  await page.locator('.dropzone input[type=file]').setInputFiles({ name, mimeType: 'audio/wav', buffer: wavFixture(13) });
}

export const steps = (page: Page) => page.getByRole('list', { name: '步驟' });
export const expectStep = (page: Page, label: string) => expect(steps(page).locator('[aria-current="step"]')).toHaveText(new RegExp(`${label}$`));
/** 目前畫面上的音符數（結果與修正各有一個，只有一個看得到） */
export const noteCount = (page: Page) => page.locator('.tx-count:visible');
export const saveButton = (page: Page) => page.getByRole('button', { name: '存到我的曲子並練習' });

/** 從結果打開「修正」的某一頁 */
export async function openFix(page: Page, tab: '改音符' | '轉譜設定' | '速度' | 'AI 校正') {
  await page.getByRole('button', { name: '修正', exact: true }).click();
  await expectStep(page, '修正');
  await page.getByRole('tab', { name: tab }).click();
}
