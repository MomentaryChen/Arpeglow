// 把 scores.ts 的已知樂譜用 public/samples/piano（Salamander Grand Piano，CC BY 3.0）合成成聲音，
// 再套上不同的錄音條件（踏板、殘響、音量變化、opus 壓縮），輸出模型要的 22050 Hz 單聲道 f32 與正解。
// 用法見 README.md。需要 PATH 上有 ffmpeg。
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sampleList } from '../../src/transcribe/piano';
import { allScores, type Score } from './scores';

const SR = 44100;
const MODEL_SR = 22050;
const SAMPLE_DIR = fileURLToPath(new URL('../../public/samples/piano/', import.meta.url));

export interface Condition {
  name: string;
  /** 踩踏板（沒踩時音在譜上的長度結束就止音） */
  pedal: boolean;
  /** 殘響：RT60 秒數與濕聲比例；null 表示沒有 */
  reverb: { rt60: number; wet: number } | null;
  /** 整體 RMS（dBFS） */
  rmsDb: number;
  /** 緩慢的音量起伏幅度（±dB，週期 13 秒），模擬演奏的強弱與錄音電平變化 */
  swellDb: number;
  /** opus 壓縮再解碼的位元率（kbps）；null 表示不壓 */
  opusKbps: number | null;
}

export const CONDITIONS: Condition[] = [
  { name: 'dry', pedal: false, reverb: null, rmsDb: -20, swellDb: 0, opusKbps: null },
  { name: 'pedal', pedal: true, reverb: null, rmsDb: -20, swellDb: 0, opusKbps: null },
  { name: 'pedal_reverb', pedal: true, reverb: { rt60: 1.2, wet: 0.3 }, rmsDb: -20, swellDb: 0, opusKbps: null },
  // 像 YouTube 上的翻彈影片：踏板、房間殘響、音量起伏、opus 128k
  { name: 'yt', pedal: true, reverb: { rt60: 1.2, wet: 0.3 }, rmsDb: -18, swellDb: 4, opusKbps: 128 },
  // 比較難的影片：大廳殘響、錄得很小聲、起伏大、opus 96k
  { name: 'yt_hard', pedal: true, reverb: { rt60: 2.2, wet: 0.5 }, rmsDb: -30, swellDb: 8, opusKbps: 96 },
];

interface Sample {
  pitch: number;
  data: Float32Array;
}

function decode(file: string, rate: number): Float32Array {
  const out = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'], {
    maxBuffer: 1 << 30,
  });
  return new Float32Array(out.buffer, out.byteOffset, out.byteLength / 4).slice();
}

/** 與 piano.ts 的 findOnset 相同：第一個超過峰值 2% 的取樣點，往前留 2 ms */
function trimOnset(d: Float32Array): Float32Array {
  let peak = 0;
  for (const v of d) peak = Math.max(peak, Math.abs(v));
  let i = 0;
  while (i < d.length && Math.abs(d[i]) < peak * 0.02) i++;
  return d.subarray(Math.max(0, i - Math.round(0.002 * SR)));
}

function loadSamples(): Sample[] {
  return sampleList().map(({ pitch, file }) => ({ pitch, data: trimOnset(decode(path.join(SAMPLE_DIR, file), SR)) }));
}

/** 實際發聲的結束時間：放鍵時踏板踩著，就延到踏板放開 */
export function soundingEnd(start: number, dur: number, pedal: [number, number][]): number {
  const end = start + dur;
  for (const [a, b] of pedal) if (end >= a && end < b) return b;
  return end;
}

function renderDry(score: Score, cond: Condition, samples: Sample[]): Float32Array {
  const out = new Float32Array(Math.ceil(score.length * SR));
  const pedal = cond.pedal ? score.pedal : [];
  const release = 0.12;
  for (const n of score.notes) {
    let s = samples[0];
    for (const x of samples) if (Math.abs(x.pitch - n.pitch) < Math.abs(s.pitch - n.pitch)) s = x;
    const rate = Math.pow(2, (n.pitch - s.pitch) / 12);
    const end = soundingEnd(n.start, n.dur, pedal);
    const len = Math.min(Math.floor((end - n.start + release) * SR), Math.floor((s.data.length - 1) / rate));
    const relStart = Math.floor((end - n.start) * SR);
    const v = n.vel / 127;
    const gain = v * v;
    // 越弱越悶：一階低通，截止頻率隨力度上升
    const fc = 1500 + v * v * 9000;
    const alpha = 1 - Math.exp((-2 * Math.PI * fc) / SR);
    let lp = 0;
    const o = Math.round(n.start * SR);
    for (let i = 0; i < len && o + i < out.length; i++) {
      const x = i * rate;
      const j = Math.floor(x);
      const f = x - j;
      const smp = s.data[j] * (1 - f) + s.data[j + 1] * f;
      lp += alpha * (smp - lp);
      const env = i < relStart ? 1 : Math.max(0, 1 - (i - relStart) / (release * SR));
      out[o + i] += lp * gain * env;
    }
  }
  return out;
}

// ---- 殘響：指數衰減的雜訊脈衝響應，FFT 重疊相加卷積 ----

function fft(re: Float64Array, im: Float64Array, inverse: boolean) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) (re[i] /= n), (im[i] /= n);
}

