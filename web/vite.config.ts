import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  plugins: [react()],
  // 版本號在 build 時寫進前端（顯示在「關於」頁）
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: {
    port: 5173,
    // 開發時把 /api 轉給後端，前端就不用處理 CORS。
    // API_PROXY（或 API_PROXY_TARGET）可改指到別的後端，例如 web/dev/mock-admin.mjs（http://localhost:8788）
    proxy: { '/api': process.env.API_PROXY || process.env.API_PROXY_TARGET || 'http://localhost:8787' },
  },
});
