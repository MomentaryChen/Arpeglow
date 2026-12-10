/**
 * Synthetic strummed chords: two plucked-string engines, body resonances, room noise,
 * a light reverb and a microphone high-pass. Everything is seeded so results reproduce.
 */
import { type Instrument, voicingNotes } from './instruments.ts';

export const FS = 48000;

// ---------- seeded random ----------
export type Rng = () => number;
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const uniform = (rng: Rng, lo: number, hi: number) => lo + (hi - lo) * rng();
export function gauss(rng: Rng): number {
  const u = Math.max(1e-12, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

const midiHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// ---------- string engines ----------
export interface PluckParams {
  hz: number;
  /** Seconds to decay by 60 dB at the fundamental */
  t60: number;
  /** 0 (dark, soft finger) .. 1 (bright pick) */
  brightness: number;
  /** Pluck position as a fraction of string length (0.08..0.3) */
  pickPos: number;
  amp: number;
}

/** Extended Karplus-Strong with an all-pass fractional delay so the pitch is exact. */
export function karplusStrong(p: PluckParams, out: Float32Array, start: number, rng: Rng) {
  const period = FS / p.hz;
  const lpDelay = 0.5;
  const nInt = Math.floor(period - lpDelay - 0.1);
  const frac = period - lpDelay - nInt;
  const c = (1 - frac) / (1 + frac);
  const g = Math.pow(10, -3 / (p.t60 * p.hz));
  const buf = new Float32Array(nInt);
  // excitation: low-passed noise, then a pick-position comb
  const a = 0.95 - 0.9 * p.brightness;
  let lp = 0;
  const raw = new Float32Array(nInt);
  for (let i = 0; i < nInt; i++) {
    lp = a * lp + (1 - a) * (rng() * 2 - 1);
    raw[i] = lp;
  }
  const pd = Math.max(1, Math.round(p.pickPos * nInt));
  let mean = 0;
  for (let i = 0; i < nInt; i++) {
    buf[i] = raw[i] - (i >= pd ? raw[i - pd] : 0);
    mean += buf[i];
  }
  mean /= nInt;
  let peak = 1e-9;
  for (let i = 0; i < nInt; i++) {
    buf[i] -= mean;
    peak = Math.max(peak, Math.abs(buf[i]));
  }
  const scale = p.amp / peak;
  for (let i = 0; i < nInt; i++) buf[i] *= scale;
  let idx = 0;
  let prev = 0;
  let apX = 0;
  let apY = 0;
  const len = out.length;
  const maxN = Math.min(len - start, Math.ceil(p.t60 * 1.2 * FS));
  for (let n = 0; n < maxN; n++) {
    const cur = buf[idx];
    const l = 0.5 * (cur + prev);
    prev = cur;
    const ap = c * l + apX - c * apY;
    apX = l;
    apY = ap;
    buf[idx] = g * ap;
    idx = idx + 1 === nInt ? 0 : idx + 1;
    out[start + n] += cur;
  }
}

/**
 * Additive string with inharmonicity (stiff steel string) and frequency-dependent decay.
 * A structurally different timbre, used only as a held-out test condition.
 */
export function additiveString(p: PluckParams & { inharm: number }, out: Float32Array, start: number, rng: Rng) {
  const maxN = Math.min(out.length - start, Math.ceil(p.t60 * 1.2 * FS));
  const nyq = FS / 2 - 500;
  const parts: { w: number; a: number; d: number; ph: number }[] = [];
  for (let h = 1; h <= 40; h++) {
    const f = h * p.hz * Math.sqrt(1 + p.inharm * h * h);
    if (f > nyq) break;
    const comb = Math.abs(Math.sin(Math.PI * h * p.pickPos));
    const tilt = Math.pow(h, -(1.6 - 0.9 * p.brightness));
    const decay = (6.91 / p.t60) * (1 + 0.04 * h * h * (1.2 - p.brightness));
    parts.push({ w: (2 * Math.PI * f) / FS, a: comb * tilt, d: Math.exp(-decay / FS), ph: rng() * 2 * Math.PI });
  }
  let norm = 0;
  for (const q of parts) norm += q.a;
  const attack = Math.round(0.002 * FS);
  for (const q of parts) {
    const amp = (p.amp * q.a) / norm;
    // recursive oscillator: y[n] = 2cos(w) r y[n-1] - r^2 y[n-2]
    const r = q.d;
    const k = 2 * Math.cos(q.w) * r;
    let y1 = amp * Math.sin(q.ph - q.w) / r;
    let y2 = amp * Math.sin(q.ph - 2 * q.w) / (r * r);
    for (let n = 0; n < maxN; n++) {
      const y = k * y1 - r * r * y2;
      y2 = y1;
      y1 = y;
      out[start + n] += n < attack ? (y * n) / attack : y;
    }
  }
}

// ---------- filters ----------
interface Biquad {
  b0: number; b1: number; b2: number; a1: number; a2: number;
}
function bandpass(f0: number, q: number): Biquad {
  const w = (2 * Math.PI * f0) / FS;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  return { b0: alpha / a0, b1: 0, b2: -alpha / a0, a1: (-2 * Math.cos(w)) / a0, a2: (1 - alpha) / a0 };
}
function highpass(f0: number, q = Math.SQRT1_2): Biquad {
  const w = (2 * Math.PI * f0) / FS;
  const alpha = Math.sin(w) / (2 * q);
  const cw = Math.cos(w);
  const a0 = 1 + alpha;
  return { b0: (1 + cw) / 2 / a0, b1: -(1 + cw) / a0, b2: (1 + cw) / 2 / a0, a1: (-2 * cw) / a0, a2: (1 - alpha) / a0 };
}
function runBiquad(f: Biquad, x: Float32Array): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let n = 0; n < x.length; n++) {
    const v = f.b0 * x[n] + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2;
    x2 = x1; x1 = x[n]; y2 = y1; y1 = v; y[n] = v;
  }
  return y;
}