function impulse(rt60: number, seed: number): Float32Array {
  const len = Math.floor(rt60 * 1.2 * SR);
  const ir = new Float32Array(len);
  let a = seed;
  const rnd = () => ((a = (a * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
  const pre = Math.floor(0.015 * SR);
  let lp = 0;
  for (let i = pre; i < len; i++) {
    const t = (i - pre) / SR;
    // 高頻衰減得比較快：越後面越悶
    const alpha = Math.max(0.05, 0.9 * Math.exp(-t / (rt60 * 0.5)));
    lp += alpha * (rnd() - lp);
    ir[i] = lp * Math.exp((-6.91 * t) / rt60);
  }
  let e = 0;
  for (const v of ir) e += v * v;
  const k = 1 / Math.sqrt(e);
  for (let i = 0; i < len; i++) ir[i] *= k;
  return ir;
}

function convolve(x: Float32Array, h: Float32Array): Float32Array {
  const block = 1 << 16;
  let n = 1;
  while (n < block + h.length) n <<= 1;
  const hr = new Float64Array(n);
  const hi = new Float64Array(n);
  hr.set(h);
  fft(hr, hi, false);
  const out = new Float32Array(x.length);
  for (let o = 0; o < x.length; o += block) {
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    re.set(x.subarray(o, Math.min(x.length, o + block)));
    fft(re, im, false);
    for (let i = 0; i < n; i++) {
      const r = re[i] * hr[i] - im[i] * hi[i];
      im[i] = re[i] * hi[i] + im[i] * hr[i];
      re[i] = r;
    }
    fft(re, im, true);
    for (let i = 0; i < n && o + i < out.length; i++) out[o + i] += re[i];
  }
  return out;
}

function applyCondition(dry: Float32Array, cond: Condition): Float32Array {
  let y = dry;
  if (cond.reverb) {
    const wet = convolve(dry, impulse(cond.reverb.rt60, 7));
    // 濕聲比例以能量計
    let ed = 0;
    let ew = 0;
    for (let i = 0; i < dry.length; i++) (ed += dry[i] * dry[i]), (ew += wet[i] * wet[i]);
    const g = Math.sqrt((ed / ew) * (cond.reverb.wet / (1 - cond.reverb.wet)));
    y = new Float32Array(dry.length);
    for (let i = 0; i < y.length; i++) y[i] = dry[i] + wet[i] * g;
  }
  if (cond.swellDb) {
    y = y.slice();
    for (let i = 0; i < y.length; i++) y[i] *= Math.pow(10, (cond.swellDb * Math.sin((2 * Math.PI * i) / (13 * SR))) / 20);
  }
  let e = 0;
  for (const v of y) e += v * v;
  const rms = Math.sqrt(e / y.length);
  const k = Math.pow(10, cond.rmsDb / 20) / rms;
  const out = new Float32Array(y.length);
  // 簡單的軟限幅，避免爆音（YouTube 的翻彈影片大多也有限幅）
  for (let i = 0; i < y.length; i++) out[i] = Math.tanh(y[i] * k);
  return out;
}

/** 轉成模型的輸入（22050 Hz）；有指定就先經過 opus 壓縮再解碼 */
function toModelInput(x: Float32Array, cond: Condition, tmpBase: string): Float32Array {
  const raw = tmpBase + '.44k.tmp';
  writeFileSync(raw, Buffer.from(x.buffer, x.byteOffset, x.byteLength));
  const input = ['-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', raw];
  let src = input;
  if (cond.opusKbps) {
    const opus = tmpBase + '.webm';
    execFileSync('ffmpeg', ['-v', 'error', '-y', ...input, '-c:a', 'libopus', '-b:a', `${cond.opusKbps}k`, opus]);
    src = ['-i', opus];
  }
  const out = execFileSync('ffmpeg', ['-v', 'error', ...src, '-ac', '1', '-ar', String(MODEL_SR), '-f', 'f32le', '-'], {
    maxBuffer: 1 << 30,
  });
  rmSync(raw);
  rmSync(tmpBase + '.webm', { force: true });
  return new Float32Array(out.buffer, out.byteOffset, out.byteLength / 4).slice();
}

export interface TruthNote {
  pitch: number;
  onset: number;
  /** 實際發聲的結束（踩踏板時延到放開踏板） */
  offset: number;
}

export function renderAll(outDir: string) {
  mkdirSync(outDir, { recursive: true });
  const samples = loadSamples();
  for (const score of allScores()) {
    for (const cond of CONDITIONS) {
      const base = path.join(outDir, `${score.name}__${cond.name}`);
      const audio = toModelInput(applyCondition(renderDry(score, cond, samples), cond), cond, base);
      writeFileSync(base + '.f32', Buffer.from(audio.buffer, audio.byteOffset, audio.byteLength));
      const pedal = cond.pedal ? score.pedal : [];
      const truth: TruthNote[] = score.notes.map((n) => ({ pitch: n.pitch, onset: n.start, offset: soundingEnd(n.start, n.dur, pedal) }));
      writeFileSync(base + '.truth.json', JSON.stringify(truth));
      console.log(`${path.basename(base)}  ${(audio.length / MODEL_SR).toFixed(1)} s  ${truth.length} notes`);
    }
  }
}

export function readF32(file: string): Float32Array {
  const b = readFileSync(file);
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4).slice();
}
