import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gridTiming, secToBeat } from '@arpeglow/midi-core/timing';
import { planMidi } from '@arpeglow/midi-core/midiExport';
import type { Note } from './engine';
import { playedNotes } from './playedNotes';

const note = (start: number, duration: number, pitch: number): Note => ({ start, duration, pitch, velocity: 0.7 }) as Note;
const NOTES = [note(0.21, 0.46, 60), note(0.24, 0.2, 64), note(0.73, 0.48, 62), note(1.18, 0.1, 67)];

test('without quantising the player gets the same notes', () => {
  assert.equal(playedNotes(NOTES, { bpm: 120, phase: 0.2, quantize: false }), NOTES);
});

test('quantised notes sound where the exported file puts them', () => {
  const opts = { bpm: 120, phase: 0.2, quantize: true };
  const played = playedNotes(NOTES, opts);
  const grid = gridTiming(opts.bpm, opts.phase);
  const ticks = (sec: number) => Math.round(secToBeat(grid, sec) * 480);
  const file = planMidi(NOTES, opts).tracks.flatMap((t) => t.notes);
  assert.deepEqual(
    played.map((n) => [n.pitch, ticks(n.start), ticks(n.start + n.duration) - ticks(n.start)]).sort(),
    file.map((n) => [n.midi, n.ticks, n.durationTicks]).sort(),
  );
});

test('order and count stay the same, so an index in the roll is still the same note', () => {
  const played = playedNotes(NOTES, { bpm: 97, phase: 0.31, quantize: true });
  assert.deepEqual(played.map((n) => n.pitch), NOTES.map((n) => n.pitch));
  for (let i = 1; i < played.length; i++) assert.ok(played[i].start >= played[i - 1].start);
});
