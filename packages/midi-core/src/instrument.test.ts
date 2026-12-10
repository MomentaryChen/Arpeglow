import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Note } from './note.ts';
import { buildSteps } from './practice.ts';
import {
  FRET_SPAN,
  GUITAR,
  UKULELE,
  arrangeForPractice,
  defaultMethod,
  foldIntoRange,
  isMethodFor,
  pitchAt,
  placeOnFretboard,
  practiceHand,
  soundingRange,
} from './instrument.ts';

const n = (pitch: number, start: number, duration = 0.4): Note => ({ pitch, start, duration, velocity: 0.7 });

function frettedSpan(spots: { fret: number }[]): number {
  const fretted = spots.filter((s) => s.fret > 0).map((s) => s.fret);
  return fretted.length ? Math.max(...fretted) - Math.min(...fretted) : 0;
}

describe('樂器與練法', () => {
  test('鋼琴沿用雙手，吉他預設旋律', () => {
    assert.equal(defaultMethod('piano'), 'both');
    assert.equal(defaultMethod('guitar'), 'melody');
  });

  test('弦樂器沒有左右手，烏克麗麗有和弦', () => {
    assert.equal(isMethodFor('guitar', 'left'), false);
    assert.equal(isMethodFor('ukulele', 'chords'), true);
  });

  test('跟彈引擎：弦樂器一律雙手，鋼琴維持原來的手', () => {
    assert.equal(practiceHand('guitar', 'melody'), 'both');
    assert.equal(practiceHand('piano', 'left'), 'left');
  });
});

describe('音高與音域', () => {
  test('空弦音高，超出品格回傳 null', () => {
    assert.equal(pitchAt('guitar', 0, 0), 40);
    assert.equal(pitchAt('guitar', 5, 0), 64);
    assert.equal(pitchAt('guitar', 0, 16), null);
  });

  test('烏克麗麗第 4 弦是高音 G，不是最低的那根', () => {
    assert.equal(pitchAt('ukulele', 0, 0), 67);
  });

  test('移八度，直到落在這把琴的音域', () => {
    const guitar = soundingRange(GUITAR);
    const ukulele = soundingRange(UKULELE);
    assert.equal(foldIntoRange(108, guitar.low, guitar.high), 72);
    assert.equal(foldIntoRange(48, ukulele.low, ukulele.high), 60);
  });
});

describe('arrangeForPractice', () => {
  test('鋼琴雙手與右手都交回同一份陣列', () => {
    const notes = [n(48, 0), n(60, 0), n(64, 0), n(67, 0)];
    assert.equal(arrangeForPractice(notes, 'piano', 'both'), notes);
    assert.equal(arrangeForPractice(notes, 'piano', 'right'), notes);
  });

  test('吉他旋律只留每一組最高的音', () => {
    const notes = [n(48, 0), n(60, 0), n(64, 0), n(67, 0), n(62, 1)];
    assert.deepEqual(
      arrangeForPractice(notes, 'guitar', 'melody').map((note) => note.pitch),
      [67, 62],
    );
  });

  test('烏克麗麗旋律把 C3 折進音域', () => {
    assert.deepEqual(arrangeForPractice([n(48, 0)], 'ukulele', 'melody').map((note) => note.pitch), [60]);
  });

  test('烏克麗麗 C 大和弦收成空弦能按的 C、E、G，跟彈是一步', () => {
    const notes = [n(60, 0), n(64, 0.02), n(67, 0.04)];
    const arranged = arrangeForPractice(notes, 'ukulele', 'chords');
    assert.deepEqual(arranged.map((note) => note.pitch), [60, 64, 67]);
    assert.equal(buildSteps(arranged, 'both').length, 1);
  });

  test('吉他 C 大和弦收成 E2、G3 與第 2 弦 1 品的 C', () => {
    const notes = [n(60, 0), n(64, 0), n(67, 0)];
    assert.deepEqual(
      arrangeForPractice(notes, 'guitar', 'chords').map((note) => note.pitch),
      [40, 55, 60],
    );
  });

  test('八個不同音級的吉他和弦最多六個音，按弦跨距不超過四品', () => {
    const pitches = [60, 61, 62, 63, 64, 65, 66, 67];
    const arranged = arrangeForPractice(pitches.map((pitch) => n(pitch, 0)), 'guitar', 'chords');
    assert.ok(arranged.length >= 1);
    assert.ok(arranged.length <= 6);
    const spots = placeOnFretboard(arranged.map((note) => note.pitch), 'guitar');
    assert.ok(spots.length <= 6);
    assert.ok(frettedSpan(spots) <= FRET_SPAN);
    assert.equal(FRET_SPAN, 4);
  });

  test('不會改到傳進來的音符', () => {
    const notes = [n(60, 0), n(64, 0.01), n(67, 0.02), n(62, 1)];
    const before = notes.map((note) => ({ ...note }));
    arrangeForPractice(notes, 'guitar', 'chords');
    arrangeForPractice(notes, 'ukulele', 'melody');
    arrangeForPractice(notes, 'piano', 'both');
    assert.deepEqual(notes, before);
  });
});

describe('placeOnFretboard', () => {
  test('烏克麗麗 C 大和弦落在三條空弦', () => {
    assert.deepEqual(placeOnFretboard([60, 64, 67], 'ukulele'), [
      { string: 0, fret: 0, pitch: 67 },
      { string: 1, fret: 0, pitch: 60 },
      { string: 2, fret: 0, pitch: 64 },
    ]);
  });

  test('吉他 C 大和弦：6 弦空弦、3 弦空弦、2 弦 1 品', () => {
    assert.deepEqual(placeOnFretboard([40, 55, 60], 'guitar'), [
      { string: 0, fret: 0, pitch: 40 },
      { string: 3, fret: 0, pitch: 55 },
      { string: 4, fret: 1, pitch: 60 },
    ]);
  });
});
