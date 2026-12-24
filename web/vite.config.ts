import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json' with { type: 'json' };
import { developmentCsp } from '../server/src/csp';
import { serviceWorker } from './vite-plugin-sw';

/**
 * 文字目錄（messages.<語言>.ts）的 chunk 用所在的位置命名：tuner.en-<hash>.js，不要全部叫 messages.en。
 * service worker 更新時照檔名（去掉 hash）找使用者用過的檔案，同名的話會把每一頁的目錄都下載下來（src/pwa/routes.ts 的 carryOver）
 */
function chunkName({ name, moduleIds }: { name: string; moduleIds: string[] }): string {
  const id = moduleIds.at(-1)?.replaceAll('\\', '/') ?? '';
  const m = name.includes('messages') && /\/src\/(.+?)\/?\.?messages\.(?:([\w-]+)\.)?ts$/.exec(id);
  return m ? `assets/${[m[1].replaceAll('/', '-'), m[2] ?? 'text'].join('.')}-[hash].js` : 'assets/[name]-[hash].js';
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  // 版本號在 build 時寫進前端（顯示在「關於」頁）
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  resolve: {
    // @spotify/basic-pitch 內部寫死 import 完整的 @tensorflow/tfjs（含 layers、data，約 1 MB）。
    // 改指向只含 core + converter + webgl/cpu 後端的精簡版，轉譜 worker 的 bundle 小很多
    alias: [
      {
        find: /^@tensorflow\/tfjs$/,
        replacement: fileURLToPath(new URL('./src/transcribe/tfjs-lite.ts', import.meta.url)),
      },
      // VexFlow 的入口帶進所有類別；只打包五線譜用到的（gzip 少約 19 kB），見 vexflow-lite.js。
      // vexflow-src 是套件裡逐檔的 ESM（package.json 的 exports 沒有開放，所以用路徑指過去）
      { find: /^vexflow\/bravura$/, replacement: fileURLToPath(new URL('./src/transcribe/vexflow-lite.js', import.meta.url)) },
      { find: /^vexflow-src\//, replacement: fileURLToPath(new URL('../src/', import.meta.resolve('vexflow/bravura'))) },
    ],
    // 整個網頁只能有一份 React。pnpm 的 hoisted 佈局可能把 mobile 釘的 react 放在根目錄、
    // 網頁的放在 web/node_modules，react-dom 再帶自己的一份；dedupe 讓所有 import 都從 web 解析
    dedupe: ['react', 'react-dom'],
  },
  // 轉譜 worker 用 ES module 格式（預設 iife 不支援 worker 內的 code splitting）
  worker: { format: 'es' },
  // dist/.vite/manifest.json：每個 chunk 靜態 import 了誰，scripts/check-bundle-size.mjs 用它算各頁要下載多少
  build: { manifest: true, rollupOptions: { output: { chunkFileNames: chunkName } } },
  optimizeDeps: {
    // 開發模式：basic-pitch 若被預先打包，alias 進去的 tfjs-lite 會被複製一份，
    // 變成兩份後端註冊；不預先打包它，就和我們的程式共用同一個 tfjs-core
    exclude: ['@spotify/basic-pitch'],
  },
  server: {
    port: 5173,
    // 與正式環境同一份來源清單：用到沒列的外部網站，開發時和 e2e 就會被擋下來
    headers: { 'Content-Security-Policy': developmentCsp() },
    // 開發時把 /api 轉給後端，前端就不用處理 CORS。
    // API_PROXY（或 API_PROXY_TARGET）可改指到別的後端，例如 web/dev/mock-admin.mjs（http://localhost:8788）
    proxy: { '/api': process.env.API_PROXY || process.env.API_PROXY_TARGET || 'http://localhost:8787' },
  },
});
