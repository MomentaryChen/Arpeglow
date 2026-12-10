/**
 * Tunings, chord voicings and chord-symbol parsing for the prototype.
 * Fret strings list strings from the lowest-numbered string in standard chord-chart order:
 * guitar low E -> high E, ukulele G C E A (re-entrant high G).
 */

export type InstrumentId = 'guitar' | 'ukulele';

export interface Instrument {
  id: InstrumentId;
  /** Open-string MIDI notes in chord-chart order */
  open: number[];
  voicings: Voicing[];
}

export interface Voicing {
  name: string;
  frets: string;
}

const GUITAR_OPEN = [40, 45, 50, 55, 59, 64];
const UKULELE_OPEN = [67, 60, 64, 69];

export const GUITAR: Instrument = {
  id: 'guitar',
  open: GUITAR_OPEN,
  voicings: [
    { name: 'C', frets: 'x32010' },
    { name: 'G', frets: '320003' },
    { name: 'Am', frets: 'x02210' },
    { name: 'F', frets: '133211' },
    { name: 'D', frets: 'xx0232' },
    { name: 'Dm', frets: 'xx0231' },
    { name: 'Em', frets: '022000' },
    { name: 'E', frets: '022100' },
    { name: 'A', frets: 'x02220' },
    { name: 'E7', frets: '020100' },
    { name: 'A7', frets: 'x02020' },
    { name: 'D7', frets: 'xx0212' },
    { name: 'G7', frets: '320001' },
    { name: 'C7', frets: 'x32310' },
    { name: 'Bm', frets: 'x24432' },
    { name: 'Fmaj7', frets: 'xx3210' },
  ],
};

/** Voicings that are played as an alternative of a library chord (same name, different shape) */
export const GUITAR_ALT_VOICINGS: Voicing[] = [{ name: 'F', frets: 'xx3211' }];

export const UKULELE: Instrument = {
  id: 'ukulele',
  open: UKULELE_OPEN,
  voicings: [
    { name: 'C', frets: '0003' },
    { name: 'G', frets: '0232' },
    { name: 'Am', frets: '2000' },
    { name: 'F', frets: '2010' },
    { name: 'Dm', frets: '2210' },
    { name: 'Em', frets: '0432' },
    { name: 'D', frets: '2220' },
    { name: 'A', frets: '2100' },
    { name: 'E7', frets: '1202' },
    { name: 'A7', frets: '0100' },
    { name: 'G7', frets: '0212' },
    { name: 'C7', frets: '0001' },
  ],
};

export const INSTRUMENTS: Instrument[] = [GUITAR, UKULELE];

/** Sounding MIDI notes per string; null for a string that is not played */
export function voicingNotes(inst: Instrument, frets: string): (number | null)[] {
  if (frets.length !== inst.open.length) throw new Error(`bad voicing ${frets} for ${inst.id}`);
  return [...frets].map((c, i) => (c === 'x' ? null : inst.open[i] + parseInt(c, 36)));
}

const NOTE_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const QUALITY: Record<string, number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
};
export const QUALITIES = Object.keys(QUALITY);
export const PC_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** Pitch classes of a chord symbol such as "Am", "G7", "F#m7", "Fmaj7" */
export function chordPcs(symbol: string): number[] {
  const m = /^([A-G])([#b]?)(.*)$/.exec(symbol);
  if (!m) throw new Error(`bad chord ${symbol}`);
  let root = NOTE_PC[m[1]];
  if (m[2] === '#') root += 1;
  if (m[2] === 'b') root -= 1;
  const q = QUALITY[m[3]];
  if (!q) throw new Error(`unknown quality in ${symbol}`);
  return q.map((i) => (((root + i) % 12) + 12) % 12);
}

/** Every chord symbol of the chroma vocabulary: 12 roots x 7 qualities */
export function chromaVocabulary(): string[] {
  const out: string[] = [];
  for (const r of PC_NAMES) for (const q of QUALITIES) out.push(r + q);
  return out;
}

/**
 * Near-miss variants of a voicing: one fretted string left open (finger not pressed down).
 * These are mistakes a beginner makes; the pitch-class set often changes by one note only.
 */
export function missingFingerVariants(frets: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < frets.length; i++) {
    if (frets[i] !== 'x' && frets[i] !== '0') out.push(frets.slice(0, i) + '0' + frets.slice(i + 1));
  }
  return out;
}
