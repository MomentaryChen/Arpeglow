import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'vite';

/** 資料夾裡所有檔案（遞迴、排序過），相對路徑用 / */
const filesIn = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => path.relative(dir, path.join(e.parentPath, e.name)).replaceAll('\\', '/'))
    .sort();

/**
 * 前端 build 完之後，把 sw/sw.ts 打包成 dist/sw.js（固定檔名、放在根目錄，範圍才涵蓋整個網站）。
 * 快取名稱由輸出的檔案算出：內容沒變的 build 不會讓使用者重新下載。開發伺服器不會有這個檔案。
 */
export function serviceWorker(): Plugin {
  let dist = '';
  return {
    name: 'arpeglow-sw',
    apply: 'build',
    configResolved: (c) => void (dist = path.resolve(c.root, c.build.outDir)),
    async closeBundle() {
      const assets = filesIn(path.join(dist, 'assets')).map((f) => `/assets/${f}`);
      const buildHash = createHash('sha256').update(assets.join('\n')).update(readFileSync(path.join(dist, 'index.html')));
      const mediaHash = createHash('sha256');
      for (const top of ['models', 'samples'])
        for (const f of filesIn(path.join(dist, top))) mediaHash.update(`${top}/${f}\n`).update(readFileSync(path.join(dist, top, f)));
      await build({
        configFile: false,
        logLevel: 'warn',
        define: {
          __SW_BUILD__: JSON.stringify(buildHash.digest('hex').slice(0, 12)),
          __SW_MEDIA__: JSON.stringify(mediaHash.digest('hex').slice(0, 12)),
          __SW_ASSETS__: JSON.stringify(assets),
        },
        build: {
          outDir: dist,
          emptyOutDir: false,
          copyPublicDir: false,
          lib: {
            entry: fileURLToPath(new URL('./sw/sw.ts', import.meta.url)),
            formats: ['iife'],
            name: 'arpeglowSw',
            fileName: () => 'sw.js',
          },
        },
      });
    },
  };
}
