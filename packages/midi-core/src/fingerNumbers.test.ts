import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { fingerName, fingerNumbers, type Fretting } from './fingerNumbers.ts';
import { fingerSequence, GUITAR } from './instrument.ts';
import { TUNINGS } from './tunings.ts';

/** 吉他弦 index：0 = 6 弦 E2、1 = A、2 = D、3 = G、4 = B、5 = 1 弦 E4 */
const E6 = 0;
const A = 1;
const D = 2;
const G = 3;
const B = 4;
const E1 = 5;

/** 一串單音 */
const melody = (...spots: [number, number][]): Fretting[][] => spots.map(([string, fret]) => [{ string, fret }]);
/** 'x32010' 這種寫法變成一組 */
const chord = (frets: string): Fretting[] =>
  [...frets].flatMap((ch, string) => (ch === 'x' ? [] : [{ string, fret: Number(ch) }]));
const fingersOf = (r: { fingers: number[] }[]) => r.map((g) => g.fingers[0]);

describe('單音：一格一指', () => {
  test('C 大調音階在第 1 把位：3 0 2 3 0 2 0 1，不換把位', () => {
    const r = fingerNumbers(melody([A, 3], [D, 0], [D, 2], [D, 3], [G, 0], [G, 2], [B, 0], [B, 1]), 'guitar');
    assert.deepEqual(fingersOf(r), [3, 0, 2, 3, 0, 2, 0, 1]);
    assert.ok(r.every((g) => g.position === 1 && g.shiftTo === undefined && !g.stretch));
  });

  test('A 小調五聲音階在第 5 把位：5 品食指、7 品無名指、8 品小指', () => {
    const r = fingerNumbers(
      melody([E6, 5], [E6, 8], [A, 5], [A, 7], [D, 5], [D, 7], [G, 5], [G, 7], [B, 5], [B, 8], [E1, 5], [E1, 8]),
      'guitar',
    );
    assert.deepEqual(fingersOf(r), [1, 4, 1, 3, 1, 3, 1, 3, 1, 4, 1, 4]);
    assert.ok(r.every((g) => g.position === 5));
    // 一開始就要把手放到第 5 把位
    assert.equal(r[0].shiftTo, 5);
    assert.ok(r.slice(1).every((g) => g.shiftTo === undefined));
  });

  test('旋律換把位：1 弦 0 1 3，移到第 7 把位 7 8 10，再回第 1 把位 3 1', () => {
    const r = fingerNumbers(melody([E1, 0], [E1, 1], [E1, 3], [E1, 7], [E1, 8], [E1, 10], [E1, 3], [E1, 1]), 'guitar');
    assert.deepEqual(fingersOf(r), [0, 1, 3, 1, 2, 4, 3, 1]);
    assert.deepEqual(
      r.map((g) => g.shiftTo),
      [undefined, undefined, undefined, 7, undefined, undefined, 1, undefined],
    );
  });

  test('只差一格就用小指伸過去，不換把位', () => {
    // 第 1 把位裡突然一個 5 品：小指伸一格比換過去又換回來好
    const r = fingerNumbers(melody([E1, 1], [E1, 3], [E1, 5], [E1, 3], [E1, 1]), 'guitar');
    assert.deepEqual(fingersOf(r), [1, 3, 4, 3, 1]);
    assert.equal(r[2].stretch, true);
    assert.ok(r.every((g) => g.position === 1 && g.shiftTo === undefined));
  });

  test('空弦不動手：空弦後面還在原本的把位', () => {
    const r = fingerNumbers(melody([B, 5], [E1, 0], [B, 7]), 'guitar');
    assert.deepEqual(fingersOf(r), [1, 0, 3]);
    assert.deepEqual(r.map((g) => g.position), [5, 5, 5]);
    assert.equal(r[1].shiftTo, undefined);
    assert.equal(r[2].shiftTo, undefined);
  });

  test('只在 5、7 品：食指放 5 品（不是 4 品）', () => {
    const r = fingerNumbers(melody([G, 5], [G, 7], [G, 5]), 'guitar');
    assert.deepEqual(fingersOf(r), [1, 3, 1]);
  });

  test('同樣的輸入每次結果一樣', () => {
    const run = melody([E1, 0], [E1, 1], [E1, 3], [E1, 7], [E1, 8], [E1, 10]);
    assert.deepEqual(fingerNumbers(run, 'guitar'), fingerNumbers(run, 'guitar'));
  });
});

