import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transposeNotes } from '@arpeglow/midi-core/playback';
import { stageNotesFor } from '../transcribe/instrumentNotes';
import { classifyTuning, fileFingering, hasFrets, stripFrets, type TabNote, type TabSpot } from './tabFingering';

const t = (pitch: number, start: number, string?: number, fret?: number, finger?: number): TabNote => ({
  pitch,
  start,
  duration: 0.5,
  velocity: 0.8,
  ...(string !== undefined ? { string, fret } : {}),
  ...(finger !== undefined ? { finger } : {}),
});

// C4 寫在 3 弦 5 品（程式自己會找 2 弦 1 品），和弦 C3 + E4
const song = [t(60, 0, 3, 5, 3), t(48, 1, 1, 3, 3), t(64, 1, 5, 0)];

test('file fingering keeps the written string, fret and finger', () => {
  const f = fileFingering(song, 'guitar')!;
  assert.ok(f);
  const spot = f.spots.get(song[0]) as TabSpot;
  assert.deepEqual(spot, { string: 3, fret: 5, pitch: 60, finger: 3 });
  assert.equal(f.unplaced.size, 0);
  assert.deepEqual(
    f.groups.map((g) => [g.start, g.spots.map((s) => `${s.string}:${s.fret}`)]),
    [
      [0, ['3:5']],
      [1, ['1:3', '5:0']],
    ],
  );
});

test('practice arrangement ("original") keeps the fret data on the stage notes', () => {
  const stage = stageNotesFor(song, 'guitar', 'original') as TabNote[];
  const f = fileFingering(stage, 'guitar')!;
  assert.ok(f);
  assert.deepEqual(f.spots.get(stage[0]), { string: 3, fret: 5, pitch: 60, finger: 3 });
});

test('falls back (null) when the frets no longer match the pitches', () => {
  assert.equal(fileFingering(transposeNotes(song, 2) as TabNote[], 'guitar'), null);
  assert.equal(fileFingering(song, 'ukulele'), null);
  assert.equal(fileFingering([t(60, 0)], 'guitar'), null);
  assert.equal(fileFingering([], 'guitar'), null);
});

test('tuning classification', () => {
  assert.deepEqual(classifyTuning([40, 45, 50, 55, 59, 64]), { kind: 'guitar', standard: true, label: 'E2 A2 D3 G3 B3 E4' });
  assert.equal(classifyTuning([38, 45, 50, 55, 59, 64]).standard, false);
  assert.deepEqual(classifyTuning([67, 60, 64, 69]), { kind: 'ukulele', standard: true, label: 'G4 C4 E4 A4' });
  assert.equal(classifyTuning([55, 60, 64, 69]).standard, false);
  assert.equal(classifyTuning([28, 33, 38, 43]).kind, null);
});

test('hasFrets / stripFrets', () => {
  assert.equal(hasFrets(song), true);
  const plain = stripFrets(song);
  assert.equal(hasFrets(plain), false);
  assert.deepEqual(Object.keys(plain[0]).sort(), ['duration', 'pitch', 'start', 'velocity']);
});
