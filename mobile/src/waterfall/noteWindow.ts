/**
 * Finding the notes on screen without scanning the whole song every frame.
 *
 * Web's Waterfall walks the notes from the start and skips the finished ones, which is O(song) per
 * frame. On a phone we draw 60 times a second, so: notes are sorted by start, and a note visible at
 * `position` must start after `position - longest note`; binary search for that index.
 */
import type { Note } from '@arpeglow/midi-core/note';
import { leftHandNotes } from '@arpeglow/midi-core/score'; // pragma: allowlist secret

export interface NoteIndex {
  /** sorted by start (as parseMidiBytes returns them) */
  notes: Note[];
  /** duration of the longest note */
  maxDuration: number;
  /** left-hand notes (same objects, same split as the score and practice), for the colours */
  left: ReadonlySet<Note>;
}

export function indexNotes(notes: Note[]): NoteIndex {
  let maxDuration = 0;
  for (const n of notes) maxDuration = Math.max(maxDuration, n.duration);
  return { notes, maxDuration, left: leftHandNotes(notes) };
}

/** First index whose start is >= t */
export function lowerBound(notes: Note[], t: number): number {
  let lo = 0;
  let hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (notes[mid].start < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Index range [from, to) containing every note that overlaps (position, top]: notes still sounding
 * at `position` and notes starting before `top`. Notes in the range may have ended already; callers
 * skip those (cheap, the range is short).
 */
export function visibleRange(idx: NoteIndex, position: number, top: number): { from: number; to: number } {
  const from = lowerBound(idx.notes, position - idx.maxDuration);
  let to = lowerBound(idx.notes, top);
  // include notes starting exactly at `top`
  while (to < idx.notes.length && idx.notes[to].start <= top) to++;
  return { from, to };
}

/** The notes overlapping (position, top] */
export function visibleNotes(idx: NoteIndex, position: number, top: number): Note[] {
  const { from, to } = visibleRange(idx, position, top);
  const out: Note[] = [];
  for (let i = from; i < to; i++) {
    const n = idx.notes[i];
    if (n.start + n.duration > position) out.push(n);
  }
  return out;
}
