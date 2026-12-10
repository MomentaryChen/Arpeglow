import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseChord, pitchClassName, QUALITIES } from './chords';
import {
  CHORD_LIBRARY,
  chordShape,
  chordShapes,
  difficultyScore,
  shapePitches,
  shapeSpellsChord,
  type ChordShape,
  type ShapeInstrument,
} from './chordShapes';
import { GUITAR, UKULELE } from './instrument';

const INSTRUMENTS: ShapeInstrument[] = ['guitar', 'ukulele'];
const ALL_NAMES: string[] = [];
for (let r = 0; r < 12; r++) {
  for (const q of Object.values(QUALITIES)) {
    ALL_NAMES.push(pitchClassName(r, false) + q.suffix, pitchClassName(r, true) + q.suffix);
  }
}

function frets(s: ChordShape): string {
  return s.frets.join(s.frets.some((f) => f !== 'x' && f > 9) ? ',' : '');
}

/** 手指的結構：只在按壓的弦上、1–4、同一根手指只在同一格（封閉） */
function checkFingers(s: ChordShape) {
  const label = `${s.instrument} ${s.chord} ${frets(s)}`;
  assert.equal(s.fingers.length, s.frets.length, label);
  const fretOfFinger = new Map<number, number>();
  s.frets.forEach((f, i) => {
    const finger = s.fingers[i];
    if (f === 'x' || f === 0) {
      assert.equal(finger, null, label);
      return;
    }
    assert.ok(finger !== null && finger >= 1 && finger <= 4, label);
    const prev = fretOfFinger.get(finger!);
    if (prev !== undefined) assert.equal(prev, f, `${label}：同一根手指壓在不同格`);
    fretOfFinger.set(finger!, f);
  });
  // 手指順序跟著格數：號碼大的手指不會在比較低的格
  const pairs = [...fretOfFinger.entries()].sort((a, b) => a[0] - b[0]);
  for (let k = 1; k < pairs.length; k++) assert.ok(pairs[k][1] >= pairs[k - 1][1], `${label}：手指順序`);
  if (s.barre) {
    for (let i = s.barre.fromString; i <= s.barre.toString; i++) {
      const f = s.frets[i];
      assert.ok(f !== 'x' && f >= s.barre.fret, `${label}：封閉範圍內的弦`);
    }
  }
}

test('每個看得懂的和弦（12 個根音 × 所有性質）在兩種樂器都有按法，而且音都對', () => {
  for (const inst of INSTRUMENTS) {
    for (const name of ALL_NAMES) {
      const shapes = chordShapes(name, inst);
      assert.ok(shapes.length > 0, `${inst} ${name} 沒有按法`);
      const chord = parseChord(name)!;
      for (const s of shapes) {
        assert.ok(shapeSpellsChord(inst, s.frets, chord, s.easy), `${inst} ${name} ${frets(s)} 音不對`);
        assert.equal(s.frets.length, inst === 'guitar' ? 6 : 4);
        checkFingers(s);
      }
    }
  }
});

test('library 每一列：直接用 instrument.ts 的定弦算音，拼得出和弦，而且 chordShapes 有原樣收進來', () => {
  for (const inst of INSTRUMENTS) {
    const open = inst === 'guitar' ? GUITAR.open : UKULELE.open;
    for (const row of CHORD_LIBRARY[inst]) {
      const label = `${inst} ${row.name} ${row.frets}`;
      assert.equal(row.frets.length, open.length, label);
      assert.equal(row.fingers.length, open.length, label);
      const chord = parseChord(row.name)!;
      assert.ok(chord, label);
      const pitches: number[] = [];
      [...row.frets].forEach((ch, i) => {
        if (ch !== 'x') pitches.push(open[i] + Number(ch));
      });
      const pcs = new Set(pitches.map((p) => p % 12));
      // 每個音都是和弦音
      for (const pc of pcs) assert.ok(chord.pitchClasses.includes(pc), `${label}：多了音 ${pc}`);
      // 除了完全五度，和弦音都要在
      for (const iv of QUALITIES[chord.quality].intervals) {
        if (iv === 7 && QUALITIES[chord.quality].optional.includes(7)) continue;
        assert.ok(pcs.has((chord.root + iv) % 12), `${label}：少了音程 ${iv}`);
      }
      if (inst === 'guitar') {
        const lowest = Math.min(...pitches) % 12;
        const fifth = (chord.root + 7) % 12;
        assert.ok(lowest === chord.root || (row.easy && lowest === fifth), `${label}：最低音`);
      }
      const found = chordShapes(row.name, inst).find((s) => s.source === 'library' && s.frets.join('') === row.frets);
      assert.ok(found, `${label}：沒有被收進 chordShapes`);
      assert.equal(!!found!.easy, row.easy, label);
    }
  }
});

test('吉他斜線和弦（12 根音 × 所有性質 × 11 個低音）都有按法', () => {
  for (let r = 0; r < 12; r++) {
    for (const q of Object.values(QUALITIES)) {
      for (let b = 0; b < 12; b++) {
        if (b === r) continue;
        const name = `${pitchClassName(r, true)}${q.suffix}/${pitchClassName(b, false)}`;
        assert.ok(chordShapes(name, 'guitar').length > 0, name);
      }
    }
  }
});

