/**
 * 把 demo/out/ 錄好的 webm 剪成介紹頁用的短片：docs/demo/<name>.mp4（960×540、24 fps、H.264、無聲）
 * 與海報畫面 docs/demo/<name>.jpg。剪輯點來自 record.demo.ts 寫的 <name>.json。
 * ffmpeg 用 PATH 上的，或用環境變數 FFMPEG 指定。
 *
 *   node demo/encode.mjs            # 三支都轉
 *   node demo/encode.mjs search     # 只轉一支
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, 'out');
const DEST = join(HERE, '..', '..', 'docs', 'demo');
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const names = process.argv.slice(2).length ? process.argv.slice(2) : ['search', 'transcribe', 'practice'];

for (const name of names) {
  const webm = join(OUT, `${name}.webm`);
  const meta = join(OUT, `${name}.json`);
  if (!existsSync(webm) || !existsSync(meta)) throw new Error(`${name}: 先跑 demo:record（找不到 ${webm} 或 ${meta}）`);
  const { cuts, poster } = JSON.parse(readFileSync(meta, 'utf8'));
  const parts = cuts.map(([a, b], i) => `[0:v]trim=start=${a.toFixed(3)}:end=${b.toFixed(3)},setpts=PTS-STARTPTS[p${i}]`);
  const joined = cuts.map((_, i) => `[p${i}]`).join('');
  const filter = `${parts.join(';')};${joined}concat=n=${cuts.length}:v=1:a=0,fps=24,scale=960:540:flags=lanczos,format=yuv420p[v]`;
  const mp4 = join(DEST, `${name}.mp4`);
  execFileSync(
    FFMPEG,
    ['-y', '-loglevel', 'error', '-i', webm, '-filter_complex', filter, '-map', '[v]', '-an',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '26', '-tune', 'animation', '-movflags', '+faststart', mp4],
    { stdio: 'inherit' },
  );
  execFileSync(
    FFMPEG,
    ['-y', '-loglevel', 'error', '-ss', String(poster), '-i', mp4, '-frames:v', '1', '-q:v', '3', join(DEST, `${name}.jpg`)],
    { stdio: 'inherit' },
  );
  const length = cuts.reduce((s, [a, b]) => s + (b - a), 0);
  console.log(`${name}: ${length.toFixed(1)} s → ${mp4}`);
}