describe('和弦：對上按法庫就用按法庫的手指', () => {
  const cases: [string, string, number[]][] = [
    // [名稱, 格數, 依弦（不含悶掉的弦）的手指]
    ['C', 'x32010', [3, 2, 0, 1, 0]],
    ['G', '320003', [2, 1, 0, 0, 0, 3]],
    ['D', 'xx0232', [0, 1, 3, 2]],
    ['Am', 'x02210', [0, 2, 3, 1, 0]],
    ['F', '133211', [1, 3, 4, 2, 1, 1]],
  ];
  for (const [name, frets, fingers] of cases) {
    test(`吉他 ${name}（${frets}）`, () => {
      const [r] = fingerNumbers([chord(frets)], 'guitar');
      assert.deepEqual(r.fingers, fingers);
      assert.equal(r.shape, name);
    });
  }

  test('F 封閉：食指壓 6 根弦', () => {
    const [r] = fingerNumbers([chord('133211')], 'guitar');
    assert.deepEqual(r.barre, { fret: 1, fromString: 0, toString: 5 });
    assert.equal(r.position, 1);
  });

  test('往上移的封閉按法也認得：第 3 格的 G（E 型封閉 355433）', () => {
    const [r] = fingerNumbers([chord('355433')], 'guitar');
    assert.deepEqual(r.fingers, [1, 3, 4, 2, 1, 1]);
    assert.equal(r.shape, 'G');
    assert.equal(r.barre?.fret, 3);
  });

  test('封閉按法的把位就是食指那格：Bm x24432 在第 2 把位', () => {
    for (const frets of ['x24432', 'x24442', '244222']) {
      const [r] = fingerNumbers([chord(frets)], 'guitar');
      assert.equal(r.position, 2, frets);
      assert.equal(r.barre?.fret, 2, frets);
      assert.equal(r.shiftTo, 2, frets);
    }
  });

  test('開放和弦 C → G → C：都在第 1 把位，不換把位', () => {
    const r = fingerNumbers([chord('x32010'), chord('320003'), chord('x32010')], 'guitar');
    assert.deepEqual(r.map((g) => g.position), [1, 1, 1]);
    assert.ok(r.every((g) => g.shiftTo === undefined));
  });

  test('和弦練法只留三個音：是按法的一部分也用那個按法的手指', () => {
    // C 和弦的 C3 E3 C4（A 弦 3、D 弦 2、B 弦 1）
    const [r] = fingerNumbers([[{ string: A, fret: 3 }, { string: D, fret: 2 }, { string: B, fret: 1 }]], 'guitar');
    assert.deepEqual(r.fingers, [3, 2, 1]);
    assert.equal(r.shape, 'C');
  });

  test('對不上按法庫：在把位裡依品排，最低那格相鄰的弦用食指封閉', () => {
    // 第 5 把位：B、1 弦 5 品一起按（雙音）→ 食指封閉
    const [two] = fingerNumbers([[{ string: B, fret: 5 }, { string: E1, fret: 5 }]], 'guitar');
    assert.deepEqual(two.fingers, [1, 1]);
    assert.deepEqual(two.barre, { fret: 5, fromString: B, toString: E1 });
    // 第 7 把位的三音：A 7、G 9、1 弦 8 → 一格一指 1 3 2（不是按法庫的形狀）
    const [three] = fingerNumbers([[{ string: A, fret: 7 }, { string: G, fret: 9 }, { string: E1, fret: 8 }]], 'guitar');
    assert.equal(three.shape, undefined);
    assert.deepEqual(three.fingers, [1, 3, 2]);
    assert.equal(three.position, 7);
  });

  test('同一格不相鄰的弦：各用一根手指，低音弦的手指號碼小', () => {
    const [r] = fingerNumbers([[{ string: D, fret: 2 }, { string: G, fret: 0 }, { string: B, fret: 2 }]], 'guitar');
    // 中間夾著空弦不能封閉
    assert.equal(r.barre, undefined);
    assert.notEqual(r.fingers[0], r.fingers[2]);
    assert.ok(r.fingers[0] < r.fingers[2]);
    assert.equal(r.fingers[1], 0);
  });
});

