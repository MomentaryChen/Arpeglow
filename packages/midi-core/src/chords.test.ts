import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  chordFromPitches,
  keyPrefersFlats,
  normalizeChord,
  parseChord,
  QUALITIES,
  simplifyChord,
  transposeChord,
} from './chords';

test('parseChord：根音、性質、低音、音高類別', () => {
  const c = parseChord('C')!;
  assert.deepEqual([c.root, c.quality, c.bass, c.pitchClasses], [0, 'maj', null, [0, 4, 7]]);
  assert.deepEqual(parseChord('Cm')!.pitchClasses, [0, 3, 7]);
  assert.deepEqual(parseChord('C7')!.pitchClasses, [0, 4, 7, 10]);
  assert.deepEqual(parseChord('Cmaj7')!.pitchClasses, [0, 4, 7, 11]);
  assert.deepEqual(parseChord('Cm7')!.pitchClasses, [0, 3, 7, 10]);
  assert.deepEqual(parseChord('Csus2')!.pitchClasses, [0, 2, 7]);
  assert.deepEqual(parseChord('Csus4')!.pitchClasses, [0, 5, 7]);
  assert.deepEqual(parseChord('Cdim')!.pitchClasses, [0, 3, 6]);
  assert.deepEqual(parseChord('Caug')!.pitchClasses, [0, 4, 8]);
  assert.deepEqual(parseChord('C6')!.pitchClasses, [0, 4, 7, 9]);
  assert.deepEqual(parseChord('Cadd9')!.pitchClasses, [0, 4, 7, 2]);
  const slash = parseChord('C/E')!;
  assert.deepEqual([slash.quality, slash.bass, slash.bassName, slash.name], ['maj', 4, 'E', 'C/E']);
  // 低音不在和弦裡就接在最後
  assert.deepEqual(parseChord('C/D')!.pitchClasses, [0, 4, 7, 2]);
});

test('parseChord：升降記號與別名', () => {
  const fsm = parseChord('F#m')!;
  assert.deepEqual([fsm.root, fsm.rootName, fsm.quality], [6, 'F#', 'm']);
  const bb7 = parseChord('Bb7')!;
  assert.deepEqual([bb7.root, bb7.rootName, bb7.quality], [10, 'Bb', '7']);
  assert.equal(parseChord('E♭maj7')!.name, 'Ebmaj7');
  assert.equal(normalizeChord('CM7'), 'Cmaj7');
  assert.equal(normalizeChord('Csus'), 'Csus4');
  assert.equal(normalizeChord('Cmin7'), 'Cm7');
  assert.equal(normalizeChord('C+'), 'Caug');
  assert.equal(normalizeChord('Cø'), 'Cm7b5');
  assert.equal(normalizeChord('D/F#'), 'D/F#');
  assert.equal(normalizeChord('Cb'), 'Cb');
  assert.equal(parseChord('Cb')!.root, 11);
});

test('parseChord：看不懂的回傳 null，不丟例外', () => {
  for (const s of ['', 'H', 'c', 'N.C.', 'Cmaj13', 'Verse', '一閃', 'C/', 'C/H', 'Xyz']) {
    assert.equal(parseChord(s), null, s);
  }
});

test('每個性質的標準寫法都能解析回自己', () => {
  for (const q of Object.values(QUALITIES)) {
    for (const root of ['C', 'F#', 'Bb']) {
      const name = root + q.suffix;
      assert.equal(parseChord(name)?.name, name);
      assert.equal(parseChord(name)?.quality, q.id);
    }
  }
});

test('transposeChord：移調與拼法', () => {
  assert.equal(transposeChord('C', 2), 'D');
  assert.equal(transposeChord('C', -2), 'Bb');
  assert.equal(transposeChord('Am7', 3), 'Cm7');
  assert.equal(transposeChord('G/B', 2), 'A/C#');
  assert.equal(transposeChord('Dm', 3), 'Fm'); // Fm 的關係大調 Ab → 降記號
  assert.equal(transposeChord('E', 2), 'F#');
  assert.equal(transposeChord('C', 1), 'Db');
  assert.equal(transposeChord('Am', 1), 'Bbm');
  assert.equal(transposeChord('Em', 4), 'G#m');
  // 指定拼法
  assert.equal(transposeChord('C', 1, { flats: false }), 'C#');
  assert.equal(transposeChord('C', 3, { flats: false }), 'D#');
  assert.equal(transposeChord('Cmaj7/E', 12), 'Cmaj7/E');
  assert.equal(transposeChord('N.C.', 2), 'N.C.');
});

test('keyPrefersFlats：降記號調', () => {
  assert.deepEqual([0, 5, 10, 3, 8, 1, 6, 7].map((pc) => keyPrefersFlats(pc)), [false, true, true, true, true, true, false, false]);
  assert.equal(keyPrefersFlats(2, true), true); // Dm
  assert.equal(keyPrefersFlats(9, true), false); // Am
});

test('simplifyChord：三個等級', () => {
  assert.equal(simplifyChord('Cmaj7'), 'C');
  assert.equal(simplifyChord('Am7'), 'Am');
  assert.equal(simplifyChord('Csus4'), 'C');
  assert.equal(simplifyChord('C/E'), 'C');
  assert.equal(simplifyChord('Bdim7'), 'Bdim');
  assert.equal(simplifyChord('Caug'), 'Caug');
  assert.equal(simplifyChord('G9', 'seventh'), 'G7');
  assert.equal(simplifyChord('Cadd9', 'seventh'), 'C');
  assert.equal(simplifyChord('Cmaj7/G', 'seventh'), 'Cmaj7');
  assert.equal(simplifyChord('CM7', 'full'), 'Cmaj7');
  assert.equal(simplifyChord('C/E', 'full'), 'C/E');
  assert.equal(simplifyChord('???'), '???');
});

test('chordFromPitches：常見和弦與轉位', () => {
  assert.equal(chordFromPitches([60, 64, 67]), 'C');
  assert.equal(chordFromPitches([57, 60, 64]), 'Am');
  assert.equal(chordFromPitches([43, 59, 62, 65]), 'G7');
  assert.equal(chordFromPitches([48, 52, 55, 59]), 'Cmaj7');
  assert.equal(chordFromPitches([52, 60, 67]), 'C/E');
  assert.equal(chordFromPitches([45, 60, 64, 67]), 'Am7'); // 低音 A：Am7 而不是 C6/A
  assert.equal(chordFromPitches([48, 57, 64, 67]), 'C6');
  assert.equal(chordFromPitches([48, 55, 60]), 'C5');
  assert.equal(chordFromPitches([46, 50, 53]), 'Bb');
  assert.equal(chordFromPitches([60, 64, 70]), 'C7'); // 缺五度
  assert.equal(chordFromPitches([60, 62, 67]), 'Csus2');
  // D G C：D7sus4 少了五度但不用斜線，比 Gsus4/D、Csus2/D 好
  assert.equal(chordFromPitches([62, 67, 72]), 'D7sus4');
});

test('chordFromPitches：不像和弦就回傳 null', () => {
  assert.equal(chordFromPitches([]), null);
  assert.equal(chordFromPitches([60]), null);
  assert.equal(chordFromPitches([60, 64]), null);
  assert.equal(chordFromPitches([60, 61, 62, 63]), null);
});
