/**
 * Piano keyboard geometry for the waterfall and the on-screen keyboard.
 *
 * Same key shapes as web's PianoKeyboard.tsx (`keyRect`): white keys share the width equally,
 * black keys are 60 % of a white key and centred on the boundary to the right of their white key.
 * Unlike the web page (which scrolls a full 88-key keyboard), a phone or tablet shows a *range* of
 * white keys so they stay big enough to touch; the waterfall uses the same range so falling notes
 * line up with the keys.
 */
import type { Note } from '@arpeglow/midi-core/note';

export const LOWEST = 21; // A0
export const HIGHEST = 108; // C8
const BLACK = new Set([1, 3, 6, 8, 10]);

export const isBlack = (pitch: number) => BLACK.has(((pitch % 12) + 12) % 12);

/** Index of a white key counted from A0 (A0 = 0, B0 = 1, C1 = 2, ... C8 = 51). Black keys get the index of the white key to their left. */
export function whiteIndex(pitch: number): number {
  const p = Math.min(Math.max(pitch, LOWEST), HIGHEST);
  let n = -1;
  for (let q = LOWEST; q <= p; q++) if (!isBlack(q)) n++;
  return n;
}

const WHITE_PITCHES: number[] = [];
for (let p = LOWEST; p <= HIGHEST; p++) if (!isBlack(p)) WHITE_PITCHES.push(p);
const WHITE_INDEX = new Map<number, number>();
for (let p = LOWEST; p <= HIGHEST; p++) WHITE_INDEX.set(p, whiteIndex(p));

export const WHITE_KEYS = WHITE_PITCHES.length; // 52

/** A visible slice of the keyboard: white keys from `first` to `last` (white-key indices, inclusive). */
export interface KeyRange {
  first: number;
  last: number;
}

export const FULL_RANGE: KeyRange = { first: 0, last: WHITE_KEYS - 1 };

export const rangeWhiteCount = (r: KeyRange) => r.last - r.first + 1;
export const lowPitch = (r: KeyRange) => WHITE_PITCHES[r.first];
export const highPitch = (r: KeyRange) => WHITE_PITCHES[r.last];

export interface KeyRect {
  x: number;
  w: number;
  black: boolean;
}

/** Horizontal extent of a key in a keyboard `width` px wide showing `range`. Keys outside the range get x outside [0, width). */
export function keyRect(pitch: number, range: KeyRange, width: number): KeyRect {
  const p = Math.min(Math.max(pitch, LOWEST), HIGHEST);
  const w = width / rangeWhiteCount(range);
  const slot = (WHITE_INDEX.get(p) ?? 0) - range.first;
  return isBlack(p) ? { x: (slot + 1) * w - w * 0.3, w: w * 0.6, black: true } : { x: slot * w, w, black: false };
}

/** Is the whole key visible in the range? */
export function inRange(pitch: number, range: KeyRange): boolean {
  if (pitch < LOWEST || pitch > HIGHEST) return false;
  const i = WHITE_INDEX.get(pitch)!;
  // a black key sits between white i and i+1: both must be visible
  return isBlack(pitch) ? i >= range.first && i + 1 <= range.last : i >= range.first && i <= range.last;
}

/** Height of the black keys as a fraction of the keyboard height */
export const BLACK_HEIGHT = 0.62;

/**
 * Which key is under a touch at (x, y) on a keyboard `width` × `height` px. Black keys are on top,
 * so they win in their upper part. Returns null outside the keyboard.
 */
export function pitchAt(x: number, y: number, range: KeyRange, width: number, height: number): number | null {
  if (x < 0 || x >= width || y < 0 || y >= height || width <= 0) return null;
  const w = width / rangeWhiteCount(range);
  const slot = Math.min(rangeWhiteCount(range) - 1, Math.floor(x / w));
  const white = WHITE_PITCHES[range.first + slot];
  if (y < height * BLACK_HEIGHT) {
    // black key to the right of this white key, or to the left of it
    const right = white + 1;
    if (right <= HIGHEST && isBlack(right) && inRange(right, range)) {
      const r = keyRect(right, range, width);
      if (x >= r.x && x < r.x + r.w) return right;
    }
    const left = white - 1;
    if (left >= LOWEST && isBlack(left) && inRange(left, range)) {
      const r = keyRect(left, range, width);
      if (x >= r.x && x < r.x + r.w) return left;
    }
  }
  return white;
}

/** How many white keys fit when each must be at least `minKeyWidth` px (and at most all 52) */
export function maxWhiteKeys(width: number, minKeyWidth: number): number {
  return Math.max(7, Math.min(WHITE_KEYS, Math.floor(width / minKeyWidth)));
}

/**
 * Pick the range to show for a song: centred on the notes the song uses, as wide as the song needs
 * (with a little margin) but no wider than `maxKeys` white keys. When the song is wider than that,
 * the window is centred on the median pitch so most notes are visible; the user can shift it.
 */
export function fitRange(notes: Pick<Note, 'pitch'>[], maxKeys: number): KeyRange {
  const count = Math.max(7, Math.min(WHITE_KEYS, maxKeys));
  if (notes.length === 0) return centredRange(WHITE_INDEX.get(60)!, count);
  let lo = HIGHEST;
  let hi = LOWEST;
  for (const n of notes) {
    lo = Math.min(lo, n.pitch);
    hi = Math.max(hi, n.pitch);
  }
  const a = Math.max(0, WHITE_INDEX.get(Math.max(LOWEST, lo))! - 1);
  const b = Math.min(WHITE_KEYS - 1, WHITE_INDEX.get(Math.min(HIGHEST, hi))! + 2);
  if (b - a + 1 <= count) {
    // the whole song fits: spread the spare keys evenly on both sides
    return clampRange({ first: a - Math.floor((count - (b - a + 1)) / 2) }, count);
  }
  const pitches = notes.map((n) => n.pitch).sort((x, y) => x - y);
  const median = pitches[Math.floor(pitches.length / 2)];
  return centredRange(WHITE_INDEX.get(Math.min(HIGHEST, Math.max(LOWEST, median)))!, count);
}

function centredRange(centre: number, count: number): KeyRange {
  return clampRange({ first: centre - Math.floor(count / 2) }, count);
}

/** A range of `count` white keys starting at r.first, moved back inside the keyboard */
export function clampRange(r: { first: number }, count: number): KeyRange {
  const n = Math.max(1, Math.min(WHITE_KEYS, count));
  const first = Math.max(0, Math.min(WHITE_KEYS - n, r.first));
  return { first, last: first + n - 1 };
}

/** Shift the range by `whiteKeys` (an octave is 7) */
export function shiftRange(r: KeyRange, whiteKeys: number): KeyRange {
  return clampRange({ first: r.first + whiteKeys }, rangeWhiteCount(r));
}

/** Pitches sounding at `position` (notes sorted by start). Same rule as web's activePitches. */
export function activePitches(notes: Note[], position: number, from = 0): Set<number> {
  const out = new Set<number>();
  for (let i = from; i < notes.length; i++) {
    const n = notes[i];
    if (n.start > position) break;
    if (n.start + n.duration > position) out.add(n.pitch);
  }
  return out;
}
