import { defineConfig } from '@playwright/test';

/**
 * 介紹頁示範短片的錄製（pnpm --filter ./web demo:record），不是測試，不在 CI 跑。
 * 自己開 Vite 開發伺服器；錄好的 webm 與剪輯時間點寫到 demo/out/，再由 encode.mjs 轉成 docs/demo/ 的 mp4 與 jpg。
 */
const PORT = Number(process.env.E2E_PORT) || 5318;
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: '.',
  testMatch: '*.demo.ts',
  workers: 1,
  timeout: 180_000,
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    headless: true,
    viewport: { width: 960, height: 540 },
    deviceScaleFactor: 1,
    colorScheme: 'dark',
    locale: 'zh-TW',
  },
  webServer: {
    command: `pnpm dev --port ${PORT} --strictPort --host 127.0.0.1`,
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
