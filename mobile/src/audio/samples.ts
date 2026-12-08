/**
 * Piano sample bookkeeping (no native code, unit-tested). Same sample set and rules as web's
 * piano.ts: Salamander Grand Piano (CC BY 3.0), one sample every minor third from A0 to C8; other
 * pitches play the nearest sample faster or slower (at most ±1 semitone).
 */
import type { AudioBufferLike } from './types';

export interface PianoSample {
  pitch: number;
  buffer: AudioBufferLike;
  /** seconds of leading silence to skip so the attack lines up with the note time */
  offset: number;
}

export interface PianoSamples {
  /** sorted by pitch */
  samples: PianoSample[];
}

const NAMES: [string, number][] = [
  ['C', 0],
  ['Ds', 3],
  ['Fs', 6],
  ['A', 9],
];

/** The 30 sample files: pitch and file name (e.g. 60 → "C4.mp3") */
export function sampleList(): { pitch: number; file: string }[] {
  const out: { pitch: number; file: string }[] = [];
  for (let octave = 0; octave <= 8; octave++) {
    for (const [name, semi] of NAMES) {
      const pitch = 12 * (octave + 1) + semi;
      if (pitch >= 21 && pitch <= 108) out.push({ pitch, file: `${name}${octave}.mp3` });
    }
  }
  return out;
}

/** First audible sample (2 % of the peak), minus 2 ms */
export function findOnset(buffer: AudioBufferLike): number {
  const data = buffer.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
  const threshold = peak * 0.02;
  let i = 0;
  while (i < data.length && Math.abs(data[i]) < threshold) i++;
  return Math.max(0, i / buffer.sampleRate - 0.002);
}

export function nearestSample(piano: PianoSamples, pitch: number): PianoSample {
  let best = piano.samples[0];
  for (const s of piano.samples) {
    if (Math.abs(s.pitch - pitch) < Math.abs(best.pitch - pitch)) best = s;
  }
  return best;
}
