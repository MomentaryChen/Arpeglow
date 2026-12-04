import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // 開發時把 /api 轉給後端，前端就不用處理 CORS
    proxy: { '/api': process.env.API_PROXY ?? 'http://localhost:8787' },
  },
});
