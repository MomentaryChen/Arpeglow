import { defineConfig, devices } from '@playwright/test';

/**
 * 瀏覽器端對端測試（npm run test:e2e -w web）。一律無視窗（headless），自己開 Vite 開發伺服器。
 * 埠預設 5317（避開平常開發用的 5173，不會誤測到別的分支開著的伺服器），可用 E2E_PORT 改。
 * /api 在測試裡用 page.route 擋掉，不需要後端與資料庫。
 */
const CI = !!process.env.CI;
const PORT = Number(process.env.E2E_PORT) || 5317;
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: './e2e',
  testMatch: '*.spec.ts',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 2 : 0,
  workers: CI ? 2 : undefined,
  // 失敗時不要自動開報告視窗
  reporter: CI ? [['github'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    headless: true,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: !CI,
    timeout: 120_000,
  },
});
