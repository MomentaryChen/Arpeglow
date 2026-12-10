/**
 * Render a set of clips for one condition and score every library chord as the "expected" chord
 * at several decision latencies. Shared by grid.ts (tuning, train seeds) and eval.ts (test seeds).
 */
import { type Instrument, type Voicing, missingFingerVariants, voicingNotes } from './instruments.ts';
import { FS, mulberry32 } from './synth.ts';
import { type Condition, renderClip, PRE_SEC } from './render.ts';
import { type Peak, frameAnalyser } from './dsp.ts';
import { type AnalysisConfig, type Method, METHODS, type Verifier, margin, similarities, windowFeatures } from './chords.ts';

export type Kind = 'chord' | 'missing' | 'muted' | 'noise';

export interface Scored {
  inst: Instrument['id'];
  cond: string;
  /** Name of the chord the player meant (and played, for kind 'chord') */
  played: string;
  frets: string;
  kind: Kind;
  /** scores[method][latencyIndex][expectedName] = margin */
  scores: Record<Method, Record<string, number>[]>;
  /** sims[method][latencyIndex][expectedName] = similarity to the expected chord */
  sims: Record<Method, Record<string, number>[]>;
}

/**
 * Verifier score with an absolute floor: a window that does not resemble the expected chord at all
 * (silence, noise) is rejected even when no other candidate fits better.
 */
export const combined = (marginV: number, sim: number, floor: number) => (sim >= floor ? marginV : marginV - 2);
export const scoreOf = (r: Scored, m: Method, li: number, exp: string, floor: number) => combined(r.scores[m][li][exp], r.sims[m][li][exp], floor);

export interface CollectOptions {
  inst: Instrument;
  library: Voicing[];
  /** voicings that may be played in addition to the library (e.g. small F) */
  alt: Voicing[];
  cond: Condition;
  seed: number;
  renders: number;
  latenciesMs: number[];
  kinds: Kind[];
  ver: Verifier;
  cfg: AnalysisConfig;
  /** subtract the energy that was already there before the onset */
  subtractPre: boolean;
}

/** Peaks of every frame whose end lies in (onset + fft/2, onset + L]; frame ends step by hop. */
export function postFrames(x: Float32Array, onset: number, latencyMs: number, an: ReturnType<typeof frameAnalyser>, cache: Map<number, Peak[]>): Peak[][] {
  const out: Peak[][] = [];
  const lastEnd = onset + Math.round((latencyMs / 1000) * FS);
  // frames end on a fixed grid of hop from the onset; the first one needs at least half a frame of new sound
  for (let end = lastEnd; end > onset + an.fftSize / 2 - 1; end -= an.hop) {
    let p = cache.get(end);
    if (!p) {
      p = an.peaks(x, end - an.fftSize);
      cache.set(end, p);
    }
    out.push(p);
  }
  if (!out.length) {
    // latency shorter than half a frame: use the single most recent frame
    out.push(an.peaks(x, lastEnd - an.fftSize));
  }
  return out;
}

