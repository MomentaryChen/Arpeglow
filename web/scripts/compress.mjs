// build 後預先產生 .br / .gz：後端的 @fastify/static 開了 preCompressed，
// 會依瀏覽器的 Accept-Encoding 直接送壓縮好的檔案，不用每次請求即時壓縮。
// 只用 node:zlib，不另外加套件。
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { promisify } from 'node:util';

const brotli = promisify(brotliCompress);
const gz = promisify(gzip);

const dist = fileURLToPath(new URL('../dist', import.meta.url));
// 文字類與模型權重（.bin 也壓得動一些）；mp3 / png 本身已壓縮，不處理
const EXTS = new Set(['.js', '.mjs', '.css', '.html', '.svg', '.json', '.txt', '.bin', '.map']);
const MIN_BYTES = 1024;
/** 壓縮後至少要小 10% 才保留，不然直接送原檔就好 */
const MIN_RATIO = 0.9;

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(p);
    else yield p;
  }
}

let raw = 0;
let br = 0;
let count = 0;
for await (const file of walk(dist)) {
  if (!EXTS.has(path.extname(file))) continue;
  if ((await stat(file)).size < MIN_BYTES) continue;
  const data = await readFile(file);
  const [b, g] = await Promise.all([
    brotli(data, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
        [constants.BROTLI_PARAM_SIZE_HINT]: data.length,
      },
    }),
    gz(data, { level: constants.Z_BEST_COMPRESSION }),
  ]);
  if (b.length < data.length * MIN_RATIO) await writeFile(`${file}.br`, b);
  if (g.length < data.length * MIN_RATIO) await writeFile(`${file}.gz`, g);
  raw += data.length;
  br += Math.min(b.length, data.length);
  count++;
}
const kb = (n) => `${(n / 1024).toFixed(1)} kB`;
console.log(`[compress] ${count} 個檔案：${kb(raw)} → brotli ${kb(br)}`);
