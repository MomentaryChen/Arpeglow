import { GUITAR, UKULELE } from './instruments.ts';
import { FS, mulberry32 } from './synth.ts';
import { CONDITIONS, renderClip } from './render.ts';
import { DEFAULT_ONSET, detectOnsets } from './dsp.ts';
const clips: { x: Float32Array; first: number }[] = [];
const noise: Float32Array[] = [];
const rng = mulberry32(31337);
for (const inst of [GUITAR, UKULELE]) for (const key of ['realistic', 'soft', 'noisy', 'ringing'])
  for (const v of inst.voicings) { const c = renderClip(inst, { frets: v.frets }, CONDITIONS[key], rng, inst.voicings); clips.push({ x: c.x, first: c.truth.first }); }
for (let i = 0; i < 20; i++) noise.push(renderClip(GUITAR, { frets: 'x32010' }, { ...CONDITIONS.realistic, snrDb: [-30, -30] }, rng, GUITAR.voicings).x);
for (const lambda of [1.6, 2.5, 4]) for (const delta of [2, 10, 30]) for (const refractoryMs of [90, 130]) {
  const o = { ...DEFAULT_ONSET, lambda, delta, refractoryMs };
  let miss = 0, extra = 0, fo = 0;
  for (const c of clips) { const d = detectOnsets(c.x, o); const ms = (s: number) => (s - c.first) / FS * 1000;
    const hit = d.find((e) => ms(e.at) >= -50 && ms(e.at) <= 150); if (!hit) miss++; extra += d.filter((e) => e !== hit && ms(e.at) > -50 && ms(e.at) <= 250).length; }
  for (const x of noise) fo += detectOnsets(x, o).length;
  console.log(JSON.stringify({ lambda, delta, refractoryMs }), `miss ${miss}/${clips.length} extra ${extra} noiseFO/min ${(fo / (noise.length * noise[0].length / FS) * 60).toFixed(1)}`);
}