export function collect(o: CollectOptions): Scored[] {
  const rng = mulberry32(o.seed);
  const an = frameAnalyser(o.cfg.fftSize, o.cfg.hop, 60, o.cfg.fMax);
  const names = [...new Set(o.library.map((v) => v.name))];
  const out: Scored[] = [];
  const plays: { name: string; frets: string; kind: Kind; muted?: number[] }[] = [];
  for (let r = 0; r < o.renders; r++) {
    for (const v of [...o.library, ...o.alt]) {
      if (o.kinds.includes('chord')) plays.push({ name: v.name, frets: v.frets, kind: 'chord' });
      if (o.kinds.includes('missing')) {
        const vars = missingFingerVariants(v.frets);
        if (vars.length) plays.push({ name: v.name, frets: vars[r % vars.length], kind: 'missing' });
      }
      if (o.kinds.includes('muted')) {
        const notes = voicingNotes(o.inst, v.frets);
        const sounding = notes.map((n, i) => (n === null ? -1 : i)).filter((i) => i >= 0);
        plays.push({ name: v.name, frets: v.frets, kind: 'muted', muted: [sounding[(r * 7 + 3) % sounding.length]] });
      }
    }
    if (o.kinds.includes('noise')) plays.push({ name: '-', frets: '', kind: 'noise' });
  }
  for (const pl of plays) {
    let x: Float32Array;
    let onset: number;
    if (pl.kind === 'noise') {
      // a quiet strum far below the room noise, i.e. effectively room noise plus a little ringing
      const c = renderClip(o.inst, { frets: o.library[0].frets }, { ...o.cond, snrDb: [-25, -25] }, rng, o.library);
      x = c.x;
      onset = Math.round(PRE_SEC * FS);
    } else {
      const c = renderClip(o.inst, { frets: pl.frets, muted: pl.muted }, o.cond, rng, o.library);
      x = c.x;
      onset = c.truth.first;
    }
    const cache = new Map<number, Peak[]>();
    const pre = o.subtractPre ? [an.peaks(x, onset - an.fftSize)] : null;
    const scores = Object.fromEntries(METHODS.map((m) => [m, [] as Record<string, number>[]])) as Scored['scores'];
    const simsOut = Object.fromEntries(METHODS.map((m) => [m, [] as Record<string, number>[]])) as Scored['sims'];
    for (const L of o.latenciesMs) {
      const f = windowFeatures(o.ver, postFrames(x, onset, L, an, cache), pre);
      for (const m of METHODS) {
        const sims = similarities(o.ver, f, m);
        const row: Record<string, number> = {};
        const srow: Record<string, number> = {};
        for (const n of names) {
          row[n] = margin(sims, n);
          srow[n] = sims.get(n)!;
        }
        scores[m].push(row);
        simsOut[m].push(srow);
      }
    }
    out.push({ inst: o.inst.id, cond: o.cond.name, played: pl.name, frets: pl.frets, kind: pl.kind, scores, sims: simsOut });
  }
  return out;
}

// ---------- metrics ----------
export interface Pairs {
  pos: number[];
  neg: number[];
}

/** Positives: expected chord == played chord. Negatives: every other library chord as expected. */
export function pairs(rows: Scored[], m: Method, li: number, floor: number, filter?: (expected: string, played: string) => boolean): Pairs {
  const pos: number[] = [];
  const neg: number[] = [];
  for (const r of rows) {
    if (r.kind !== 'chord') continue;
    for (const exp of Object.keys(r.scores[m][li])) {
      if (filter && !filter(exp, r.played)) continue;
      (exp === r.played ? pos : neg).push(scoreOf(r, m, li, exp, floor));
    }
  }
  return { pos, neg };
}

export function auc({ pos, neg }: Pairs): number {
  if (!pos.length || !neg.length) return NaN;
  const all = [...pos.map((v) => [v, 1] as const), ...neg.map((v) => [v, 0] as const)].sort((a, b) => a[0] - b[0]);
  let rank = 0;
  let sumPos = 0;
  for (let i = 0; i < all.length; ) {
    let j = i;
    while (j < all.length && all[j][0] === all[i][0]) j++;
    const avg = (i + j + 1) / 2;
    for (let k = i; k < j; k++) if (all[k][1] === 1) sumPos += avg;
    rank = j;
    i = j;
  }
  void rank;
  return (sumPos - (pos.length * (pos.length + 1)) / 2) / (pos.length * neg.length);
}

export const rate = (xs: number[], thr: number) => (xs.length ? xs.filter((v) => v >= thr).length / xs.length : NaN);

/** Similarity floor: the given quantile of the similarity of positives (expected == played) */
export function simFloor(rows: Scored[], m: Method, li: number, q = 0.02): number {
  const v = rows.filter((r) => r.kind === 'chord').map((r) => r.sims[m][li][r.played]).sort((a, b) => a - b);
  return v[Math.floor(q * v.length)] ?? 0;
}

/** Threshold maximising TPR - FPR (Youden's J) */
export function bestThreshold(p: Pairs): { thr: number; j: number } {
  const cands = [...new Set([...p.pos, ...p.neg])].sort((a, b) => a - b);
  let best = { thr: 0, j: -Infinity };
  for (let i = 0; i < cands.length; i += Math.max(1, Math.floor(cands.length / 2000))) {
    const t = cands[i];
    const j = rate(p.pos, t) - rate(p.neg, t);
    if (j > best.j) best = { thr: t, j };
  }
  return best;
}

/** Threshold with the highest TPR subject to FPR <= maxFpr */
export function thresholdAtFpr(p: Pairs, maxFpr: number): number {
  const neg = [...p.neg].sort((a, b) => b - a);
  const k = Math.floor(maxFpr * neg.length);
  return (neg[k] ?? -Infinity) + 1e-9;
}
