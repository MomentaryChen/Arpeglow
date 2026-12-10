import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noteLabel, octaveOf, pitchClassLabel, pitchClassLabels, spellingForKey, transposeFifths } from './noteNames';
import { transposeNotes } from './playback';

test('字母：預設升記號，白鍵永遠是本位音名', () => {
  assert.deepEqual(pitchClassLabels(), ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']);
  assert.deepEqual(pitchClassLabels({ spelling: 'flat' }), ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']);
  assert.deepEqual(pitchClassLabels({ spelling: 'common' }), ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']);
});

test('唱名：固定唱名，Do 永遠是 C', () => {
  assert.deepEqual(pitchClassLabels({ style: 'solfege' }), ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si']);
  assert.deepEqual(pitchClassLabels({ style: 'solfege', spelling: 'flat' }), ['Do', 'Re♭', 'Re', 'Mi♭', 'Mi', 'Fa', 'Sol♭', 'Sol', 'La♭', 'La', 'Si♭', 'Si']);
});

test('ASCII：# / b', () => {
  assert.equal(pitchClassLabel(1, { ascii: true }), 'C#');
  assert.equal(pitchClassLabel(10, { ascii: true, spelling: 'flat' }), 'Bb');
});

test('noteLabel：MIDI 慣例的八度，60 = C4、21 = A0、108 = C8；負數音級也能算', () => {
  assert.equal(noteLabel(60), 'C4');
  assert.equal(noteLabel(61), 'C♯4');
  assert.equal(noteLabel(61, { spelling: 'flat' }), 'D♭4');
  assert.equal(noteLabel(21), 'A0');
  assert.equal(noteLabel(108), 'C8');
  assert.equal(noteLabel(59, { style: 'solfege' }), 'Si3');
  assert.equal(octaveOf(71), 4);
  assert.equal(pitchClassLabel(-1), 'B');
});

test('spellingForKey：降記號調用降記號，C 大調與升記號調用升記號', () => {
  assert.equal(spellingForKey(0), 'sharp');
  assert.equal(spellingForKey(2), 'sharp');
  assert.equal(spellingForKey(-1), 'flat');
  assert.equal(spellingForKey(-4), 'flat');
});

test('transposeFifths：移調後的調號', () => {
  assert.equal(transposeFifths(0, 0), 0); // C
  assert.equal(transposeFifths(0, 2), 2); // C → D
  assert.equal(transposeFifths(0, 3), -3); // C → E♭
  assert.equal(transposeFifths(0, -2), -2); // C → B♭
  assert.equal(transposeFifths(-1, 1), 6); // F → F♯（同音的 G♭ 大調也是六個記號，取升記號）
  assert.equal(transposeFifths(2, -2), 0); // D → C
  assert.equal(transposeFifths(-3, 12), -3); // 移一個八度調號不變
  assert.equal(transposeFifths(7, 0), -5); // C♯ 大調 → 同音的 D♭（記號少）
});

test('移調後顯示的是實際要按的鍵：音名跟著移調後的音高走', () => {
  // G4 升一個半音要按 G♯4（A♭4 那個黑鍵），降兩個半音要按 F4
  const notes = [{ pitch: 67, start: 0, duration: 1, velocity: 0.8 }];
  assert.deepEqual(transposeNotes(notes, 1).map((n) => noteLabel(n.pitch)), ['G♯4']);
  assert.deepEqual(transposeNotes(notes, -2).map((n) => noteLabel(n.pitch, { style: 'solfege' })), ['Fa4']);
  // 曲子的調也一起移：C 大調升 1 → D♭ 大調（降記號），黑鍵寫成 A♭
  const spelling = spellingForKey(transposeFifths(0, 1));
  assert.equal(spelling, 'flat');
  assert.deepEqual(transposeNotes(notes, 1).map((n) => noteLabel(n.pitch, { spelling })), ['A♭4']);
});
