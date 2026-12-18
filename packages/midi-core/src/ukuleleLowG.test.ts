import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Note } from './note.ts';
import { UKULELE, arrangeForPractice, fingerSequence, pitchAt, placeOnFretboard, soundingRange, stringInstrument } from './instrument.ts';
import { fingerNumbers } from './fingerNumbers.ts';
import { UKULELE_LOW_G_OPEN, UKULELE_OPEN } from './openStrings.ts';
import { shapePitches } from './playAlong.ts';
import { chordShape } from './chordShapes.ts';
import { tuningById, ukuleleOpen, ukuleleStringsFromOpen, ukuleleStringsOf } from './tunings.ts';

const note = (pitch: number, start: number, duration = 0.4): Note => ({ pitch, start, duration, velocity: 0.8 });
const G3 = 55;
const A3 = 57;
const B3 = 59;

describe('ukulele low G: choosing the strings', () => {
  test('only the tuner choice "ukulele-low-g" means low G', () => {
    assert.equal(ukuleleStringsOf('ukulele-low-g'), 'low-g');
    for (const other of ['ukulele-standard', 'guitar-standard', 'chromatic', null, undefined, 'junk']) assert.equal(ukuleleStringsOf(other), 'high-g');
  });

  test('open strings: string 4 is G3 on low G, G4 on high G; the other strings are the same', () => {
    assert.deepEqual(ukuleleOpen('low-g'), [55, 60, 64, 69]);
    assert.deepEqual(ukuleleOpen('high-g'), UKULELE.open);
    assert.deepEqual(tuningById('ukulele-low-g')!.strings, UKULELE_LOW_G_OPEN);
  });

  test('recognises the two standard ukulele tunings from open strings', () => {
    assert.equal(ukuleleStringsFromOpen(UKULELE_OPEN), 'high-g');
    assert.equal(ukuleleStringsFromOpen(UKULELE_LOW_G_OPEN), 'low-g');
    assert.equal(ukuleleStringsFromOpen([67, 60, 64, 71]), null);
  });

  test('stringInstrument keeps the frets and swaps only the open strings', () => {
    const low = stringInstrument('ukulele', UKULELE_LOW_G_OPEN)!;
    assert.deepEqual(low.open, UKULELE_LOW_G_OPEN);
    assert.equal(low.frets, UKULELE.frets);
    assert.equal(stringInstrument('ukulele', UKULELE_OPEN), UKULELE);
    assert.equal(stringInstrument('ukulele'), UKULELE);
    // 弦數不對就不換
    assert.equal(stringInstrument('ukulele', [40, 45, 50, 55, 59, 64]), UKULELE);
    assert.deepEqual(soundingRange(low), { low: G3, high: 69 + 12 });
  });

  test('pitchAt: string 4 fret n is an octave lower on low G', () => {
    assert.equal(pitchAt('ukulele', 0, 2), 69);
    assert.equal(pitchAt('ukulele', 0, 2, UKULELE_LOW_G_OPEN), 57);
    assert.equal(pitchAt('ukulele', 1, 3, UKULELE_LOW_G_OPEN), 63);
  });
});

describe('ukulele low G: arrangement', () => {
  const low = [note(G3, 0), note(A3, 0.5), note(B3, 1)];

  test('melody: G3–B3 stay where they are on low G (no octave shift)', () => {
    const out = arrangeForPractice(low, 'ukulele', 'melody', UKULELE_LOW_G_OPEN);
    assert.deepEqual(out.map((n) => n.pitch), [G3, A3, B3]);
  });

  test('melody: high G still moves G3–B3 up an octave (unchanged)', () => {
    assert.deepEqual(arrangeForPractice(low, 'ukulele', 'melody').map((n) => n.pitch), [67, 69, 71]);
    assert.deepEqual(arrangeForPractice(low, 'ukulele', 'melody', UKULELE_OPEN).map((n) => n.pitch), [67, 69, 71]);
  });

  test('original: low G only folds notes below G3', () => {
    const out = arrangeForPractice([note(48, 0), note(G3, 1), note(43, 2)], 'ukulele', 'original', UKULELE_LOW_G_OPEN);
    assert.deepEqual(out.map((n) => n.pitch), [60, G3, G3]);
  });

  test('chords: a C chord with a G in it uses the low G string 4 open (G3)', () => {
    const out = arrangeForPractice([note(48, 0), note(52, 0), note(55, 0)], 'ukulele', 'chords', UKULELE_LOW_G_OPEN);
    assert.ok(out.some((n) => n.pitch === G3), `pitches ${out.map((n) => n.pitch)}`);
    const high = arrangeForPractice([note(48, 0), note(52, 0), note(55, 0)], 'ukulele', 'chords');
    assert.ok(!high.some((n) => n.pitch < 60));
  });

  test('guitar is unaffected by a ukulele open-string array', () => {
    const notes = [note(G3, 0), note(40, 1)];
    assert.deepEqual(arrangeForPractice(notes, 'guitar', 'melody', UKULELE_LOW_G_OPEN), arrangeForPractice(notes, 'guitar', 'melody'));
  });
});

describe('ukulele low G: fingering', () => {
  test('G3–B3 go on string 4 at frets 0, 2, 4', () => {
    const plan = fingerSequence([[G3], [A3], [B3]], 'ukulele', UKULELE_LOW_G_OPEN);
    assert.deepEqual(
      plan.map((g) => g.spots.map((s) => [s.string, s.fret])),
      [[[0, 0]], [[0, 2]], [[0, 4]]],
    );
    // 高音 G 沒有這些音
    const high = fingerSequence([[G3]], 'ukulele');
    assert.deepEqual(high[0].missing, [G3]);
  });

  test('placeOnFretboard puts G3 on the open low G string', () => {
    assert.deepEqual(placeOnFretboard([G3], 'ukulele', UKULELE_LOW_G_OPEN), [{ string: 0, fret: 0, pitch: G3 }]);
  });

  test('finger numbers depend only on string and fret: string 4 fingers the same on low G and high G', () => {
    const low = fingerSequence([[A3], [B3], [G3]], 'ukulele', UKULELE_LOW_G_OPEN).map((g) => g.spots);
    assert.deepEqual(low.map((g) => g.map((s) => [s.string, s.fret])), [[[0, 2]], [[0, 4]], [[0, 0]]]);
    // 同樣的弦與品在高音 G 上是高八度的音，手指一樣
    const high = low.map((g) => g.map((s) => ({ ...s, pitch: s.pitch + 12 })));
    const fingers = fingerNumbers(low, 'ukulele');
    assert.deepEqual(fingers, fingerNumbers(high, 'ukulele'));
    assert.deepEqual(fingers.map((f) => f.fingers), [[2], [4], [0]]);
  });

  test('chord shapes keep the frets; the voicing follows the open strings', () => {
    const c = chordShape('C', 'ukulele')!;
    assert.deepEqual(c.frets, [0, 0, 0, 3]);
    assert.deepEqual(shapePitches(UKULELE_LOW_G_OPEN, c.frets), [G3, 60, 64, 72]);
    assert.deepEqual(shapePitches(UKULELE_OPEN, c.frets), [67, 60, 64, 72]);
  });
});
