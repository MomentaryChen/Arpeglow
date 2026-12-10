/**
 * How fast is the basic-pitch model the site already ships, and how well do its note posteriors
 * verify an expected chord? Runs on the tfjs CPU backend in Node (a desktop number, not a phone number).
 *   npm install && node --experimental-strip-types src/benchBasicPitch.ts
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import * as tf from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-backend-cpu';
import '@tensorflow/tfjs-backend-wasm';
import { loadGraphModel } from '@tensorflow/tfjs-converter';
import { GUITAR, GUITAR_ALT_VOICINGS, UKULELE, type Instrument } from './instruments.ts';
import { FS, mulberry32 } from './synth.ts';
import { CONDITIONS, renderClip } from './render.ts';
import { makeVerifier, DEFAULT_CONFIG } from './chords.ts';
import { auc } from './experiment.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const MODEL_DIR = join(HERE, '..', 'node_modules', '@spotify', 'basic-pitch', 'model');
const SR = 22050;
const N = 43844; // fixed input length: 2 s at 22050 Hz minus one hop
const FPS = SR / 256;

// BACKEND=wasm (default, closest to what a phone without good WebGL would run) or cpu (plain JS, what tfjs-lite.ts falls back to)
const BACKEND = process.env.BACKEND ?? 'wasm';
await tf.setBackend(BACKEND);
await tf.ready();
const RENDERS = Number(process.env.RENDERS ?? 6);
const json = JSON.parse(readFileSync(join(MODEL_DIR, 'model.json'), 'utf8'));
const bin = readFileSync(join(MODEL_DIR, 'group1-shard1of1.bin'));
const model = await loadGraphModel({
  load: async () => ({
    modelTopology: json.modelTopology,
    weightSpecs: json.weightsManifest[0].weights,
    weightData: bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength),
    format: json.format,
    generatedBy: json.generatedBy,
    convertedBy: json.convertedBy,
  }),
});

/** 48 kHz -> 22.05 kHz with a short windowed-sinc low-pass */
function resample(x: Float32Array): Float32Array {
  const ratio = FS / SR;
  const out = new Float32Array(Math.floor(x.length / ratio));
  const half = 16;
  const fc = 0.45 / ratio;
  for (let i = 0; i < out.length; i++) {
    const c = i * ratio;
    const c0 = Math.floor(c);
    let s = 0;
    for (let k = c0 - half; k <= c0 + half; k++) {
      if (k < 0 || k >= x.length) continue;
      const t = k - c;
      const sinc = t === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * t) / (Math.PI * t);
      const w = 0.5 + 0.5 * Math.cos((Math.PI * t) / (half + 1));
      s += x[k] * sinc * w;
    }
    out[i] = s;
  }
  return out;
}

/** Run one 2 s window; returns note posteriors [frames][88] */
function run(buf: Float32Array): number[][] {
  return tf.tidy(() => {
    const input = tf.tensor(buf, [1, N, 1]);
    const out = model.execute(input, 'Identity_1') as tf.Tensor;
    return tf.squeeze(out, [0]).arraySync() as number[][];
  });
}

// ---- speed ----
const zeros = new Float32Array(N);
for (let i = 0; i < 2; i++) run(zeros);
const times: number[] = [];
for (let i = 0; i < 8; i++) {
  const t = performance.now();
  run(zeros);
  times.push(performance.now() - t);
}
times.sort((a, b) => a - b);
const msPerWindow = times[times.length >> 1];
console.log(`basic-pitch, tfjs ${tf.getBackend()} backend in Node: ${msPerWindow.toFixed(0)} ms per 2 s window (median of 8)`);

// ---- accuracy: strum placed at the right edge of the window, as it would be when streaming ----
const res: Record<string, unknown> = { backend: tf.getBackend(), msPerWindow, renders: RENDERS };
for (const inst of [GUITAR, UKULELE] as Instrument[]) {
  const ver = makeVerifier(inst, inst === GUITAR ? GUITAR_ALT_VOICINGS : [], DEFAULT_CONFIG);
  const lo = ver.dict.lo;
  const rng = mulberry32(5000 + (inst === GUITAR ? 0 : 1));
  const pos: number[] = [];
  const neg: number[] = [];
  const pairPos: Record<string, number[]> = {};
  const pairNeg: Record<string, number[]> = {};
  const names = [...new Set(inst.voicings.map((v) => v.name))];
  for (let r = 0; r < RENDERS; r++)
    for (const v of inst.voicings) {
      const c = renderClip(inst, { frets: v.frets }, CONDITIONS.realistic, rng, inst.voicings);
      const x = resample(c.x);
      const buf = new Float32Array(N);
      // keep 300 ms after the onset, then the window ends (latency 300 ms)
      const onset = Math.round((c.truth.first / FS) * SR);
      const end = onset + Math.round(0.3 * SR);
      const start = end - N;
      for (let i = 0; i < N; i++) buf[i] = start + i >= 0 && start + i < x.length ? x[start + i] : 0;
      const post = run(buf);
      const f0 = Math.floor(((onset - start) / SR) * FPS);
      const notes = new Float64Array(ver.dict.nNotes);
      for (let f = f0; f < post.length; f++) for (let j = 0; j < notes.length; j++) notes[j] = Math.max(notes[j], post[f][lo + j - 21] ?? 0);
      const sims = new Map<string, number>();
      for (const { name, t } of ver.voicingT) {
        let ab = 0, aa = 0, bb = 0;
        for (let j = 0; j < t.length; j++) { ab += notes[j] * t[j]; aa += notes[j] ** 2; bb += t[j] ** 2; }
        sims.set(name, Math.max(sims.get(name) ?? -1, aa && bb ? ab / Math.sqrt(aa * bb) : 0));
      }
      for (const e of names) {
        let best = -Infinity;
        for (const [k, val] of sims) if (k !== e && val > best) best = val;
        const m = sims.get(e)! - best;
        (e === v.name ? pos : neg).push(m);
        (pairPos[e] ??= []);
        (pairNeg[e] ??= []);
        if (e === v.name) pairPos[e].push(m);
        else pairNeg[`${e}|${v.name}`] = [...(pairNeg[`${e}|${v.name}`] ?? []), m];
      }
    }
  const pairsOf = inst === GUITAR ? [['C', 'Am'], ['G', 'Em'], ['F', 'Dm'], ['E', 'E7'], ['G', 'G7']] : [['C', 'Am'], ['Am', 'F'], ['F', 'Dm'], ['G', 'Em']];
  const pairAuc = Object.fromEntries(pairsOf.flatMap(([a, b]) => [[`${a} vs ${b}`, auc({ pos: pairPos[a], neg: pairNeg[`${a}|${b}`] })], [`${b} vs ${a}`, auc({ pos: pairPos[b], neg: pairNeg[`${b}|${a}`] })]]));
  res[inst.id] = { auc: auc({ pos, neg }), pairAuc, clips: pos.length };
  console.log(inst.id, 'AUC', auc({ pos, neg }).toFixed(3), JSON.stringify(pairAuc));
}
mkdirSync(join(HERE, '..', 'results'), { recursive: true });
writeFileSync(join(HERE, '..', 'results', `basic-pitch-${tf.getBackend()}.json`), JSON.stringify(res, null, 2));
