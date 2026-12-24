import { defineConfig, devices } from '@playwright/test';

/**
 * 瀏覽器端對端測試（pnpm --filter ./web test:e2e）。一律無視窗（headless），自己開 Vite 開發伺服器。
 * 埠預設 5317（避開平常開發用的 5173，不會誤測到別的分支開著的伺服器），可用 E2E_PORT 改。
 * /api 在測試裡用 page.route 擋掉，不需要後端與資料庫。
 *
 * 標了 @slow 的測試（真的跑 Basic Pitch 模型，或要等真實時間、每個超過約 8 秒）不在平常的 test:e2e（PR 的 CI）裡，
 * 發版前才跑（test:e2e:slow，到 main 的 PR，見 .github/workflows/e2e-release.yml）；test:e2e:all 全部跑。
 * 會跑模型的另外標 @model，test:e2e:slow 把它們排在最後一個一個跑：軟體 WebGL 同時跑兩個會互搶到都逾時。
 * 篩選寫在 package.json 的 script：直接 `pnpm exec playwright test <檔案>` 不篩選，一個檔案的測試全部跑。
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
  // ubuntu-latest（公開 repo）有 4 個 vCPU
  workers: CI ? 4 : undefined,
  // 失敗時不要自動開報告視窗
  reporter: CI ? [['github'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    headless: true,
    // 既有測試用中文文字找元素：不管執行的機器是什麼語言，都用中文介面
    locale: 'zh-TW',
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm dev --port ${PORT} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: !CI,
    timeout: 120_000,
  },
});
