/**
 * The notes of the built-in demo song. Kept apart from demoSong.ts, which needs the MIDI parser (@tonejs/midi):
 * the home pages only draw these notes, so they must not download it.
 */
import type { Note } from './note';

export const DEMO_BPM = 96;

// right hand: [pitch, beats]
const E4 = 64, F4 = 65, G4 = 67, D4 = 62, C4 = 60;
const PHRASE_A: [number, number][] = [
  [E4, 1], [E4, 1], [F4, 1], [G4, 1],
  [G4, 1], [F4, 1], [E4, 1], [D4, 1],
  [C4, 1], [C4, 1], [D4, 1], [E4, 1],
];
const MELODY: [number, number][] = [
  ...PHRASE_A, [E4, 1.5], [D4, 0.5], [D4, 2],
  ...PHRASE_A, [D4, 1.5], [C4, 0.5], [C4, 2],
];
// left hand: one chord per bar (4 beats)
const C_CHORD = [48, 55];
const G_CHORD = [43, 50];
const BARS = [C_CHORD, G_CHORD, C_CHORD, G_CHORD, C_CHORD, G_CHORD, C_CHORD, [43, 50, 48]];

export function demoNotes(): Note[] {
  const beat = 60 / DEMO_BPM;
  const notes: Note[] = [];
  let t = 0;
  for (const [pitch, beats] of MELODY) {
    notes.push({ pitch, start: t * beat, duration: beats * beat * 0.92, velocity: 0.75 });
    t += beats;
  }
  BARS.forEach((chord, bar) => {
    if (chord.length === 3) {
      // last bar: G then C
      notes.push({ pitch: 43, start: bar * 4 * beat, duration: 2 * beat * 0.95, velocity: 0.55 });
      notes.push({ pitch: 50, start: bar * 4 * beat, duration: 2 * beat * 0.95, velocity: 0.55 });
      notes.push({ pitch: 48, start: (bar * 4 + 2) * beat, duration: 2 * beat * 0.95, velocity: 0.55 });
      notes.push({ pitch: 55, start: (bar * 4 + 2) * beat, duration: 2 * beat * 0.95, velocity: 0.55 });
      return;
    }
    for (const pitch of chord) notes.push({ pitch, start: bar * 4 * beat, duration: 4 * beat * 0.95, velocity: 0.55 });
  });
  return notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}
