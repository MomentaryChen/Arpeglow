import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Note } from './note.ts';
import { buildSteps, Practice } from './practice.ts';
import { RhythmPractice } from './rhythm.ts';
import {
  carryAcrossWrap,
  CLOSE_FACTOR,
  cleanOutcome,
  coachPass,
  coachStart,
  judgeLoopPass,
  passOutcomes,
  sectionPassScores,
  stepInRange,
  type StepOutcome,
} from './practiceLoop.ts';
import type { Section } from './sections.ts';

const n = (pitch: number, start: number): Note => ({ pitch, start, duration: 0.4, velocity: 0.7 });
/** 一隻手，每秒一個音：C D E F G A B C（0–7 秒） */
const melody = [60, 62, 64, 65, 67, 69, 71, 72].map((p, i) => n(p, i));
const steps = buildSteps(melody, 'both');
const sections: Section[] = [
  { index: 0, start: 0, end: 4 },
  { index: 1, start: 4, end: 8 },
];

/** 等待模式：從 from 秒開始，照順序彈完 count 組；wrongAt 裡的那幾組先按錯一個音 */
function waitPass(from: number, count: number, wrongAt: number[] = []): Practice {
  const p = new Practice(steps, 'both', melody);
  p.seek(from);
  for (let k = 0; k < count; k++) {
    const step = p.current!;
    if (wrongAt.includes(p.idx)) p.press(61, k);
    p.press(step.pitches[0], k);
  }
  return p;
}

describe('stepInRange', () => {
  test('跟時鐘一樣：B 前一點點（1 ms 內）的組練不到', () => {
    assert.equal(stepInRange({ waitAt: 2 }, 2, 4), true);
    assert.equal(stepInRange({ waitAt: 3.9 }, 2, 4), true);
    assert.equal(stepInRange({ waitAt: 4 - 1e-9 }, 2, 4), false);
    assert.equal(stepInRange({ waitAt: 1.99 }, 2, 4), false);
  });
});

describe('passOutcomes / judgeLoopPass（等待模式）', () => {
  test('彈完的組，錯音算在按錯時等的那一組', () => {
    const p = waitPass(0, 3, [1]);
    const o = passOutcomes(p);
    assert.deepEqual(
      o.map((x) => [x.index, x.wrong, x.verdict]),
      [
        [0, 0, null],
        [1, 1, null],
        [2, 0, null],
      ],
    );
  });

  test('循環 [2, 4)：兩組都沒錯是 clean，有錯音是 fail', () => {
    assert.equal(judgeLoopPass(waitPass(2, 2), { a: 2, b: 4 }), 'clean');
    assert.equal(judgeLoopPass(waitPass(2, 2, [3]), { a: 2, b: 4 }), 'fail');
    // 還沒彈完就算不到
    assert.equal(judgeLoopPass(waitPass(2, 1), { a: 2, b: 4 }), 'fail');
  });

  test('不是從 A 開始的一輪、循環裡沒有要彈的音：不算', () => {
    assert.equal(judgeLoopPass(waitPass(3, 1), { a: 2, b: 4 }), 'void');
    assert.equal(judgeLoopPass(waitPass(0, 8), { a: 7.5, b: 7.9 }), 'void');
  });

  test('從 A 前面開始也算（只看循環裡的組）', () => {
    assert.equal(judgeLoopPass(waitPass(1, 3, [1]), { a: 2, b: 4 }), 'clean');
  });
});

describe('passOutcomes / judgeLoopPass（節奏模式）', () => {
  function rhythmPass(plays: [number, number][]): RhythmPractice {
    const p = new RhythmPractice(steps, 'both', melody, 'standard', 1);
    p.seek(2);
    for (const [pitch, sec] of plays) p.play(pitch, sec);
    return p;
  }

  test('都準是 clean；只差一點（判定範圍的 1.5 倍內）也算', () => {
    assert.equal(judgeLoopPass(rhythmPass([[64, 2], [65, 3.01]]), { a: 2, b: 4 }), 'clean');
    // 標準 ±80 ms：晚 100 ms 是「晚了」但只差一點
    assert.equal(judgeLoopPass(rhythmPass([[64, 2], [65, 3.1]]), { a: 2, b: 4 }), 'clean');
    // 晚 150 ms 超過 120 ms
    assert.equal(judgeLoopPass(rhythmPass([[64, 2], [65, 3.15]]), { a: 2, b: 4 }), 'fail');
  });

  test('回到 A 時還沒判的組當漏彈；錯音不算沒錯', () => {
    const p = rhythmPass([[64, 2]]);
    const o = passOutcomes(p, 4);
    assert.deepEqual(
      o.map((x) => [x.index, x.verdict]),
      [
        [2, 'onTime'],
        [3, 'missed'],
      ],
    );
    assert.equal(judgeLoopPass(p, { a: 2, b: 4 }), 'fail');
    assert.equal(judgeLoopPass(rhythmPass([[64, 2], [66, 2.5], [65, 3]]), { a: 2, b: 4 }), 'fail');
  });

  test('沒給 until：只回判完的組', () => {
    assert.deepEqual(passOutcomes(rhythmPass([[64, 2]])).map((x) => x.index), [2]);
  });
});

