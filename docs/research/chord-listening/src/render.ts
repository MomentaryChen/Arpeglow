/**
 * Test conditions and clip rendering shared by the evaluation scripts.
 */
import { type Instrument, type Voicing, voicingNotes } from './instruments.ts';
import {
  FS,
  type Rng,
  type StrumTruth,
  type Timbre,
  backgroundChord,
  channel,
  rms,
  strum,
  uniform,
} from './synth.ts';

export interface Condition {
  name: string;
  timbre: (inst: Instrument) => Timbre;
  gapMs: [number, number];
  velocity: [number, number];
  globalCents: [number, number];
  stringCents: number;
  snrDb: [number, number];
  hpHz: number;
  reverb: [number, number];
  upProb: number;
  /** A different chord strummed 250 ms earlier keeps ringing under the tested strum */
  ringing?: boolean;
  /** Background music: another chord on a piano-like tone, level in dB against the strum */
  backgroundDb?: number;
}

const base = (inst: Instrument): Timbre => (inst.id === 'ukulele' ? 'uke' : 'steel');

export const CONDITIONS: Record<string, Condition> = {
  clean: { name: 'clean', timbre: base, gapMs: [12, 12], velocity: [0.8, 0.8], globalCents: [0, 0], stringCents: 0, snrDb: [Infinity, Infinity], hpHz: 40, reverb: [0, 0], upProb: 0 },
  realistic: { name: 'realistic', timbre: base, gapMs: [5, 30], velocity: [0.4, 1], globalCents: [-20, 20], stringCents: 10, snrDb: [15, 30], hpHz: 120, reverb: [0, 0.3], upProb: 0.25 },
  noisy: { name: 'noisy (SNR 8 dB)', timbre: base, gapMs: [5, 30], velocity: [0.4, 1], globalCents: [-20, 20], stringCents: 10, snrDb: [8, 8], hpHz: 120, reverb: [0, 0.3], upProb: 0.25 },
  phone: { name: 'phone mic (HP 250 Hz, SNR 15)', timbre: base, gapMs: [5, 30], velocity: [0.4, 1], globalCents: [-20, 20], stringCents: 10, snrDb: [15, 15], hpHz: 250, reverb: [0.1, 0.4], upProb: 0.25 },
  detuned: { name: 'detuned strings (20 c std)', timbre: base, gapMs: [5, 30], velocity: [0.4, 1], globalCents: [-30, 30], stringCents: 20, snrDb: [15, 30], hpHz: 120, reverb: [0, 0.3], upProb: 0.25 },
  soft: { name: 'soft strum', timbre: base, gapMs: [10, 35], velocity: [0.15, 0.35], globalCents: [-20, 20], stringCents: 10, snrDb: [15, 30], hpHz: 120, reverb: [0, 0.3], upProb: 0.25 },
  nylon: { name: 'nylon timbre (guitar)', timbre: (i) => (i.id === 'ukulele' ? 'uke' : 'nylon'), gapMs: [5, 30], velocity: [0.4, 1], globalCents: [-20, 20], stringCents: 10, snrDb: [15, 30], hpHz: 120, reverb: [0, 0.3], upProb: 0.25 },
  heldout: { name: 'held-out timbre (additive, inharmonic)', timbre: () => 'heldout', gapMs: [5, 30], velocity: [0.4, 1], globalCents: [-20, 20], stringCents: 10, snrDb: [15, 30], hpHz: 120, reverb: [0, 0.3], upProb: 0.25 },
  ringing: { name: 'previous chord still ringing', timbre: base, gapMs: [5, 30], velocity: [0.4, 1], globalCents: [-20, 20], stringCents: 10, snrDb: [15, 30], hpHz: 120, reverb: [0, 0.3], upProb: 0.25, ringing: true },
  background: { name: 'background music at -6 dB', timbre: base, gapMs: [5, 30], velocity: [0.4, 1], globalCents: [-20, 20], stringCents: 10, snrDb: [15, 30], hpHz: 120, reverb: [0, 0.3], upProb: 0.25, backgroundDb: -6 },
};

export const PRE_SEC = 0.3;
export const POST_SEC = 0.65;

export interface Clip {
  x: Float32Array;
  truth: StrumTruth;
}

export interface PlaySpec {
  frets: string;
  muted?: number[];
}

/** One strum at PRE_SEC into a clip of PRE_SEC + POST_SEC seconds. */
export function renderClip(inst: Instrument, play: PlaySpec, cond: Condition, rng: Rng, library: Voicing[]): Clip {
  const n = Math.round((PRE_SEC + POST_SEC) * FS);
  const dry = new Float32Array(n);
  const timbre = cond.timbre(inst);
  const globalCents = uniform(rng, cond.globalCents[0], cond.globalCents[1]);
  const at = Math.round(PRE_SEC * FS);
  if (cond.ringing) {
    const others = library.filter((v) => v.frets !== play.frets);
    const prev = others[Math.floor(rng() * others.length)];
    strum(dry, { inst, frets: prev.frets, at: at - Math.round(0.25 * FS), timbre, direction: 'down', gapMs: 15, velocity: uniform(rng, 0.5, 1), globalCents, stringCents: cond.stringCents }, rng);
  }
  const up = rng() < cond.upProb;
  const nStr = inst.open.length;
  const only = up ? Array.from({ length: Math.min(4, nStr) }, (_, k) => nStr - 1 - k) : undefined;
  const truth = strum(
    dry,
    {
      inst,
      frets: play.frets,
      at,
      timbre,
      direction: up ? 'up' : 'down',
      gapMs: uniform(rng, cond.gapMs[0], cond.gapMs[1]),
      velocity: uniform(rng, cond.velocity[0], cond.velocity[1]),
      globalCents,
      stringCents: cond.stringCents,
      muted: play.muted,
      only,
    },
    rng,
  );
  if (cond.backgroundDb !== undefined) {
    const bg = new Float32Array(n);
    const v = library[Math.floor(rng() * library.length)];
    const notes = voicingNotes(inst, v.frets).filter((m): m is number => m !== null).map((m) => (m < 52 ? m + 12 : m));
    backgroundChord(bg, notes, Math.round(rng() * 0.2 * FS), 1, rng);
    const k = (rms(dry, at, at + FS / 2) / Math.max(1e-9, rms(bg, at, at + FS / 2))) * Math.pow(10, cond.backgroundDb / 20);
    for (let i = 0; i < n; i++) dry[i] += k * bg[i];
  }
  const x = channel(
    dry,
    { timbre, reverbWet: uniform(rng, cond.reverb[0], cond.reverb[1]), snrDb: uniform(rng, cond.snrDb[0], cond.snrDb[1]), hpHz: cond.hpHz, refStart: at },
    rng,
  );
  return { x, truth };
}
