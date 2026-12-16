import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Note } from './note.ts';
import { fingerHand, isBlackKey, pianoFingering } from './pianoFingering.ts';

/** 一串單音，每 0.5 秒一個 */
const seq = (pitches: number[], t0 = 0): Note[] => pitches.map((pitch, i) => ({ pitch, start: t0 + i * 0.5, duration: 0.45, velocity: 0.8 }));
/** 同時按的一組 */
const chord = (pitches: number[], start = 0): Note[] => pitches.map((pitch) => ({ pitch, start, duration: 0.9, velocity: 0.8 }));

const C_MAJOR = [60, 62, 64, 65, 67, 69, 71, 72];
const down = (ps: number[]) => [...ps].reverse();

/** 相鄰兩個音（音高不同）是不是用了同一根手指 */
function repeatsFinger(pitches: number[], fingers: number[]) {
  return pitches.some((p, i) => i > 0 && p !== pitches[i - 1] && fingers[i] === fingers[i - 1]);
}
/** 右手往上（或左手往下）時手指變小的次數 = 穿指次數 */
function crossings(fingers: number[], ascending: boolean) {
  let n = 0;
  for (let i = 1; i < fingers.length; i++) if (ascending ? fingers[i] < fingers[i - 1] : fingers[i] > fingers[i - 1]) n++;
  return n;
}

describe('pianoFingering：音階', () => {
  test('右手 C 大調上行：1 2 3 1 2 3 4 5（一次姆指穿過）', () => {
    const f = fingerHand(seq(C_MAJOR), 'right');
    assert.deepEqual(f, [1, 2, 3, 1, 2, 3, 4, 5]);
    assert.equal(crossings(f, true), 1);
  });

  test('右手 C 大調下行：5 4 3 2 1 3 2 1', () => {
    assert.deepEqual(fingerHand(seq(down(C_MAJOR)), 'right'), [5, 4, 3, 2, 1, 3, 2, 1]);
  });

  test('左手 C 大調上行 5 4 3 2 1 3 2 1、下行 1 2 3 1 2 3 4 5', () => {
    const lh = C_MAJOR.map((p) => p - 12);
    assert.deepEqual(fingerHand(seq(lh), 'left'), [5, 4, 3, 2, 1, 3, 2, 1]);
    assert.deepEqual(fingerHand(seq(down(lh)), 'left'), [1, 2, 3, 1, 2, 3, 4, 5]);
  });

  test('兩個八度：只穿必要的次數，結尾用小指，不同的音不連續用同一根手指', () => {
    const ps = [...C_MAJOR, 74, 76, 77, 79, 81, 83, 84];
    const f = fingerHand(seq(ps), 'right');
    assert.equal(f[0], 1);
    assert.equal(f.at(-1), 5);
    assert.equal(crossings(f, true), 3);
    assert.equal(repeatsFinger(ps, f), false);
  });

  test('有黑鍵的音階：姆指不放在黑鍵上（G、D、F 大調，兩手）', () => {
    const scales = {
      G: [67, 69, 71, 72, 74, 76, 78, 79],
      D: [62, 64, 66, 67, 69, 71, 73, 74],
      F: [65, 67, 69, 70, 72, 74, 76, 77],
    };
    for (const [name, ps] of Object.entries(scales)) {
      for (const [hand, shift] of [
        ['right', 0],
        ['left', -12],
      ] as const) {
        for (const line of [ps, down(ps)]) {
          const pitches = line.map((p) => p + shift);
          const f = fingerHand(seq(pitches), hand);
          const thumbOnBlack = pitches.filter((p, i) => f[i] === 1 && isBlackKey(p));
          assert.deepEqual(thumbOnBlack, [], `${name} 大調 ${hand} ${pitches.join(',')} → ${f.join(' ')}`);
          assert.equal(repeatsFinger(pitches, f), false, `${name} 大調 ${hand} → ${f.join(' ')}`);
        }
      }
    }
    // F 大調右手：標準的 1 2 3 4 1 2 3 4（B♭ 用 4）
    assert.deepEqual(fingerHand(seq(scales.F), 'right'), [1, 2, 3, 4, 1, 2, 3, 4]);
  });

  test('重複的音用同一根手指', () => {
    const ps = [64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62];
    const f = fingerHand(seq(ps), 'right');
    for (let i = 1; i < ps.length; i++) if (ps[i] === ps[i - 1]) assert.equal(f[i], f[i - 1], `第 ${i} 個音`);
    assert.equal(repeatsFinger(ps, f), false);
  });
});

