import { defineConfig, devices } from '@playwright/test';

/**
 * 選用登入的端對端測試（pnpm --filter ./web test:e2e:account）：真的後端 + PostgreSQL + stub provider，一律無視窗。
 *
 * 跟 playwright.config.ts 分開：那邊的測試用 page.route 擋掉 /api、不需要資料庫（CI 也沒有資料庫）。
 * 這裡自己開一個 API 伺服器（AUTH_STUB=1）與一個 Vite（/api 轉給它），埠都和平常開發、一般 e2e 錯開，
 * 不會誤測到別的分支開著的伺服器。需要 TEST_DATABASE_URL（或 DATABASE_URL），例如本機開發資料庫：
 *   TEST_DATABASE_URL=postgres://yt2midi:yt2midi@localhost:5433/yt2midi pnpm --filter ./web test:e2e:account
 * 沒設定時伺服器照樣啟動（登入功能關閉），測試會略過。
 */
const CI = !!process.env.CI;
const WEB_PORT = Number(process.env.E2E_ACCOUNT_PORT) || 5391;
const API_PORT = Number(process.env.E2E_ACCOUNT_API_PORT) || 8791;
const BASE_URL = `http://localhost:${WEB_PORT}`;
const API_URL = `http://localhost:${API_PORT}`;
const DATABASE_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || '';

export default defineConfig({
  testDir: './e2e-account',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  forbidOnly: CI,
  retries: CI ? 2 : 0,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report/account' }]],
  use: {
    baseURL: BASE_URL,
    headless: true,
    // 既有測試用中文文字找元素：不管執行的機器是什麼語言，都用中文介面
    locale: 'zh-TW',
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'pnpm exec tsx src/index.ts',
      cwd: '../server',
      url: `${API_URL}/api/config`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        PORT: String(API_PORT),
        HOST: '127.0.0.1',
        DATABASE_URL,
        // 網址一定要是瀏覽器看到的 Vite 網址：callback 導回、stub 登入頁、CSRF 的 Origin 檢查都用它
        PUBLIC_ORIGIN: BASE_URL,
        AUTH_STUB: '1',
        // 管理 API 的 Origin 檢查比對 Host，Vite proxy 會改 Host（同開發時的設定，下架通知的 e2e 用）
        ADMIN_ALLOWED_ORIGINS: BASE_URL,
        // 所有測試都從 127.0.0.1 來：全站每個 IP 每分鐘 120 次的 /api 限流，測試一多就會讓 /api/config 回 429（登入功能看起來像關閉）
        RATE_LIMIT_API_PER_MIN: '100000',
        // 登入每個 IP 每 15 分鐘 20 次：整套測試約 20 次登入，CI 重試一個測試就會超過，後面的測試登入被擋（429）
        RATE_LIMIT_AUTH_PER_15MIN: '1000',
        NODE_ENV: 'test',
        COOKIE_SECURE: '0',
      },
    },
    {
      command: `pnpm dev --port ${WEB_PORT} --strictPort`,
      url: BASE_URL,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { API_PROXY: API_URL },
    },
  ],
});
