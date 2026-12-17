/**
 * 後端 build：先用 tsc 做型別檢查（不輸出），再用 esbuild 把 src/index.ts、src/cli.ts 打包成 dist/*.js。
 *
 * 為什麼要打包：@arpeglow/midi-core 匯出的是 .ts 原始碼（網頁 Vite、App Metro 直接吃原始碼），
 * Node 不能直接載入，所以把後端用到的 midi-core 程式碼（目前只有 chords.ts）打包進 dist。
 * 其他套件（fastify、pg…）維持外部相依，由 Docker image 裡的 pnpm deploy --prod（infra/Dockerfile）安裝。
 * 輸出仍然是 dist/index.js、dist/cli.js，與原本 tsc 的路徑相同（import.meta.url 的相對路徑不變）。
 */
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

await build({
  entryPoints: ['src/index.ts', 'src/cli.ts'],
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // 正式環境會安裝的 dependencies 不打包；只有 devDependencies 裡的 workspace 套件（midi-core）會被打包進來
  external: Object.keys(pkg.dependencies ?? {}),
  logLevel: 'info',
});