describe('烏克麗麗', () => {
  const cases: [string, string, number[]][] = [
    ['C', '0003', [0, 0, 0, 3]],
    ['G', '0232', [0, 1, 3, 2]],
    ['F', '2010', [2, 0, 1, 0]],
  ];
  for (const [name, frets, fingers] of cases) {
    test(`高音 G：${name}（${frets}）`, () => {
      const [r] = fingerNumbers([chord(frets)], 'ukulele');
      assert.deepEqual(r.fingers, fingers);
      assert.equal(r.shape, name);
    });
  }

  test('低音 G：4 弦低八度可以往下彈 G3 A3 B3（0 2 4 品），手指 0 2 4', () => {
    // fingerNumbers 不看調弦只看弦與品，所以低音 G 也照樣用；這裡用只有低音 G 才有的音確認
    const lowG = TUNINGS.find((t) => t.id === 'ukulele-low-g')!;
    assert.equal(lowG.strings[0], 55);
    const line = [55, 57, 59].map((pitch) => [{ string: 0, fret: pitch - lowG.strings[0] }]);
    assert.deepEqual(line.map((g) => g[0].fret), [0, 2, 4]);
    const r = fingerNumbers(line, 'ukulele');
    assert.deepEqual(fingersOf(r), [0, 2, 4]);
    assert.ok(r.every((g) => g.position === 1 && !g.stretch));
    // 和弦按法也一樣（C 0003）
    assert.deepEqual(fingerNumbers([chord('0003')], 'ukulele')[0].fingers, [0, 0, 0, 3]);
  });

  test('單音旋律：C 大調在第 1 把位', () => {
    // C4 D4 E4 F4 G4 A4 B4 C5：3 弦 0 2、2 弦 0 1 3、1 弦 0 2 3
    const r = fingerNumbers(melody([1, 0], [1, 2], [2, 0], [2, 1], [2, 3], [3, 0], [3, 2], [3, 3]), 'ukulele');
    assert.deepEqual(fingersOf(r), [0, 2, 0, 1, 3, 0, 2, 3]);
  });
});

describe('接在 fingerSequence 後面', () => {
  test('第 5 把位的下行音階：每個音都有 1–4 的手指，不會跑出 5', () => {
    const run = [72, 71, 69, 67, 65, 62, 60].map((p) => [p]);
    const seq = fingerSequence(run, 'guitar');
    const r = fingerNumbers(
      seq.map((g) => g.spots),
      'guitar',
    );
    for (const [i, g] of r.entries()) {
      const spot = seq[i].spots[0];
      if (spot.fret === 0) assert.equal(g.fingers[0], 0);
      else {
        assert.ok(g.fingers[0] >= 1 && g.fingers[0] <= 4);
        // 手指跟把位對得上：品 = 把位 + 手指 - 1（伸展時多一格）
        assert.equal(spot.fret, g.position + g.fingers[0] - 1 + (g.stretch && g.fingers[0] === 4 ? 1 : 0));
      }
    }
  });

  test('開放 G 和弦（原譜 6 個音）照按法庫', () => {
    const pitches = GUITAR.open.map((o, i) => o + [3, 2, 0, 0, 0, 3][i]);
    const [g] = fingerSequence([pitches], 'guitar');
    const [r] = fingerNumbers([g.spots], 'guitar');
    assert.deepEqual(r.fingers, [2, 1, 0, 0, 0, 3]);
  });

  test('沒有組：空陣列', () => {
    assert.deepEqual(fingerNumbers([], 'guitar'), []);
  });
});

test('fingerName', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(fingerName), ['空弦', '食指', '中指', '無名指', '小指']);
});
