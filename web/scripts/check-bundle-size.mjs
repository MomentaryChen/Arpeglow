// 檢查入口 JS 與每個主要頁面要下載的 JS（gzip）有沒有超過預算，並列出所有 chunk 的大小。
// 入口由 dist/index.html 的 <script type="module"> 與 <link rel="modulepreload"> 找出來，
// 各頁的 chunk 由 Vite 的 manifest（dist/.vite/manifest.json）沿著靜態 import 找出來，都不靠檔名猜；gzip 大小自己算（compress.mjs 產生的 .gz 只在壓得夠小時才寫）。
// 大小單位與 Vite 的 build 輸出相同（1 kB = 1000 bytes）。
// 用法：pnpm --filter ./web size（要先 build）。超過預算時結束碼為 1，CI 就會失敗。
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { constants, gzipSync } from 'node:zlib';

/** 入口 JS（含 modulepreload 的 chunk）gzip 後的上限。調整時請在 CHANGELOG / PR 說明原因 */
const ENTRY_GZIP_BUDGET_KB = 90;

/**
 * 第一次就直接打開某一頁時，要下載的全部 JS（含入口）gzip 後的上限。
 * 離上限不到約 2 kB 的頁面留大約 5% 的空間：太貼的話加幾十行程式就要調數字，上限就失去警示的意義；入口的上限（上面）不放寬。
 * modules：這一頁一定會載入的動態 import（原始檔路徑），它們靜態 import 的 chunk 會自動算進來；
 * 頁面打開後才 import() 的東西（TensorFlow.js、alphaTab、AI 校正…）不在內。
 * 某一頁多了「一打開就載入」的 lazy() 時要加到這裡。調整上限時請在 CHANGELOG / PR 說明原因
 */
const ROUTES = [
  { name: '/（鋼琴）', modules: ['src/components/art/PianoScore.tsx'], budgetKb: 102 },
  { name: '/（吉他、烏克麗麗）', modules: ['src/components/ChordHome.tsx', 'src/history/RecentlyViewed.tsx'], budgetKb: 121 },
  { name: '/find', modules: ['src/components/FindSongsPage.tsx'], budgetKb: 106 },
  // 曲庫一打開就列出入門課程（課程內容、目錄、練完的結果，約 11 kB）
  // 選歌的兩列譜（拖曳、索引標籤、熟悉度，components/songShelf，約 11 kB，換掉原本的格狀曲庫）：2026-12 加 9 kB
  { name: '/midi（選曲）', modules: ['src/transcribe/MidiPreviewPage.tsx'], budgetKb: 273 },
  // 打開曲子之後：預設的顯示方式是五線譜，所以包含 VexFlow
  { name: '/midi（含五線譜）', modules: ['src/transcribe/MidiPreviewPage.tsx', 'src/transcribe/StaffView.tsx'], budgetKb: 423 },
  { name: '/chords/play', modules: ['src/chords/ChordPlayPage.tsx'], budgetKb: 165 },
  { name: '/tab', modules: ['src/tab/TabPracticePage.tsx'], budgetKb: 266 },
  { name: '/tuner', modules: ['src/tuner/TunerPage.tsx'], budgetKb: 118 },
  { name: '/transcribe（開始轉譜前）', modules: ['src/transcribe/TranscribePage.tsx'], budgetKb: 125 },
  { name: '/drills（選練習）', modules: ['src/drills/DrillsPage.tsx'], budgetKb: 101 },
  // 每個練習自己打包：五線譜與節奏譜用 VexFlow，吉他、烏克麗麗的練習不能載入它
  { name: '/drills（認音）', modules: ['src/drills/DrillsPage.tsx', 'src/drills/NoteDrill.tsx'], budgetKb: 253 },
  { name: '/drills（打拍子，鋼琴）', modules: ['src/drills/DrillsPage.tsx', 'src/drills/TapDrill.tsx', 'src/drills/BarStaff.tsx'], budgetKb: 273 },
  { name: '/drills（刷弦拍子）', modules: ['src/drills/DrillsPage.tsx', 'src/drills/TapDrill.tsx'], budgetKb: 138 },
  { name: '/drills（指板找音）', modules: ['src/drills/DrillsPage.tsx', 'src/drills/FretDrill.tsx'], budgetKb: 118 },
];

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
let failed = false;
if (entryGzip > budget) {
  console.error(`[size] 超過預算 ${((entryGzip - budget) / 1000).toFixed(1)} kB：把不在首頁第一畫面用到的頁面改成 lazy() 載入`);
  failed = true;
}

// ── 各頁 ──
const manifest = JSON.parse(
  await readFile(path.join(dist, '.vite/manifest.json'), 'utf8').catch(() => {
    console.error('[size] 找不到 dist/.vite/manifest.json（vite.config.ts 的 build.manifest），請重新 build');
    process.exit(1);
  }),
);
const sizeOf = new Map(rows.map((r) => [r.file, r]));

/**
 * 動態 import 的原始檔 → manifest 的 key；找不到回 null。
 * 通常 key 就是原始檔路徑。別的 chunk 也用到這一頁匯出的東西時，Vite 不記原始檔（key 變成 _檔名），
 * 這時用 chunk 的 name（Rollup 取自原始檔名）找，剛好一個才算
 */
function entryKey(src) {
  if (manifest[src]?.isDynamicEntry) return src;
  const name = path.basename(src).replace(/\.\w+$/, '');
  const found = Object.keys(manifest).filter((k) => manifest[k].isDynamicEntry && !manifest[k].src && manifest[k].name === name);
  return found.length === 1 ? found[0] : null;
}

/** 從這些 manifest 項目沿著靜態 import 走到的所有 chunk（不走 dynamicImports） */
function closure(keys) {
  const seen = new Set();
  const visit = (key) => {
    if (seen.has(key)) return;
    seen.add(key);
    manifest[key].imports?.forEach(visit);
  };
  keys.forEach(visit);
  return [...seen].map((key) => manifest[key]);
}

console.log(`\n[size] 各頁第一次打開要下載的 JS（含入口）\n${'raw kB'.padStart(9)}  ${'gzip kB'.padStart(9)}  ${'預算 kB'.padStart(7)}  頁面`);
for (const { name, modules, budgetKb } of ROUTES) {
  const missing = modules.filter((m) => !entryKey(m));
  if (missing.length > 0) {
    console.error(`[size] ${name}：manifest 裡沒有動態載入的 ${missing.join('、')}，檔案搬走或改成靜態 import 時要更新 ROUTES`);
    failed = true;
    continue;
  }
  const chunks = closure(['index.html', ...modules.map(entryKey)]).map((c) => sizeOf.get(c.file));
  const raw = chunks.reduce((s, r) => s + r.raw, 0);
  const gzip = chunks.reduce((s, r) => s + r.gzip, 0);
  console.log(`${kb(raw)}  ${kb(gzip)}  ${String(budgetKb).padStart(9)}  ${name}`);
  if (gzip > budgetKb * 1000) {
    const top = chunks.sort((a, b) => b.gzip - a.gzip).slice(0, 6);
    console.error(
      `[size] ${name} 超過預算 ${((gzip - budgetKb * 1000) / 1000).toFixed(1)} kB。最大的 chunk：${top.map((r) => `${r.file} ${(r.gzip / 1000).toFixed(1)}`).join('、')}`,
    );
    failed = true;
  }
}
if (failed) process.exit(1);
