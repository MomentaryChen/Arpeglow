/**
 * Analysis: FFT, spectral peaks -> semitone spectrum, tuning estimate,
 * NNLS note activations (harmonic dictionary), chroma, and a causal spectral-flux onset detector.
 * Plain TypeScript, no dependencies: this is the code that would run in an AudioWorklet or a rAF loop.
 */
import { FS } from './synth.ts';

// ---------- FFT ----------
export class FFT {
  readonly n: number;
  private rev: Uint32Array;
  private cos: Float64Array;
  private sin: Float64Array;
  readonly window: Float64Array;
  private re: Float64Array;
  private im: Float64Array;
  constructor(n: number) {
    this.n = n;
    const bits = Math.log2(n);
    this.rev = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.rev[i] = r;
    }
    this.cos = new Float64Array(n / 2);
    this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / n);
      this.sin[i] = -Math.sin((2 * Math.PI * i) / n);
    }
    this.window = new Float64Array(n);
    for (let i = 0; i < n; i++) this.window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
    this.re = new Float64Array(n);
    this.im = new Float64Array(n);
  }
  /** Magnitude spectrum (bins 0..n/2) of a Hann-windowed frame x[off .. off+n) */
  magnitude(x: Float32Array, off: number, out: Float64Array) {
    const { n, re, im, rev, window } = this;
    for (let i = 0; i < n; i++) {
      const j = off + i;
      re[rev[i]] = j >= 0 && j < x.length ? x[j] * window[i] : 0;
      im[rev[i]] = 0;
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1;
      const step = n / size;
      for (let s = 0; s < n; s += size) {
        for (let k = 0; k < half; k++) {
          const wr = this.cos[k * step];
          const wi = this.sin[k * step];
          const a = s + k;
          const b = a + half;
          const tr = re[b] * wr - im[b] * wi;
          const ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
    for (let k = 0; k <= n / 2; k++) out[k] = Math.hypot(re[k], im[k]);
  }
}

// ---------- spectral peaks ----------
export interface Peak {
  /** Fractional MIDI pitch */
  p: number;
  /** Linear magnitude */
  w: number;
}

export const SEMI_LO = 28; // E1, below the lowest guitar string so harmonics have room
export const SEMI_HI = 120;
export const N_SEMI = SEMI_HI - SEMI_LO + 1;

export interface FrameAnalyser {
  fftSize: number;
  hop: number;
  /** Returns peaks of the frame x[off .. off+fftSize) */
  peaks(x: Float32Array, off: number): Peak[];
}

export function frameAnalyser(fftSize: number, hop: number, fMin = 60, fMax = 5000): FrameAnalyser {
  const fft = new FFT(fftSize);
  const mag = new Float64Array(fftSize / 2 + 1);
  const binHz = FS / fftSize;
  const k0 = Math.max(2, Math.floor(fMin / binHz));
  const k1 = Math.min(fftSize / 2 - 2, Math.ceil(fMax / binHz));
  const scratch = new Float64Array(k1 - k0 + 1);
  return {
    fftSize,
    hop,
    peaks(x, off) {
      fft.magnitude(x, off, mag);
      let max = 0;
      for (let k = k0; k <= k1; k++) {
        scratch[k - k0] = mag[k];
        if (mag[k] > max) max = mag[k];
      }
      // noise floor: median magnitude of the band
      const sorted = Array.from(scratch).sort((a, b) => a - b);
      const floor = sorted[sorted.length >> 1];
      const thr = Math.max(floor * 6, max * 0.003);
      const out: Peak[] = [];
      for (let k = k0; k <= k1; k++) {
        const m = mag[k];
        if (m < thr || m < mag[k - 1] || m < mag[k + 1] || m < mag[k - 2] || m < mag[k + 2]) continue;
        const a = Math.log(mag[k - 1] + 1e-12);
        const b = Math.log(m + 1e-12);
        const c = Math.log(mag[k + 1] + 1e-12);
        const den = a - 2 * b + c;
        const d = den < 0 ? (0.5 * (a - c)) / den : 0;
        const f = (k + d) * binHz;
        out.push({ p: 69 + 12 * Math.log2(f / 440), w: m });
      }
      return out;
    },
  };
}

/** Weighted circular mean of peak deviations from the equal-tempered grid, in semitones (-0.5..0.5) */
export function estimateTuning(peaks: Peak[]): number {
  let s = 0;
  let c = 0;
  for (const { p, w } of peaks) {
    const a = 2 * Math.PI * (p - Math.round(p));
    s += w * Math.sin(a);
    c += w * Math.cos(a);
  }
  if (s === 0 && c === 0) return 0;
  return Math.atan2(s, c) / (2 * Math.PI);
}

/** Peaks -> semitone spectrum (linear interpolation between neighbouring semitones) */
export function semitoneSpectrum(peaks: Peak[], tuning: number, out = new Float64Array(N_SEMI)): Float64Array {
  for (const { p, w } of peaks) {
    const q = p - tuning - SEMI_LO;
    const i = Math.floor(q);
    const fr = q - i;
    if (i >= 0 && i < N_SEMI) out[i] += w * (1 - fr);
    if (i + 1 >= 0 && i + 1 < N_SEMI) out[i + 1] += w * fr;
  }
  return out;
}

// ---------- NNLS note transcription ----------
export interface NoteDictionary {
  lo: number;
  hi: number;
  /** W[bin * nNotes + note] */
  W: Float64Array;
  WtW: Float64Array;
  nNotes: number;
}

export function noteDictionary(lo: number, hi: number, harmonics = 12, decay = 0.7, fMax = Infinity): NoteDictionary {
  const nNotes = hi - lo + 1;
  const W = new Float64Array(N_SEMI * nNotes);
  for (let j = 0; j < nNotes; j++) {
    const col = new Float64Array(N_SEMI);
    const f0 = 440 * Math.pow(2, (lo + j - 69) / 12);
    for (let h = 1; h <= harmonics && h * f0 <= fMax; h++) {
      const q = lo + j + 12 * Math.log2(h) - SEMI_LO;
      const i = Math.floor(q);
      const fr = q - i;
      const a = Math.pow(decay, h - 1);
      if (i >= 0 && i < N_SEMI) col[i] += a * (1 - fr);
      if (i + 1 < N_SEMI) col[i + 1] += a * fr;
    }
    let norm = 0;
    for (const v of col) norm += v * v;
    norm = Math.sqrt(norm);
    for (let i = 0; i < N_SEMI; i++) W[i * nNotes + j] = col[i] / norm;
  }
  const WtW = new Float64Array(nNotes * nNotes);
  for (let a = 0; a < nNotes; a++)
    for (let b = 0; b < nNotes; b++) {
      let s = 0;
      for (let i = 0; i < N_SEMI; i++) s += W[i * nNotes + a] * W[i * nNotes + b];
      WtW[a * nNotes + b] = s;
    }
  return { lo, hi, W, WtW, nNotes };
}

/** Non-negative least squares by multiplicative updates. Returns note activations (lo..hi). */
export function nnls(dict: NoteDictionary, y: Float64Array, iters = 80): Float64Array {
  const { W, WtW, nNotes } = dict;
  const Wty = new Float64Array(nNotes);
  for (let i = 0; i < N_SEMI; i++) {
    const v = y[i];
    if (v === 0) continue;
    for (let j = 0; j < nNotes; j++) Wty[j] += W[i * nNotes + j] * v;
  }
  const x = Float64Array.from(Wty, (v) => Math.max(v, 1e-9));
  const den = new Float64Array(nNotes);
  for (let it = 0; it < iters; it++) {
    for (let a = 0; a < nNotes; a++) {
      let s = 0;
      for (let b = 0; b < nNotes; b++) s += WtW[a * nNotes + b] * x[b];
      den[a] = s;
    }
    for (let a = 0; a < nNotes; a++) x[a] *= Wty[a] / (den[a] + 1e-12);
  }
  return x;
}

export function foldChroma(values: ArrayLike<number>, firstMidi: number): Float64Array {
  const c = new Float64Array(12);
  for (let i = 0; i < values.length; i++) c[(firstMidi + i) % 12] += values[i];
  return c;
}

// ---------- onsets ----------
export interface OnsetOptions {
  fftSize: number;
  hop: number;
  /** Minimum gap between two reported onsets (ms); strings inside one strum are merged */
  refractoryMs: number;
  /** Threshold = delta + lambda * median of the last `medianFrames` flux values */
  delta: number;
  lambda: number;
  medianFrames: number;
}

export const DEFAULT_ONSET: OnsetOptions = { fftSize: 1024, hop: 256, refractoryMs: 130, delta: 10, lambda: 1.6, medianFrames: 24 };

/**
 * Causal log spectral-flux onset detector (one frame of look-ahead to confirm a peak).
 * Returns onset times in samples (estimated as the centre of the peak frame) and the decision time.
 */
export function detectOnsets(x: Float32Array, o: OnsetOptions = DEFAULT_ONSET): { at: number; decidedAt: number }[] {
  const fft = new FFT(o.fftSize);
  const mag = new Float64Array(o.fftSize / 2 + 1);
  const kMax = Math.floor((6000 / FS) * o.fftSize);
  let prev = new Float64Array(kMax + 1);
  let cur = new Float64Array(kMax + 1);
  const flux: number[] = [];
  const res: { at: number; decidedAt: number }[] = [];
  let last = -Infinity;
  const refractory = (o.refractoryMs / 1000) * FS;
  const gamma = 1000;
  for (let t = 0, off = 0; off + o.fftSize <= x.length; t++, off += o.hop) {
    fft.magnitude(x, off, mag);
    let sf = 0;
    for (let k = 1; k <= kMax; k++) {
      cur[k] = Math.log1p(gamma * mag[k]);
      // compare against the max of the neighbouring bins in the previous frame (SuperFlux-style)
      const ref = Math.max(prev[k - 1] ?? 0, prev[k], prev[k + 1] ?? 0);
      const d = cur[k] - ref;
      if (d > 0) sf += d;
    }
    [prev, cur] = [cur, prev];
    flux.push(t === 0 ? 0 : sf);
    // confirm a peak at t-1 now that frame t is in
    // warm-up: the first frames have no history for the adaptive threshold
    if (t >= 8) {
      const p = flux[t - 1];
      const hist = flux.slice(Math.max(0, t - 1 - o.medianFrames), t - 1).sort((a, b) => a - b);
      const med = hist.length ? hist[hist.length >> 1] : 0;
      const thr = o.delta + o.lambda * med;
      const at = (t - 1) * o.hop + o.fftSize / 2;
      if (p > thr && p >= flux[t - 2] && p > flux[t] && at - last > refractory) {
        res.push({ at, decidedAt: off + o.fftSize });
        last = at;
      }
    }
  }
  return res;
}
