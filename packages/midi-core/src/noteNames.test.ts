import { test } from 'node:test';
import assert from 'node:assert/strict';
import { displayFifths, majorKeyFifths, noteLabel, octaveOf, pitchClassLabel, pitchClassLabels, spellingForKey, transposeFifths } from './noteNames';
import { spell } from './score';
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
  assert.equal(transposeFifths(7, 2), -3); // C♯ 大調升兩個半音是 D♯ 大調（9 個升記號），寫成同音的 E♭
});

test('transposeFifths：沒移調（或移整數個八度）照檔案寫的調號，連 G♭、C♯、C♭ 也不改寫', () => {
  for (let f = -7; f <= 7; f++) {
    for (const semi of [0, 12, -12, 24]) assert.equal(transposeFifths(f, semi), f, `${f} 移 ${semi}`);
  }
});

test('同音異名調：移調後一律在 -5…6，六個記號取 F♯（升）、五個取 D♭ 與 B', () => {
  for (let f = -7; f <= 7; f++) {
    for (let semi = -11; semi <= 11; semi++) {
      if (semi === 0) continue;
      const r = transposeFifths(f, semi);
      assert.ok(r >= -5 && r <= 6, `${f} 移 ${semi} → ${r}`);
      // 主音真的移了 semi 個半音
      assert.equal((((r - f) * 7 - semi) % 12 + 12) % 12, 0, `${f} 移 ${semi} → ${r}`);
    }
  }
  assert.equal(transposeFifths(-1, 1), 6); // F → F♯（不是 G♭）
  assert.equal(transposeFifths(0, 6), 6); // C → F♯
  assert.equal(transposeFifths(0, -6), 6); // C → G♭ 也寫成 F♯
  assert.equal(transposeFifths(0, 1), -5); // C → D♭（不是 C♯ 的 7 個升記號）
  assert.equal(transposeFifths(0, -1), 5); // C → B（不是 C♭ 的 7 個降記號）
  assert.equal(transposeFifths(-6, 2), -4); // G♭ → A♭
  assert.equal(transposeFifths(6, -1), -1); // F♯ → F
  // 小調用關係大調的調號：A 小調（0）升 6 個半音 = D♯ 小調，六個升記號
  assert.equal(transposeFifths(0, 6), 6);
  assert.deepEqual(Array.from({ length: 12 }, (_, pc) => majorKeyFifths(pc)), [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5]);
});

test('displayFifths：檔案有調號就跟著移調（不猜），沒有才猜', () => {
  let guessed = 0;
  const guess = () => {
    guessed++;
    return 2;
  };
  assert.equal(displayFifths(-1, 0, guess), -1); // F 大調
  assert.equal(displayFifths(-1, 2, guess), 1); // F → G
  assert.equal(displayFifths(-6, 0, guess), -6); // G♭ 檔案沒移調：照寫，不改成 F♯
  assert.equal(guessed, 0);
  assert.equal(displayFifths(null, 5, guess), 2);
  assert.equal(guessed, 1);
});

test('五線譜跟音名同一個調號：每個調的調內黑鍵，譜上的寫法跟琴鍵音名的升降一致', () => {
  const LETTER = 'CDEFGAB';
  const MAJOR = [0, 2, 4, 5, 7, 9, 11];
  for (let f = -7; f <= 7; f++) {
    for (const semi of [0, 1, 2, 3, 5, 6, 7, -1, -2, -5]) {
      const key = transposeFifths(f, semi);
      const spelling = spellingForKey(key);
      const tonic = (((key * 7) % 12) + 12) % 12;
      for (const d of MAJOR) {
        const pc = (tonic + d) % 12;
        if (![1, 3, 6, 8, 10].includes(pc)) continue; // 白鍵的音名一律本位，不比
        const s = spell(60 + pc, key);
        const staff = LETTER[s.letter] + (s.acc > 0 ? '♯' : s.acc < 0 ? '♭' : '');
        assert.equal(staff, pitchClassLabel(pc, { spelling }), `調號 ${key}（${f} 移 ${semi}）的 ${pc}`);
      }
    }
  }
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
