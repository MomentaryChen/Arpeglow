/**
 * Choose analysis parameters on TRAIN seeds only (realistic condition, 300 ms after the strum).
 * Prints AUC per method for each configuration. eval.ts then uses the chosen configuration on TEST seeds.
 *   node --experimental-strip-types src/grid.ts
 */
import { GUITAR, GUITAR_ALT_VOICINGS, UKULELE } from './instruments.ts';
import { CONDITIONS } from './render.ts';
import { type AnalysisConfig, METHODS, makeVerifier } from './chords.ts';
import { auc, collect, pairs } from './experiment.ts';

export const TRAIN_SEED = 1000;

const grid: AnalysisConfig[] = [];
for (const fftSize of [4096, 8192])
  for (const fMax of [1000, 1600, 2500, 5000])
    for (const peakPow of [0.5, 1])
      for (const dictDecay of [0.6, 0.85]) grid.push({ fftSize, hop: 1024, fMax, peakPow, dictHarmonics: 16, dictDecay });

const res: { cfg: AnalysisConfig; aucs: Record<string, number> }[] = [];
for (const cfg of grid) {
  const aucs: Record<string, number> = {};
  for (const inst of [GUITAR, UKULELE]) {
    const alt = inst === GUITAR ? GUITAR_ALT_VOICINGS : [];
    const ver = makeVerifier(inst, alt, cfg);
    const rows = collect({ inst, library: inst.voicings, alt, cond: CONDITIONS.realistic, seed: TRAIN_SEED + (inst === GUITAR ? 0 : 1), renders: 5, latenciesMs: [300], kinds: ['chord'], ver, cfg, subtractPre: false });
    for (const m of METHODS) aucs[`${inst.id}/${m}`] = auc(pairs(rows, m, 0, -Infinity));
  }
  res.push({ cfg, aucs });
  console.log(JSON.stringify(cfg), Object.entries(aucs).map(([k, v]) => `${k}=${v.toFixed(3)}`).join(' '));
}
for (const m of METHODS) {
  const best = res.map((r) => ({ cfg: r.cfg, s: (r.aucs[`guitar/${m}`] + r.aucs[`ukulele/${m}`]) / 2 })).sort((a, b) => b.s - a.s)[0];
  console.log(`best ${m}: mean AUC ${best.s.toFixed(3)} ${JSON.stringify(best.cfg)}`);
}
