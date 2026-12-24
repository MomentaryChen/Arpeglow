/**
 * 轉譜頁「用範例試試」的三段音檔：public/samples/examples/{piano,guitar,ukulele}.mp3。
 * 旋律都是公有領域（貝多芬〈歡樂頌〉、法國民謠〈小星星〉），聲音由本站的音色離線合成：
 * - 鋼琴：public/samples/piano（Salamander Grand Piano，CC BY 3.0）
 * - 吉他、烏克麗麗：packages/midi-core/src/pluckDsp.ts 的撥弦合成
 * 需要 PATH 上有 ffmpeg。在 web/ 執行：pnpm exec tsx scripts/example-audio.ts
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderPluck, voiceGain, type StringInstrumentId } from '../../packages/midi-core/src/pluckDsp';
import { sampleList } from '../src/transcribe/piano';

const SR = 44100;
const SAMPLES = fileURLToPath(new URL('../public/samples/piano/', import.meta.url));
const OUT = fileURLToPath(new URL('../public/samples/examples/', import.meta.url));

/** 音高、幾拍；音高可以是和弦 */
type Step = [pitch: number | number[], beats: number];
interface Note { pitch: number; start: number; dur: number; vel: number }

function lay(steps: Step[], beat: number, vel: number): Note[] {
  let t = 0.25;
  return steps.flatMap(([p, beats]) => {
    const start = t;
    t += beats * beat;
    return [p].flat().map((pitch) => ({ pitch, start, dur: beats * beat * 0.96, vel }));
  });
}

const ODE: Step[] = [
  [64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1],
  [60, 1], [60, 1], [62, 1], [64, 1], [64, 1.5], [62, 0.5], [62, 2],
  [64, 1], [64, 1], [65, 1], [67, 1], [67, 1], [65, 1], [64, 1], [62, 1],
  [60, 1], [60, 1], [62, 1], [64, 1], [62, 1.5], [60, 0.5], [60, 2],
];
const TWINKLE: Step[] = [
  [60, 1], [60, 1], [67, 1], [67, 1], [69, 1], [69, 1], [67, 2],
  [65, 1], [65, 1], [64, 1], [64, 1], [62, 1], [62, 1], [60, 2],
];

function decode(file: string): Float32Array {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
}

/** 從第一個聽得到的取樣點開始（往前留 2 ms） */
function trimOnset(d: Float32Array): Float32Array {
  const peak = d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const i = d.findIndex((v) => Math.abs(v) >= peak * 0.02);
  return d.subarray(Math.max(0, i - Math.round(0.002 * SR)));
}

/** 把一個音加進 out：rate 是重播速度（換音高），音長結束後 0.12 秒收掉 */
function mix(out: Float32Array, wave: Float32Array, n: Note, rate: number, gain: number) {
  const from = Math.round(n.start * SR);
  const hold = Math.round(n.dur * SR);
  const len = Math.min(hold + Math.round(0.12 * SR), Math.floor((wave.length - 1) / rate), out.length - from);
  for (let i = 0; i < len; i++) {
    const x = i * rate;
    const k = Math.floor(x);
    const fade = i < hold ? 1 : 1 - (i - hold) / (0.12 * SR);
    out[from + i] += (wave[k] + (wave[k + 1] - wave[k]) * (x - k)) * gain * Math.max(0, fade);
  }
}

function save(name: string, out: Float32Array) {
  const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const pcm = out.map((v) => (v / peak) * 0.8);
  const file = path.join(OUT, `${name}.mp3`);
  execFileSync(
    'ffmpeg',
    ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '96k', '-map_metadata', '-1', file],
    { input: Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength) },
  );
  console.log(`${name}: ${(out.length / SR).toFixed(1)} s → ${file}`);
}

const buffer = (notes: Note[], tail: number) =>
  new Float32Array(Math.ceil((Math.max(...notes.map((n) => n.start + n.dur)) + tail) * SR));

function piano(notes: Note[]) {
  const bank = sampleList().map(({ pitch, file }) => ({ pitch, file }));
  const cache = new Map<number, Float32Array>();
  const out = buffer(notes, 0.8);
  for (const n of notes) {
    const s = bank.reduce((a, b) => (Math.abs(b.pitch - n.pitch) < Math.abs(a.pitch - n.pitch) ? b : a));
    if (!cache.has(s.pitch)) cache.set(s.pitch, trimOnset(decode(path.join(SAMPLES, s.file))));
    mix(out, cache.get(s.pitch)!, n, 2 ** ((n.pitch - s.pitch) / 12), (n.vel / 127) ** 2);
  }
  save('piano', out);
}

function strings(instrument: StringInstrumentId, notes: Note[]) {
  const out = buffer(notes, 1);
  notes.forEach((n, i) => {
    const wave = renderPluck({ hz: 440 * 2 ** ((n.pitch - 69) / 12), sampleRate: SR, instrument, layer: 'hard', seed: i + 1 });
    mix(out, wave, n, 1, voiceGain(n.vel));
  });
  save(instrument, out);
}

mkdirSync(OUT, { recursive: true });
const beat = 0.5;
piano([
  ...lay(ODE, beat, 96),
  // 左手：一小節一組五度
  ...lay([[[48, 55], 4], [[43, 50], 4], [[48, 55], 4], [[43, 50], 4], [[48, 55], 4], [[43, 50], 4], [[48, 55], 4], [[43, 50], 2], [[48, 55], 2]], beat, 72),
]);
// 吉他第 1–3 弦的旋律，每兩小節第一拍加一個空弦低音
strings('guitar', [...lay(ODE.slice(0, 15), beat, 100), ...lay([[48, 4], [43, 4], [48, 4], [43, 4]], beat, 76)]);
strings('ukulele', lay(TWINKLE, beat, 100));
