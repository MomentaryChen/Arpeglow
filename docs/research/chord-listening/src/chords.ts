/**
 * Expected-chord verification. Three feature/template pairs:
 *  - chroma-peaks: spectral peaks folded to 12 pitch classes, binary chord templates (84-chord vocabulary)
 *  - chroma-nnls:  NNLS note activations (harmonics removed) folded to pitch classes, same vocabulary
 *  - notes-nnls:   NNLS note activations compared with the exact voicings of the instrument's chord library
 * Each returns a similarity per candidate; the verifier score is
 *   margin = sim(expected) - max sim(any other candidate).
 */
import {
  type Instrument,
  type Voicing,
  chordPcs,
  chromaVocabulary,
  voicingNotes,
} from './instruments.ts';
import {
  type NoteDictionary,
  type Peak,
  N_SEMI,
  SEMI_LO,
  estimateTuning,
  foldChroma,
  nnls,
  noteDictionary,
  semitoneSpectrum,
} from './dsp.ts';

export type Method = 'chroma-peaks' | 'chroma-nnls' | 'notes-nnls';
export const METHODS: Method[] = ['chroma-peaks', 'chroma-nnls', 'notes-nnls'];

const cosine = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) {
    ab += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return aa === 0 || bb === 0 ? 0 : ab / Math.sqrt(aa * bb);
};

const VOCAB = chromaVocabulary();
const VOCAB_T = VOCAB.map((s) => {
  const t = new Float64Array(12);
  for (const pc of chordPcs(s)) t[pc] = 1;
  return t;
});

export interface AnalysisConfig {
  fftSize: number;
  hop: number;
  /** Highest frequency analysed (Hz). Dense high partials are off the equal-tempered grid. */
  fMax: number;
  /** Peak magnitudes are raised to this power before building the semitone spectrum */
  peakPow: number;
  dictHarmonics: number;
  dictDecay: number;
}

export const DEFAULT_CONFIG: AnalysisConfig = { fftSize: 4096, hop: 1024, fMax: 5000, peakPow: 1, dictHarmonics: 12, dictDecay: 0.7 };

export interface Verifier {
  cfg: AnalysisConfig;
  inst: Instrument;
  dict: NoteDictionary;
  /** voicing templates grouped by chord name (a chord may have several accepted voicings) */
  voicingT: { name: string; t: Float64Array }[];
}

export function makeVerifier(inst: Instrument, extraVoicings: Voicing[] = [], cfg: AnalysisConfig = DEFAULT_CONFIG): Verifier {
  const all = [...inst.voicings, ...extraVoicings].map((v) => ({ v, notes: voicingNotes(inst, v.frets) }));
  let lo = Infinity, hi = -Infinity;
  for (const { notes } of all) for (const n of notes) if (n !== null) { lo = Math.min(lo, n); hi = Math.max(hi, n); }
  lo -= 2;
  hi += 3;
  const dict = noteDictionary(lo, hi, cfg.dictHarmonics, cfg.dictDecay, cfg.fMax);
  const voicingT = all.map(({ v, notes }) => {
    const t = new Float64Array(hi - lo + 1);
    for (const n of notes) if (n !== null) t[n - lo] = 1;
    return { name: v.name, t };
  });
  return { cfg, inst, dict, voicingT };
}

export interface WindowFeatures {
  chromaPeaks: Float64Array;
  chromaNnls: Float64Array;
  notes: Float64Array;
  tuning: number;
}

/**
 * Features of an analysis window.
 * @param post peaks of frames after the onset
 * @param pre  optional peaks of the frame just before the onset; subtracted (x preWeight) to keep only new energy
 * @param tuning optional known tuning (semitones); estimated from the window when omitted
 */
export function windowFeatures(
  ver: Verifier,
  post: Peak[][],
  pre: Peak[][] | null,
  preWeight = 0.8,
  tuning?: number,
): WindowFeatures {
  const pw = ver.cfg.peakPow;
  if (pw !== 1) {
    const tf = (fr: Peak[]) => fr.map(({ p, w }) => ({ p, w: Math.pow(w, pw) }));
    post = post.map(tf);
    if (pre) pre = pre.map(tf);
  }
  const flat = post.flat();
  const tun = tuning ?? estimateTuning(flat);
  const spec = new Float64Array(N_SEMI);
  for (const f of post) semitoneSpectrum(f, tun, spec);
  for (let i = 0; i < N_SEMI; i++) spec[i] /= Math.max(1, post.length);
  if (pre && pre.length) {
    const p = new Float64Array(N_SEMI);
    for (const f of pre) semitoneSpectrum(f, tun, p);
    for (let i = 0; i < N_SEMI; i++) spec[i] = Math.max(0, spec[i] - (preWeight * p[i]) / pre.length);
  }
  // chroma from peaks: only up to C7 so the top of the spectrum does not dominate
  const cp = foldChroma(spec.subarray(0, 96 - SEMI_LO + 1), SEMI_LO).map(Math.sqrt);
  const act = nnls(ver.dict, spec);
  const notes = act.map(Math.sqrt);
  const cn = foldChroma(act, ver.dict.lo).map(Math.sqrt);
  return { chromaPeaks: cp, chromaNnls: cn, notes, tuning: tun };
}

/** Similarity of the window to every candidate name. For chroma methods candidates are the 84-chord vocabulary. */
export function similarities(ver: Verifier, f: WindowFeatures, m: Method): Map<string, number> {
  const out = new Map<string, number>();
  if (m === 'notes-nnls') {
    for (const { name, t } of ver.voicingT) out.set(name, Math.max(out.get(name) ?? -1, cosine(f.notes, t)));
  } else {
    const c = m === 'chroma-peaks' ? f.chromaPeaks : f.chromaNnls;
    VOCAB.forEach((s, i) => out.set(s, cosine(c, VOCAB_T[i])));
  }
  return out;
}

/** Verifier score of `expected`: its similarity minus the best other candidate's. */
export function margin(sims: Map<string, number>, expected: string): number {
  const e = sims.get(expected);
  if (e === undefined) throw new Error(`no template for ${expected}`);
  let best = -Infinity;
  for (const [k, v] of sims) if (k !== expected && v > best) best = v;
  return e - best;
}