describe('cleanOutcome', () => {
  const base: StepOutcome = { index: 0, time: 0, waitAt: 0, notes: 1, wrong: 0, verdict: 'late', deltaMs: 100, missing: 0, toleranceMs: 80 };
  test('早晚在範圍的 1.5 倍內；和弦沒彈齊、錯音、漏彈都不算', () => {
    assert.equal(cleanOutcome(base), true);
    assert.equal(cleanOutcome({ ...base, deltaMs: 80 * CLOSE_FACTOR + 1 }), false);
    assert.equal(cleanOutcome({ ...base, missing: 1 }), false);
    assert.equal(cleanOutcome({ ...base, wrong: 1, verdict: 'onTime' }), false);
    assert.equal(cleanOutcome({ ...base, verdict: 'missed', deltaMs: null }), false);
    assert.equal(cleanOutcome({ ...base, verdict: null, deltaMs: null }), true);
  });
});

describe('coachPass', () => {
  test('連續兩輪沒錯快 5%，到原速為止；原速再兩輪沒錯就練好了', () => {
    let s = coachStart(0.9);
    s = coachPass(s, true);
    assert.deepEqual([s.rate, s.streak, s.last], [0.9, 1, 'stay']);
    s = coachPass(s, true);
    assert.deepEqual([s.rate, s.streak, s.last], [0.95, 0, 'up']);
    s = coachPass(coachPass(s, true), true);
    assert.deepEqual([s.rate, s.last], [1, 'up']);
    s = coachPass(s, true);
    assert.equal(s.mastered, false);
    s = coachPass(s, true);
    assert.deepEqual([s.rate, s.mastered, s.last, s.passes], [1, true, 'mastered', 6]);
  });

  test('彈錯一輪慢 5%、連續數歸零，不低於開始的速度', () => {
    let s = coachStart(0.5);
    s = coachPass(s, false);
    assert.deepEqual([s.rate, s.streak, s.last], [0.5, 0, 'stay']);
    s = coachPass(coachPass(s, true), true);
    assert.equal(s.rate, 0.55);
    s = coachPass(s, true);
    s = coachPass(s, false);
    assert.deepEqual([s.rate, s.streak, s.last], [0.5, 0, 'down']);
  });

  test('浮點數不累積誤差；從 0.75 一路加到 1', () => {
    let s = coachStart(0.75);
    const seen: number[] = [];
    for (let i = 0; i < 20 && !s.mastered; i++) {
      s = coachPass(s, true);
      if (s.last === 'up') seen.push(s.rate);
    }
    assert.deepEqual(seen, [0.8, 0.85, 0.9, 0.95, 1]);
    assert.equal(s.mastered, true);
  });

  test('開始就是原速或更快：不加速，連續兩輪沒錯就練好了', () => {
    const s = coachPass(coachPass(coachStart(1.25), true), true);
    assert.deepEqual([s.rate, s.mastered], [1.25, true]);
  });

  test('練好了之後彈錯就取消', () => {
    const s = coachPass(coachPass(coachPass(coachStart(1), true), true), false);
    assert.equal(s.mastered, false);
  });

  test('可以改成連續 3 輪', () => {
    let s = coachStart(0.5);
    s = coachPass(coachPass(s, true, 3), true, 3);
    assert.equal(s.rate, 0.5);
    s = coachPass(s, true, 3);
    assert.equal(s.rate, 0.55);
  });
});

describe('sectionPassScores', () => {
  test('等待模式：每一段的正確率；練不到一半的段不記', () => {
    // 從頭彈 5 組（第 0 段全部 4 組、第 1 段只有 1 組），第 1 組按錯一次
    const p = waitPass(0, 5, [1]);
    const scores = sectionPassScores(sections, steps, passOutcomes(p), false);
    assert.deepEqual(scores, [{ index: 0, score: 4 / 5, steps: 4 }]);
  });

  test('節奏模式：準時率', () => {
    const p = new RhythmPractice(steps, 'both', melody, 'standard', 1);
    p.seek(4);
    p.play(67, 4);
    p.play(69, 5.2);
    p.play(71, 6);
    p.play(72, 7);
    const scores = sectionPassScores(sections, steps, passOutcomes(p), true);
    assert.deepEqual(scores, [{ index: 1, score: 3 / 4, steps: 4 }]);
  });

  test('沒有段落、這一段沒有要彈的音：不記', () => {
    assert.deepEqual(sectionPassScores([], steps, passOutcomes(waitPass(0, 4)), false), []);
    const right = buildSteps(melody.slice(0, 4), 'both');
    assert.deepEqual(sectionPassScores(sections, right, passOutcomes(new Practice(right, 'both')), false), []);
  });
});

describe('carryAcrossWrap', () => {
  test('回到 A 前按的鍵：循環裡的組用得到的不帶，用不到的（A 的第一組提早彈）帶進新的一輪', () => {
    const p = new RhythmPractice(steps, 'both', melody, 'standard', 1);
    p.seek(0);
    // 循環 [0, 2)：C4 在 0 秒、D4 在 1 秒（配對範圍 ±350 ms）
    const presses = [
      { pitch: 62, song: 1.1 }, // 晚一點的 D4：循環裡用得到
      { pitch: 60, song: 1.97 }, // A 的 C4 提早 30 ms
      { pitch: 64, song: 1.98 }, // B 之後的 E4
    ];
    assert.deepEqual(carryAcrossWrap(p, presses, { a: 0, b: 2 }).map((x) => x.pitch), [60, 64]);
  });

  test('play 不算錯音：配不到就當沒按；配得到照常判', () => {
    const p = new RhythmPractice(steps, 'both', melody, 'standard', 1);
    p.seek(0);
    assert.equal(p.play(62, -0.03, false).kind, 'ignored');
    assert.equal(p.rhythmStats().wrong, 0);
    const r = p.play(60, -0.03, false);
    assert.equal(r.kind, 'step');
    assert.equal(r.kind === 'step' && r.result.verdict, 'onTime');
  });
});
