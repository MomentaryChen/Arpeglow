// 檢查首頁一開始要下載的 JS 大小（gzip）有沒有超過預算，並列出所有 chunk 的大小。
// 入口由 dist/index.html 的 <script type="module"> 與 <link rel="modulepreload"> 找出來，
// 不靠檔名猜；gzip 大小自己算（compress.mjs 產生的 .gz 只在壓得夠小時才寫）。
// 大小單位與 Vite 的 build 輸出相同（1 kB = 1000 bytes）。
// 用法：pnpm --filter ./web size（要先 build）。超過預算時結束碼為 1，CI 就會失敗。
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { constants, gzipSync } from 'node:zlib';

/** 入口 JS（含 modulepreload 的 chunk）gzip 後的上限。調整時請在 CHANGELOG / PR 說明原因 */
const ENTRY_GZIP_BUDGET_KB = 96;

const dist = fileURLToPath(new URL('../dist', import.meta.url));
const html = await readFile(path.join(dist, 'index.html'), 'utf8').catch(() => {
  console.error('[size] 找不到 dist/index.html，請先執行 pnpm --filter ./web build');
  process.exit(1);
});

const attr = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]+)"`))?.[1];
const initial = new Set();
for (const tag of html.match(/<script\b[^>]*>/g) ?? []) {
  if (attr(tag, 'type') === 'module' && attr(tag, 'src')) initial.add(attr(tag, 'src'));
}
for (const tag of html.match(/<link\b[^>]*>/g) ?? []) {
  if (attr(tag, 'rel') === 'modulepreload' && attr(tag, 'href')) initial.add(attr(tag, 'href'));
}
const initialFiles = new Set([...initial].map((p) => p.replace(/^\//, '')));
if (initialFiles.size === 0) {
  console.error('[size] dist/index.html 裡找不到入口 <script type="module">');
  process.exit(1);
}

const gz = (buf) => gzipSync(buf, { level: constants.Z_BEST_COMPRESSION }).length;
const rows = [];
for (const name of await readdir(path.join(dist, 'assets'))) {
  if (!/\.(m?js|css)$/.test(name)) continue;
  const file = `assets/${name}`;
  const buf = await readFile(path.join(dist, file));
  rows.push({ file, raw: buf.length, gzip: gz(buf), initial: initialFiles.has(file) });
}
rows.sort((a, b) => Number(b.initial) - Number(a.initial) || b.gzip - a.gzip);

const kb = (n) => (n / 1000).toFixed(1).padStart(9);
const width = Math.max(...rows.map((r) => r.file.length), 4);
console.log(`${'file'.padEnd(width)}  ${'raw kB'.padStart(9)}  ${'gzip kB'.padStart(9)}`);
for (const r of rows) console.log(`${r.file.padEnd(width)}  ${kb(r.raw)}  ${kb(r.gzip)}${r.initial ? '  ← 首頁載入' : ''}`);

const entry = rows.filter((r) => r.initial && /\.m?js$/.test(r.file));
const entryRaw = entry.reduce((s, r) => s + r.raw, 0);
const entryGzip = entry.reduce((s, r) => s + r.gzip, 0);
const budget = ENTRY_GZIP_BUDGET_KB * 1000;
console.log(
  `\n[size] 首頁入口 JS：${(entryRaw / 1000).toFixed(1)} kB，gzip ${(entryGzip / 1000).toFixed(1)} kB（預算 ${ENTRY_GZIP_BUDGET_KB} kB）`,
);
if (entryGzip > budget) {
  console.error(`[size] 超過預算 ${((entryGzip - budget) / 1000).toFixed(1)} kB：把不在首頁第一畫面用到的頁面改成 lazy() 載入`);
  process.exit(1);
}
