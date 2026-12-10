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
  fingerSequence,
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

describe('照原譜', () => {
  test('吉他與烏克麗麗都有照原譜，鋼琴沒有', () => {
    assert.equal(isMethodFor('guitar', 'original'), true);
    assert.equal(isMethodFor('ukulele', 'original'), true);
    assert.equal(isMethodFor('piano', 'original'), false);
  });

  test('吉他 E 大和弦（六條弦）照原譜：每個音、時間、長度都不變', () => {
    // 開放 E 和弦：E2 B2 E3 G#3 B3 E4，稍微錯開一點像刷弦
    const chord = [40, 47, 52, 56, 59, 64].map((p, i) => n(p, i * 0.01, 1 - i * 0.01));
    const out = arrangeForPractice(chord, 'guitar', 'original');
    assert.deepEqual(
      out.map((x) => [x.pitch, x.start, x.duration]),
      chord.map((x) => [x.pitch, x.start, x.duration]),
    );
    // 旋律只留最高音、和弦會重排，照原譜不會
    assert.equal(arrangeForPractice(chord, 'guitar', 'melody').length, 1);
  });

  test('超出音域的音移八度，不丟掉；移完撞成同一個音只留一個', () => {
    const notes = [n(28, 0), n(40, 0, 1), n(96, 1)];
    const out = arrangeForPractice(notes, 'guitar', 'original');
    // E1（28）移成 E2，跟原本的 E2 撞在一起只留比較長的那個
    assert.deepEqual(
      out.map((x) => [x.pitch, x.start, x.duration]),
      [
        [40, 0, 1],
        [72, 1, 0.4],
      ],
    );
    const { low, high } = soundingRange(GUITAR);
    for (const x of out) assert.ok(x.pitch >= low && x.pitch <= high);
  });

  test('同時按不下去的音保留在譜上，指法標成按不下去', () => {
    // 七個不同的音，吉他只有六根弦
    const pitches = [40, 45, 50, 55, 59, 64, 69];
    const out = arrangeForPractice(
      pitches.map((p) => n(p, 0)),
      'guitar',
      'original',
    );
    assert.equal(out.length, 7);
    const [f] = fingerSequence([out.map((x) => x.pitch)], 'guitar');
    assert.equal(f.spots.length, 6);
    assert.equal(f.missing.length, 1);
    for (const s of f.spots) assert.equal(pitchAt('guitar', s.string, s.fret), s.pitch);
  });
});

describe('整首一起找指法', () => {
  test('一組的指法跟單獨找一樣多音、都按得到', () => {
    const [f] = fingerSequence([[48, 52, 55]], 'guitar');
    assert.deepEqual(f.spots, placeOnFretboard([48, 52, 55], 'guitar'));
    assert.deepEqual(f.missing, []);
  });

  test('第五把位往下的音階不會中途跳回第一把位', () => {
    // C5 B4 A4 G4 F4 D4 C4：開頭只能在第 8 品左右按，後面的音單獨找都會跑回 1–3 品
    const run = [72, 71, 69, 67, 65, 62, 60];
    assert.ok(placeOnFretboard([67], 'guitar')[0].fret <= 3, '單獨找 G4 會在 1 弦 3 品');
    const out = fingerSequence(
      run.map((p) => [p]),
      'guitar',
    );
    for (const [i, f] of out.entries()) {
      assert.equal(f.spots.length, 1);
      const s = f.spots[0];
      assert.equal(pitchAt('guitar', s.string, s.fret), run[i]);
      assert.ok(s.fret >= 4 && s.fret <= 9, `${run[i]} 在 ${s.string} 弦 ${s.fret} 品`);
    }
  });

  test('空弦可以用，手不用離開把位', () => {
    // 第五把位中間夾一個 E4：1 弦空弦最輕鬆，前後的音照樣在第五把位
    const out = fingerSequence([[72], [64], [69]], 'guitar');
    assert.deepEqual(
      out.map((f) => f.spots[0].fret),
      [8, 0, 5],
    );
  });

  test('一直在高把位才換過去：一個高音不會讓整段搬家', () => {
    // 低把位的 C 和弦來回，中間一個 A4
    const out = fingerSequence([[48, 52, 55], [69], [48, 52, 55]], 'guitar');
    assert.deepEqual(out[0].spots, out[2].spots);
    assert.ok(out[0].spots.every((s) => s.fret <= 3));
  });

  test('幾千個音也很快', () => {
    const groups: number[][] = [];
    for (let i = 0; i < 3000; i++) groups.push(i % 4 === 0 ? [40 + (i % 7), 52 + (i % 5), 59 + (i % 3)] : [55 + ((i * 7) % 20)]);
    const t0 = performance.now();
    const out = fingerSequence(groups, 'guitar');
    assert.equal(out.length, groups.length);
    assert.ok(performance.now() - t0 < 2000);
  });

  test('照原譜的大和弦（多軌合在一起）也很快', () => {
    const groups: number[][] = [];
    for (let i = 0; i < 2000; i++) {
      const size = 8 + (i % 3);
      groups.push(Array.from({ length: size }, (_, k) => 40 + ((i * 5 + k * 3) % 39)));
    }
    const t0 = performance.now();
    const out = fingerSequence(groups, 'guitar');
    assert.equal(out.length, groups.length);
    for (const f of out) assert.ok(f.spots.length <= 6);
    assert.ok(performance.now() - t0 < 3000, `${Math.round(performance.now() - t0)} ms`);
  });
});
