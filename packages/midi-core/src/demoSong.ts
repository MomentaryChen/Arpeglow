/**
 * A built-in demo song (Beethoven's "Ode to Joy", public domain) so the app can be tried without a
 * MIDI file. It is written as notes, encoded to a standard MIDI file with planMidi / encodeMidi,
 * and parsed back with parseMidiBytes — the same path as a file the user opens.
 */
import type { Midi } from '@tonejs/midi';
import { DEMO_BPM, demoNotes } from './demoNotes';
import { encodeMidi, planMidi } from './midiExport';
import { parseMidiBytes, type ParsedMidi } from './midiFile';

export const DEMO_NAME = '歡樂頌 Ode to Joy（示範）';
export { demoNotes };

/**
 * The demo as MIDI file bytes.
 * Do not change these bytes: their hash is the demo's practice key, so a new hash would detach existing practice history.
 */
export function demoMidiBytes(MidiClass: typeof Midi): Uint8Array {
  return encodeMidi(planMidi(demoNotes(), { bpm: DEMO_BPM }), DEMO_NAME, MidiClass);
}

/**
 * The parsed demo, with its key (C major) filled in after parsing. It is not in the bytes because that would change
 * the practice key, and @tonejs/midi writes key signatures that it cannot read back (the key index is off by 7).
 */
export function demoSong(MidiClass: typeof Midi): ParsedMidi {
  const parsed = parseMidiBytes(demoMidiBytes(MidiClass));
  return { ...parsed, timing: { ...parsed.timing, fifths: 0, keyAssumed: false } };
}
