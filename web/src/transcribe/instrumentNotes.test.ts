import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transposeNotes } from '@arpeglow/midi-core/playback';
import type { Note } from './engine';
import type { InstrumentId, PracticeMethod } from '@arpeglow/midi-core/instrument';
import type { ListenHand } from './transportPrefs';
import { fingerNotes, nextPitches, soundingGroupPitches, soundingNotesFor, stageNotesFor } from './instrumentNotes';
import { pitchAt, placeOnFretboard } from '@arpeglow/midi-core/instrument';

function instrumentNotes(heard: Note[], instrument: InstrumentId, method: PracticeMethod, listenHand: ListenHand) {
  const stage = stageNotesFor(heard, instrument, method);
  return { stage, sounding: soundingNotesFor(stage, instrument, listenHand) };
}

const n = (pitch: number, start: number, duration = 0.5): Note => ({ pitch, start, duration, velocity: 0.8 });

// C 大三和弦（低音 C3 + 右手 C4 E4 G4），再一個 D5
const song = [n(48, 0), n(60, 0), n(64, 0), n(67, 0), n(74, 1)];

test('piano keeps the transposed notes and lets preview mute one hand', () => {
  const both = instrumentNotes(song, 'piano', 'both', 'both');
  assert.equal(both.stage, song);
  assert.equal(both.sounding, song);
  const right = instrumentNotes(song, 'piano', 'right', 'right');
  assert.equal(right.stage, song);
  assert.ok(right.sounding.every((x) => x.pitch >= 60));
});

test('guitar melody is shown and heard even before play-along, ignoring the listen hand', () => {
  const g = instrumentNotes(song, 'guitar', 'melody', 'left');
  assert.equal(g.stage, g.sounding);
  assert.deepEqual(
    g.stage.map((x) => [x.pitch, x.start]),
    [
      [67, 0],
      [74, 1],
    ],
  );
});

test('ukulele chords stay inside the ukulele range', () => {
  const u = instrumentNotes(song, 'ukulele', 'chords', 'both');
  assert.ok(u.stage.length >= 2);
  for (const x of u.stage) assert.ok(x.pitch >= 60 && x.pitch <= 81, `pitch ${x.pitch}`);
});

test('transpose is applied before the notes are arranged', () => {
  const up = instrumentNotes(transposeNotes(song, 2), 'guitar', 'melody', 'both');
  assert.deepEqual(
    up.stage.map((x) => x.pitch),
    [69, 76],
  );
});

test('nextPitches returns the next group after the position', () => {
  assert.deepEqual(nextPitches(song, -1), [48, 60, 64, 67]);
  assert.deepEqual(nextPitches(song, 0), [74]);
  assert.deepEqual(nextPitches(song, 1), []);
});

test('fingerNotes puts every playable note on a string and fret that sounds its pitch', () => {
  const chord = [n(48, 0), n(52, 0.01), n(55, 0.02), n(60, 1)];
  const spots = fingerNotes(chord, 'guitar');
  assert.equal(spots.size, 4);
  for (const note of chord) {
    const s = spots.get(note)!;
    assert.equal(pitchAt('guitar', s.string, s.fret), note.pitch);
  }
  // 同一組跟指板一樣：一起找指法
  const together = placeOnFretboard([48, 52, 55], 'guitar');
  for (const note of chord.slice(0, 3)) {
    assert.deepEqual(spots.get(note), together.find((t) => t.pitch === note.pitch));
  }
});

test('fingerNotes leaves out notes the instrument cannot reach', () => {
  const spots = fingerNotes([n(30, 0), n(64, 1)], 'guitar');
  assert.equal(spots.size, 1);
});

test('soundingGroupPitches keeps only the newest group that is still sounding', () => {
  const notes = [n(48, 0, 3), n(60, 1, 0.5), n(64, 1.02, 0.5)];
  assert.deepEqual(soundingGroupPitches(notes, 0.5), [48]);
  assert.deepEqual(soundingGroupPitches(notes, 1.2), [60, 64]); // 48 還在響，但不是最新的一組
  assert.deepEqual(soundingGroupPitches(notes, 2), []); // 最新那組已經放開
  assert.deepEqual(soundingGroupPitches(notes, -1), []);
});
