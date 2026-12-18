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
  assert.deepEqual({ ...spot, position: undefined, shiftTo: undefined }, { string: 3, fret: 5, pitch: 60, finger: 3, fromFile: true, position: undefined, shiftTo: undefined });
  assert.equal(f.fileFingers, true);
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
  const spot = f.spots.get(stage[0])!;
  assert.deepEqual([spot.string, spot.fret, spot.pitch, spot.finger, spot.fromFile], [3, 5, 60, 3, true]);
});

test('mixed: file fingers where written, computed ones elsewhere, open strings 0', () => {
  // 有寫手指的、沒寫的、空弦、和弦、拇指混在一起
  const notes = [
    t(60, 0, 3, 5, 3), // 檔案：3（程式在第 5 把位會用 1）
    t(62, 1, 3, 7), // 沒寫：程式推算
    t(55, 2, 3, 0, 2), // 空弦：檔案寫什麼都是 0
    t(48, 3, 1, 3, 2), // 和弦 C3（檔案寫 2）+ E3 沒寫 + 空弦 G3
    t(52, 3, 2, 2),
    t(55, 3, 3, 0),
    t(59, 4, 3, 4, 0), // 拇指（0）：照程式推算
  ];
  const f = fileFingering(notes, 'guitar')!;
  assert.ok(f);
  assert.equal(f.fileFingers, true);
  const at = (i: number) => f.spots.get(notes[i])!;
  assert.equal(at(0).finger, 3);
  assert.equal(at(0).fromFile, true);
  assert.equal(at(1).fromFile, undefined);
  assert.ok(at(1).finger >= 1 && at(1).finger <= 4);
  assert.equal(at(2).finger, 0);
  assert.equal(at(2).fromFile, undefined);
  assert.equal(at(3).finger, 2);
  assert.equal(at(3).fromFile, true);
  assert.ok(at(4).finger >= 1 && at(4).finger <= 4);
  assert.equal(at(5).finger, 0);
  assert.equal(at(6).fromFile, undefined);
  assert.ok(at(6).finger >= 1 && at(6).finger <= 4);
  // 沒寫的手指跟整首都不寫時程式推算的一樣
  const plain = notes.map(({ finger: _f, ...n }) => n);
  const auto = fileFingering(plain, 'guitar')!;
  assert.equal(auto.fileFingers, false);
  for (const i of [1, 4, 6]) assert.equal(at(i).finger, auto.spots.get(plain[i])!.finger);
  // 每個位置都有把位；組裡的位置跟 spots 是同一份
  for (const n of notes) assert.equal(typeof f.spots.get(n)!.position, 'number');
  assert.deepEqual(
    f.groups.map((g) => g.spots.map((s) => s.finger)),
    [[3], [at(1).finger], [0], [2, at(4).finger, 0], [at(6).finger]],
  );
});

test('no finger marks: everything computed, fileFingers false', () => {
  const notes = [t(60, 0, 3, 5), t(62, 1, 3, 7), t(64, 2, 4, 5)];
  const f = fileFingering(notes, 'guitar')!;
  assert.equal(f.fileFingers, false);
  assert.deepEqual(
    notes.map((n) => f.spots.get(n)!.finger),
    [1, 3, 1],
  );
  assert.ok(notes.every((n) => f.spots.get(n)!.position === 5));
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
  assert.deepEqual(classifyTuning([67, 60, 64, 69]), { kind: 'ukulele', standard: true, ukulele: 'high-g', label: 'G4 C4 E4 A4' });
  // 低音 G 也是網站認得的標準定弦（照檔案用低音 G 練）
  assert.deepEqual(classifyTuning([55, 60, 64, 69]), { kind: 'ukulele', standard: true, ukulele: 'low-g', label: 'G3 C4 E4 A4' });
  assert.deepEqual(classifyTuning([67, 60, 64, 71]), { kind: 'ukulele', standard: false, label: 'G4 C4 E4 B4' });
  assert.equal(classifyTuning([28, 33, 38, 43]).kind, null);
});

test('hasFrets / stripFrets', () => {
  assert.equal(hasFrets(song), true);
  const plain = stripFrets(song);
  assert.equal(hasFrets(plain), false);
  assert.deepEqual(Object.keys(plain[0]).sort(), ['duration', 'pitch', 'start', 'velocity']);
});

test('fileFingering: a low-G ukulele file only matches when the low-G open strings are given', () => {
  // 4 弦空弦 G3、2 品 A3；3 弦空弦 C4
  const low: TabNote[] = [t(55, 0, 0, 0), t(57, 0.5, 0, 2), t(60, 1, 1, 0)];
  assert.equal(fileFingering(low, 'ukulele'), null);
  const f = fileFingering(low, 'ukulele', [55, 60, 64, 69])!;
  assert.ok(f);
  assert.deepEqual(
    f.groups.map((g) => g.spots.map((s) => [s.string, s.fret, s.pitch])),
    [[[0, 0, 55]], [[0, 2, 57]], [[1, 0, 60]]],
  );
});
