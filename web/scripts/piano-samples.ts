// 重新產生 public/samples/piano/*.mp3（Salamander Grand Piano V3，CC BY 3.0）。
//
//   pnpm exec tsx web/scripts/piano-samples.ts [原始檔暫存資料夾]
//
// 從 Tone.js 的 mp3 組（固定在某個 commit）下載 30 個原始檔到暫存資料夾（已存在就不重抓，
// 不要 commit 原始檔），再用 ffmpeg 轉成單聲道、依音區裁長度（piano.ts 的 sampleTrim）、
// 尾端淡出、48 kbps CBR mp3。需要 PATH 上有 ffmpeg / ffprobe。
//
// 產生後記得把 piano.ts 的 SAMPLE_VERSION 加一（瀏覽器會快取舊檔 7 天）。
//
// 為什麼是 48 kbps：原始檔本身是約 38 kbps 的立體聲、11 kHz 以上幾乎沒有內容，
// 轉成單聲道後 48 kbps 已經不會再損失什麼；以前的 80 kbps 只是讓檔案變大。
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sampleList, sampleTrim } from '../src/transcribe/piano';

const TONE_COMMIT = 'efd8296360f9526e379bfbe5c1698ff54d6a1d34';
const SOURCE_URL = `https://raw.githubusercontent.com/Tonejs/audio/${TONE_COMMIT}/salamander/`;
const BITRATE = '48k';

const outDir = fileURLToPath(new URL('../public/samples/piano/', import.meta.url));
const srcDir = path.resolve(process.argv[2] ?? path.join(tmpdir(), 'salamander-src'));
mkdirSync(srcDir, { recursive: true });

function probeDuration(file: string): number {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  return Number(String(out).trim());
}

let before = 0;
for (const f of readdirSync(outDir)) if (f.endsWith('.mp3')) before += statSync(path.join(outDir, f)).size;

let after = 0;
let seconds = 0;
for (const { pitch, file } of sampleList()) {
  const src = path.join(srcDir, file);
  if (!existsSync(src)) {
    const res = await fetch(SOURCE_URL + file);
    if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
    writeFileSync(src, Buffer.from(await res.arrayBuffer()));
  }
  const { maxSec, fadeSec } = sampleTrim(pitch);
  const len = Math.min(maxSec, probeDuration(src));
  const fade = Math.min(fadeSec, len);
  const dst = path.join(outDir, file);
  execFileSync('ffmpeg', [
    '-v', 'error', '-y',
    '-i', src,
    '-t', len.toFixed(3),
    '-ac', '1',
    '-af', `afade=t=out:st=${(len - fade).toFixed(3)}:d=${fade.toFixed(3)}`,
    '-map_metadata', '-1',
    '-c:a', 'libmp3lame', '-b:a', BITRATE,
    dst,
  ]);
  const size = statSync(dst).size;
  after += size;
  seconds += len;
  console.log(`${file.padEnd(8)} ${len.toFixed(1).padStart(5)} s  fade ${fade.toFixed(1)} s  ${(size / 1024).toFixed(0).padStart(4)} KB`);
}
const mb = (n: number) => (n / 1024 / 1024).toFixed(2);
console.log(`total ${seconds.toFixed(0)} s of audio, ${mb(before)} MB -> ${mb(after)} MB`);
console.log(`decoded at 48 kHz (mono float32): about ${((seconds * 48000 * 4) / 1024 / 1024).toFixed(0)} MB`);
