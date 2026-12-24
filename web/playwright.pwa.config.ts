import { defineConfig, devices } from '@playwright/test';

/**
 * 離線與安裝的端對端測試（pnpm --filter ./web test:e2e:pwa），一律無視窗。
 *
 * 跟 playwright.config.ts 分開：service worker 只有正式 build 才有，所以這裡用真的後端送 web/dist
 *（順便測到正式環境的 CSP、Cache-Control 與 Content-Type）。要先 pnpm build；不需要資料庫或 API key。
 */
const CI = !!process.env.CI;
const PORT = Number(process.env.E2E_PWA_PORT) || 5392;
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: './e2e-pwa',
  testMatch: '*.spec.ts',
  forbidOnly: CI,
  retries: CI ? 2 : 0,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report/pwa' }]],
  use: { baseURL: BASE_URL, headless: true, locale: 'zh-TW', trace: 'on-first-retry' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node dist/index.js',
    cwd: '../server',
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { PORT: String(PORT), HOST: '127.0.0.1', DATABASE_URL: '', YOUTUBE_API_KEY: '', NODE_ENV: 'test' },
  },
});