test('預設按法是標準按法（不是 easy），easy 另外選', () => {
  for (let r = 0; r < 12; r++) {
    for (const suffix of ['', 'm', '7']) {
      const s = chordShape(pitchClassName(r, true) + suffix, 'guitar')!;
      assert.ok(!s.easy, s.chord);
    }
  }
  assert.equal(frets(chordShape('F#', 'guitar')!), '244322');
  assert.equal(frets(chordShape('Ab', 'guitar')!), '466544');
});

test('常用和弦有手工確認的按法（library），音高對得上 instrument.ts 的定弦', () => {
  const expect: [ShapeInstrument, string, string][] = [
    ['guitar', 'C', 'x32010'],
    ['guitar', 'G', '320003'],
    ['guitar', 'Am', 'x02210'],
    ['guitar', 'F', '133211'],
    ['guitar', 'B7', 'x21202'],
    ['guitar', 'Fmaj7', 'xx3210'],
    ['ukulele', 'C', '0003'],
    ['ukulele', 'G', '0232'],
    ['ukulele', 'Am', '2000'],
    ['ukulele', 'F', '2010'],
    ['ukulele', 'Bb', '3211'],
  ];
  for (const [inst, name, want] of expect) {
    const s = chordShape(name, inst)!;
    assert.equal(frets(s), want, `${inst} ${name}`);
    assert.equal(s.source, 'library');
  }
  // C 和弦：吉他 C3 E3 G3 C4 E4；烏克麗麗 G4 C4 E4 C5
  assert.deepEqual(shapePitches(chordShape('C', 'guitar')!), [48, 52, 55, 60, 64]);
  assert.deepEqual(shapePitches(chordShape('C', 'ukulele')!), [67, 60, 64, 72]);
  assert.equal(GUITAR.open.length, 6);
  assert.equal(UKULELE.open.length, 4);
});

test('12 個根音的大三、小三、屬七：吉他與烏克麗麗都有 library 或移位的按法，不用搜尋', () => {
  for (const inst of INSTRUMENTS) {
    for (let r = 0; r < 12; r++) {
      for (const suffix of ['', 'm', '7']) {
        const name = pitchClassName(r, true) + suffix;
        const s = chordShape(name, inst)!;
        assert.notEqual(s.source, 'search', `${inst} ${name}`);
      }
    }
  }
});

test('難度與封閉', () => {
  const c = chordShape('C', 'guitar')!;
  assert.equal(c.difficulty, 'open');
  assert.equal(c.baseFret, 1);
  const f = chordShape('F', 'guitar')!;
  assert.equal(f.difficulty, 'barre');
  assert.deepEqual(f.barre, { fret: 1, fromString: 0, toString: 5 });
  const bb = chordShape('Bb', 'ukulele')!;
  assert.equal(bb.difficulty, 'partial');
  assert.deepEqual(bb.barre, { fret: 1, fromString: 2, toString: 3 });
  assert.ok(difficultyScore(c) < difficultyScore(bb) && difficultyScore(bb) < difficultyScore(f));
  // 移位出來的封閉：C# = A 型封閉在第 4 格
  const cs = chordShape('C#', 'guitar')!;
  assert.equal(frets(cs), 'x46664');
  assert.equal(cs.source, 'shifted');
  assert.equal(cs.difficulty, 'barre');
  assert.equal(cs.baseFret, 4);
  assert.deepEqual(cs.barre, { fret: 4, fromString: 1, toString: 5 });
});

test('easy：吉他 F → xx3211，Bm → xx4432；沒有更簡單的就用原本的', () => {
  const f = chordShape('F', 'guitar', { easy: true })!;
  assert.equal(frets(f), 'xx3211');
  assert.equal(f.easy, true);
  assert.equal(f.difficulty, 'partial');
  assert.equal(frets(chordShape('Bm', 'guitar', { easy: true })!), 'xx4432');
  assert.equal(frets(chordShape('C', 'guitar', { easy: true })!), 'x32010');
});

test('斜線和弦：吉他最低音是斜線低音；烏克麗麗用原本和弦', () => {
  assert.equal(frets(chordShape('C/E', 'guitar')!), '032010');
  assert.equal(frets(chordShape('G/B', 'guitar')!), 'x20003');
  for (const name of ['D/F#', 'Am/G', 'C/D', 'F/C', 'Bb/D', 'Em/B']) {
    const s = chordShape(name, 'guitar')!;
    assert.ok(s, name);
    const pitches = shapePitches(s);
    assert.equal(Math.min(...pitches) % 12, parseChord(name)!.bass, name);
    assert.equal(s.chord, name);
  }
  const uke = chordShape('C/E', 'ukulele')!;
  assert.equal(frets(uke), '0003');
  assert.equal(uke.chord, 'C/E');
});

test('看不懂的和弦沒有按法', () => {
  assert.deepEqual(chordShapes('N.C.', 'guitar'), []);
  assert.equal(chordShape('Xyz', 'ukulele'), null);
});