describe('pianoFingering：和弦', () => {
  test('三和弦：右手 1 3 5、左手 5 3 1（由低到高）', () => {
    assert.deepEqual(fingerHand(chord([60, 64, 67]), 'right'), [1, 3, 5]);
    assert.deepEqual(fingerHand(chord([48, 52, 55]), 'left'), [5, 3, 1]);
  });

  test('和弦的手指照音高排，輸入順序打亂也一樣', () => {
    assert.deepEqual(fingerHand(chord([67, 60, 64]), 'right'), [5, 1, 3]);
    assert.deepEqual(fingerHand(chord([55, 48, 52]), 'left'), [1, 5, 3]);
  });

  test('八度：右手 1 5、左手 5 1', () => {
    assert.deepEqual(fingerHand(chord([60, 72]), 'right'), [1, 5]);
    assert.deepEqual(fingerHand(chord([36, 48]), 'left'), [5, 1]);
  });

  test('一隻手超過 5 個音：最低、最高還是 1、5，多出來的不標（0），不會出錯', () => {
    const f = fingerHand(chord([60, 62, 64, 65, 67, 69, 71]), 'right');
    assert.equal(f[0], 1);
    assert.equal(f[6], 5);
    assert.equal(f.filter((x) => x === 0).length, 2);
    const used = f.filter((x) => x > 0);
    assert.deepEqual(used, [...used].sort((a, b) => a - b));
  });

  test('和弦接和弦：C → F（C 位置）→ G7 都在 1–5 之內、由低到高遞增', () => {
    const notes = [...chord([60, 64, 67], 0), ...chord([60, 65, 69], 1), ...chord([59, 65, 67], 2)];
    const f = fingerHand(notes, 'right');
    for (let g = 0; g < 3; g++) {
      const part = f.slice(g * 3, g * 3 + 3);
      assert.ok(part.every((x) => x >= 1 && x <= 5));
      assert.ok(part[0] < part[1] && part[1] < part[2], part.join(' '));
    }
  });
});

describe('pianoFingering：整首', () => {
  test('用樂譜的左右手分法，各自算；結果跟輸入同順序', () => {
    // 右手 C 大調、左手同時彈 C 大三和弦的分解
    const right = seq(C_MAJOR);
    const left = seq([48, 52, 55, 52, 48, 52, 55, 52]);
    const notes = [...left, ...right].sort((a, b) => a.start - b.start);
    const f = pianoFingering(notes);
    assert.equal(f.length, notes.length);
    assert.deepEqual(
      right.map((n) => f[notes.indexOf(n)]),
      [1, 2, 3, 1, 2, 3, 4, 5],
    );
    const lf = left.map((n) => f[notes.indexOf(n)]);
    assert.deepEqual(lf.slice(0, 3), [5, 3, 1]);
  });

  test('大跳：手重新擺位置，不會為了連過去而穿指', () => {
    // 右手 C4 D4 E4 跳到 C6 D6 E6
    const f = fingerHand(seq([60, 62, 64, 84, 86, 88]), 'right');
    assert.deepEqual(f, [1, 2, 3, 1, 2, 3]);
  });

  test('結果固定：同樣的輸入算兩次一樣；空的也可以', () => {
    const notes = seq([60, 64, 62, 65, 64, 67, 65, 69, 67, 71, 72]);
    assert.deepEqual(pianoFingering(notes), pianoFingering(notes));
    assert.equal(pianoFingering([]).length, 0);
    assert.deepEqual(fingerHand([], 'right'), []);
  });

  test('長曲子很快：2 萬個音（兩手、和弦夾單音）在一秒內算完，每個音都有手指', () => {
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const notes: Note[] = [];
    for (let i = 0; notes.length < 20000; i++) {
      const t = i * 0.12;
      const count = 1 + Math.floor(rand() * 3);
      for (let k = 0; k < count; k++) notes.push({ pitch: 64 + Math.floor(rand() * 20), start: t, duration: 0.2, velocity: 0.8 });
      notes.push({ pitch: 36 + Math.floor(rand() * 20), start: t, duration: 0.2, velocity: 0.8 });
    }
    const t0 = performance.now();
    const f = pianoFingering(notes);
    const ms = performance.now() - t0;
    assert.ok(ms < 1000, `${ms.toFixed(0)} ms`);
    assert.equal(f.length, notes.length);
    assert.ok(f.every((x) => x >= 1 && x <= 5));
  });
});
