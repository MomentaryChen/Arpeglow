import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // 開發時把 /api 轉給後端，前端就不用處理 CORS。
    // API_PROXY（或 API_PROXY_TARGET）可改指到別的後端，例如 web/dev/mock-admin.mjs（http://localhost:8788）
    proxy: { '/api': process.env.API_PROXY || process.env.API_PROXY_TARGET || 'http://localhost:8787' },
  },
});