/** Add body resonances: y = x + sum(gain * bandpass(x)) */
export function body(x: Float32Array, modes: [number, number, number][]): Float32Array {
  const y = Float32Array.from(x);
  for (const [f, q, gain] of modes) {
    const b = runBiquad(bandpass(f, q), x);
    for (let i = 0; i < y.length; i++) y[i] += gain * b[i];
  }
  return y;
}

export function highPass(x: Float32Array, hz: number): Float32Array {
  // 4th order: two cascaded 2nd-order sections (phone mics roll off steeply)
  return runBiquad(highpass(hz), runBiquad(highpass(hz), x));
}

/** Small Schroeder-style room: 4 combs + 2 all-passes, mixed wet. */
export function reverb(x: Float32Array, wet: number): Float32Array {
  if (wet <= 0) return x;
  const combs = [1557, 1617, 1491, 1422].map((d) => Math.round((d * FS) / 44100));
  const acc = new Float32Array(x.length);
  for (const d of combs) {
    const buf = new Float32Array(d);
    let i = 0;
    let lp = 0;
    for (let n = 0; n < x.length; n++) {
      const o = buf[i];
      lp = 0.8 * o + 0.2 * lp;
      buf[i] = x[n] + 0.78 * lp;
      i = (i + 1) % d;
      acc[n] += o * 0.25;
    }
  }
  let y = acc;
  for (const d of [225, 556].map((v) => Math.round((v * FS) / 44100))) {
    const buf = new Float32Array(d);
    const out = new Float32Array(x.length);
    let i = 0;
    for (let n = 0; n < x.length; n++) {
      const b = buf[i];
      const v = y[n] + 0.5 * b;
      out[n] = b - 0.5 * v;
      buf[i] = v;
      i = (i + 1) % d;
    }
    y = out;
  }
  const res = new Float32Array(x.length);
  for (let n = 0; n < x.length; n++) res[n] = x[n] + wet * y[n];
  return res;
}

/** Pink-ish room noise (Paul Kellet's filter) */
export function pinkNoise(n: number, rng: Rng): Float32Array {
  const y = new Float32Array(n);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < n; i++) {
    const w = rng() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    y[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
    b6 = w * 0.115926;
  }
  return y;
}

export const rms = (x: Float32Array, a = 0, b = x.length) => {
  let s = 0;
  for (let i = a; i < b; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, b - a));
};

// ---------- strums ----------
export type Timbre = 'steel' | 'nylon' | 'uke' | 'heldout';

export interface StrumOptions {
  inst: Instrument;
  frets: string;
  /** Sample at which the first string is struck */
  at: number;
  timbre: Timbre;
  /** 'down' = low to high, 'up' = high to low over the top strings */
  direction: 'down' | 'up';
  /** Mean gap between strings in ms */
  gapMs: number;
  /** 0..1 overall loudness */
  velocity: number;
  /** Whole-instrument detune in cents */
  globalCents: number;
  /** Per-string random detune spread (std, cents) */
  stringCents: number;
  /** Indices (chord-chart order) of strings that are touched but muted (dead thud) */
  muted?: number[];
  /** Only strike these strings (e.g. an up-strum hitting the top 4) */
  only?: number[];
}

