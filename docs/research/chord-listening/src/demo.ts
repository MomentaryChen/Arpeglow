/**
 * Smoke test: strum each guitar and ukulele chord once (realistic condition) and print the
 * top-3 candidates of every method 300 ms after the strum. Optional: write WAV files to listen to.
 *   node --experimental-strip-types src/demo.ts [--wav outDir]
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { GUITAR, UKULELE } from './instruments.ts';
import { FS, mulberry32 } from './synth.ts';
import { CONDITIONS, PRE_SEC, renderClip } from './render.ts';
import { frameAnalyser } from './dsp.ts';
import { METHODS, makeVerifier, margin, similarities, windowFeatures } from './chords.ts';

const wavIdx = process.argv.indexOf('--wav');
const wavDir = wavIdx > 0 ? process.argv[wavIdx + 1] : null;
if (wavDir) mkdirSync(wavDir, { recursive: true });

function wav(x: Float32Array): Buffer {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(FS, 24);
  b.writeUInt32LE(FS * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  let peak = 1e-9;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round((x[i] / peak) * 0.9 * 32767), 44 + i * 2);
  return b;
}

const an = frameAnalyser(4096, 1024);
for (const inst of [GUITAR, UKULELE]) {
  const ver = makeVerifier(inst);
  const rng = mulberry32(7);
  for (const v of inst.voicings) {
    const clip = renderClip(inst, { frets: v.frets }, CONDITIONS.realistic, rng, inst.voicings);
    if (wavDir) writeFileSync(join(wavDir, `${inst.id}-${v.name}.wav`), wav(clip.x));
    const on = clip.truth.first;
    const frames = [];
    for (let end = on + an.fftSize / 2; end <= on + 0.3 * FS; end += an.hop) frames.push(an.peaks(clip.x, end - an.fftSize));
    const f = windowFeatures(ver, frames, null);
    const line = METHODS.map((m) => {
      const s = similarities(ver, f, m);
      const top = [...s].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, val]) => `${k}:${val.toFixed(2)}`).join(' ');
      const exp = m === 'notes-nnls' ? v.name : v.name;
      return `${m} m=${margin(s, exp).toFixed(2)} [${top}]`;
    });
    console.log(`${inst.id} ${v.name.padEnd(5)} tune=${(f.tuning * 100).toFixed(0)}c  ${line.join(' | ')}`);
  }
}
void PRE_SEC;