const TIMBRES: Record<Timbre, { t60: (hz: number) => number; bright: number; pick: [number, number] }> = {
  steel: { t60: (hz) => Math.max(1.6, 7 - hz / 80), bright: 0.75, pick: [0.1, 0.18] },
  nylon: { t60: (hz) => Math.max(1.2, 4.5 - hz / 120), bright: 0.35, pick: [0.15, 0.25] },
  uke: { t60: (hz) => Math.max(0.9, 2.6 - hz / 400), bright: 0.45, pick: [0.15, 0.3] },
  heldout: { t60: (hz) => Math.max(1.4, 5 - hz / 100), bright: 0.6, pick: [0.2, 0.3] },
};

export interface StrumTruth {
  /** Sample each sounding string was struck, chord-chart order (null = not struck) */
  strikes: (number | null)[];
  first: number;
  centre: number;
}

/** Add one strum into out (in place). Returns the ground-truth strike times. */
export function strum(out: Float32Array, o: StrumOptions, rng: Rng): StrumTruth {
  const notes = voicingNotes(o.inst, o.frets);
  const t = TIMBRES[o.timbre];
  let order = notes.map((_, i) => i).filter((i) => notes[i] !== null && (!o.only || o.only.includes(i)));
  if (o.inst.id === 'ukulele') {
    // physical order on a ukulele is the chart order too (G string is nearest the thumb)
  }
  if (o.direction === 'up') order = order.reverse();
  const strikes: (number | null)[] = notes.map(() => null);
  let tPos = o.at;
  for (let k = 0; k < order.length; k++) {
    const i = order[k];
    if (k > 0) tPos += Math.max(0.002, (o.gapMs / 1000) * (0.6 + 0.8 * rng())) * FS;
    const start = Math.round(tPos);
    strikes[i] = start;
    const cents = o.globalCents + o.stringCents * gauss(rng);
    const hz = midiHz(notes[i]!) * Math.pow(2, cents / 1200);
    const muted = o.muted?.includes(i) ?? false;
    // later strings in a strum are a bit softer or louder at random; dynamic range ~ 9 dB
    const amp = 0.25 * o.velocity * (0.7 + 0.6 * rng());
    const pp: PluckParams = {
      hz,
      t60: muted ? 0.04 : t.t60(hz) * (0.8 + 0.4 * rng()),
      brightness: Math.min(1, Math.max(0, t.bright * (0.6 + 0.6 * o.velocity) + 0.1 * gauss(rng))),
      pickPos: uniform(rng, t.pick[0], t.pick[1]),
      amp: muted ? amp * 0.6 : amp,
    };
    if (o.timbre === 'heldout') additiveString({ ...pp, inharm: 1.5e-4 * (110 / hz) }, out, start, rng);
    else karplusStrong(pp, out, start, rng);
  }
  const struck = strikes.filter((s): s is number => s !== null);
  return { strikes, first: Math.min(...struck), centre: struck.reduce((a, b) => a + b, 0) / struck.length };
}

export const BODY: Record<Timbre, [number, number, number][]> = {
  steel: [[98, 8, 0.8], [204, 6, 0.6], [390, 5, 0.3]],
  nylon: [[95, 8, 0.9], [190, 6, 0.6], [420, 5, 0.25]],
  uke: [[240, 6, 0.6], [470, 5, 0.4]],
  heldout: [[120, 4, 1.2], [260, 3, 0.8], [560, 4, 0.4], [1100, 3, 0.3]],
};

export interface ChannelOptions {
  timbre: Timbre;
  reverbWet: number;
  /** Signal-to-noise ratio in dB against the chord's first 500 ms; Infinity = no noise */
  snrDb: number;
  /** Microphone high-pass corner in Hz */
  hpHz: number;
  /** Seconds the noise reference window covers from refStart */
  refStart: number;
}

/** Body, room, noise and microphone. */
export function channel(dry: Float32Array, c: ChannelOptions, rng: Rng): Float32Array {
  let y = body(dry, BODY[c.timbre]);
  y = reverb(y, c.reverbWet);
  if (Number.isFinite(c.snrDb)) {
    const sig = rms(y, c.refStart, Math.min(y.length, c.refStart + Math.round(0.5 * FS)));
    const noise = pinkNoise(y.length, rng);
    const k = sig / Math.max(1e-12, rms(noise)) / Math.pow(10, c.snrDb / 20);
    for (let i = 0; i < y.length; i++) y[i] += k * noise[i];
  }
  return highPass(y, c.hpHz);
}

/** A crude piano-like tone stack used as interfering background music */
export function backgroundChord(out: Float32Array, midis: number[], start: number, amp: number, rng: Rng) {
  for (const m of midis) {
    additiveString(
      { hz: midiHz(m), t60: 2.5, brightness: 0.5, pickPos: 0.12, amp: amp * (0.7 + 0.3 * rng()), inharm: 4e-4 },
      out,
      start,
      rng,
    );
  }
}
