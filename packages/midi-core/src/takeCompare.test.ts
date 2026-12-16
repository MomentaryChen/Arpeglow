import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Note } from './note.ts';
import { buildSteps, Practice } from './practice.ts';
import { RhythmPractice } from './rhythm.ts';
import { compareTake, MAX_TAKE_NOTES, stepNear, TakeRecorder } from './takeCompare.ts';

const n = (pitch: number, start: number, duration = 0.4): Note => ({ pitch, start, duration, velocity: 0.8 });
/** 右手 C4 D4 E4 G4，每 0.5 秒一個；左手 C3 在 0 秒 */
const SONG = [n(48, 0, 0.9), n(60, 0), n(62, 0.5), n(64, 1), n(67, 1.5, 2)];
const S = 's1';

function rhythmRun(hand: 'both' | 'right' = 'right') {
  const p = new RhythmPractice(buildSteps(SONG, hand), hand, SONG, 'standard', 1);
  p.seek(0);
  return p;
}

describe('TakeRecorder', () => {
  test('按下、放開記成一個音；放開有歌曲時間就用它', () => {
    const r = new TakeRecorder();
    r.press(S, 60, 0.01, 0.8, 'step', 1000);
    r.release(S, 60, 0.41, 1400);
    const t = r.take(S);
    assert.equal(t.notes.length, 1);
    assert.deepEqual({ ...t.notes[0], duration: Math.round(t.notes[0].duration * 100) / 100 }, { pitch: 60, start: 0.01, duration: 0.4, velocity: 0.8, kind: 'step' });
  });

  test('等待模式：放開沒有歌曲時間，用真實按住的時間 × 速度', () => {
    const r = new TakeRecorder();
    r.press(S, 60, 1, 0.5, 'hit', 1000, 0.5);
    r.release(S, 60, null, 1800);
    assert.ok(Math.abs(r.take(S).notes[0].duration - 0.4) < 1e-9);
  });

  test('換了 session 就清空；別的 session 讀到的是空的', () => {
    const r = new TakeRecorder();
    r.press(S, 60, 0, 0.8, 'step', 0);
    r.pedal(S, true, 127, 0);
    assert.equal(r.take('other').notes.length, 0);
    r.press('s2', 62, 0.5, 0.8, 'step', 500);
    assert.deepEqual(r.take('s2').notes.map((x) => x.pitch), [62]);
    assert.equal(r.take('s2').pedal.length, 0);
    assert.equal(r.take(S).notes.length, 0);
  });

  test('同一個鍵沒放開又按：前一個收在第二下；沒放開的保留預設長度', () => {
    const r = new TakeRecorder();
    r.press(S, 60, 0, 0.8, 'step', 0);
    r.press(S, 60, 0.3, 0.8, 'ignored', 300);
    const [a, b] = r.take(S).notes;
    assert.ok(Math.abs(a.duration - 0.3) < 1e-9);
    assert.equal(b.duration, 0.25);
  });

  test('踏板：重複的狀態不記，一開始就放開不記', () => {
    const r = new TakeRecorder();
    r.pedal(S, false, 0, 0);
    r.pedal(S, true, 127, 0.1);
    r.pedal(S, true, 100, 0.2);
    r.pedal(S, false, 0, 0.9);
    assert.deepEqual(r.take(S).pedal.map((e) => [e.time, e.down]), [
      [0.1, true],
      [0.9, false],
    ]);
  });

  test('最多記 MAX_TAKE_NOTES 個音', () => {
    const r = new TakeRecorder();
    for (let i = 0; i < MAX_TAKE_NOTES + 10; i++) r.press(S, 60 + (i % 12), i * 0.01, 0.5, 'wrong', i);
    assert.equal(r.take(S).notes.length, MAX_TAKE_NOTES);
  });
});

describe('compareTake（節奏模式）', () => {
  /** 照 e2e 的劇本：C4 準、D4 晚 150 ms、E4 早 120 ms、1.2 秒按一個沒有的音、G4 不彈 */
  function played() {
    const p = rhythmRun();
    const r = new TakeRecorder();
    const plan: [number, number][] = [
      [60, 0],
      [62, 0.65],
      [64, 0.88],
      [61, 1.2],
    ];
    let ms = 0;
    for (const [pitch, t] of plan) {
      const kind = p.play(pitch, t).kind;
      r.press(S, pitch, t, 0.7, kind, ms);
      r.release(S, pitch, t + 0.2, ms + 200);
      ms += 500;
    }
    r.pedal(S, true, 127, 0.1);
    r.pedal(S, false, 0, 0.9);
    p.finish();
    return compareTake(p, SONG, r.take(S));
  }

  test('原曲的音照那一組的結果；沒彈到的是漏彈；另一隻手不列', () => {
    const c = played();
    assert.equal(c.mode, 'rhythm');
    assert.deepEqual(
      c.expected.map((x) => [x.pitch, x.verdict]),
      [
        [60, 'onTime'],
        [62, 'late'],
        [64, 'early'],
        [67, 'missed'],
      ],
    );
    assert.equal(c.expected[3].duration, 2, '用原曲音符的長度');
    assert.deepEqual(c.expectedCounts, { onTime: 1, early: 1, late: 1, missed: 1, hit: 0, extra: 0, other: 0 });
  });

  test('你彈的音照配到的那一組；錯音是多彈；踏板變成區間', () => {
    const c = played();
    assert.deepEqual(
      c.played.map((x) => [x.pitch, x.verdict]),
      [
        [60, 'onTime'],
        [62, 'late'],
        [64, 'early'],
        [61, 'extra'],
      ],
    );
    assert.equal(c.playedCounts.extra, 1);
    assert.deepEqual(c.pedal, [{ from: 0.1, to: 0.9 }]);
    assert.equal(c.steps.length, 4);
    assert.ok(c.from <= 0 && c.to >= 3.5);
  });

  test('從中間開始練：之前的組不列；ignored（另一隻手的音）標不判', () => {
    const p = new RhythmPractice(buildSteps(SONG, 'right'), 'right', SONG, 'standard', 1);
    p.seek(0.9);
    const r = new TakeRecorder();
    const kind = p.play(48, 1).kind; // 只屬於左手：不算錯
    assert.equal(kind, 'ignored');
    r.press(S, 48, 1, 0.5, kind, 0);
    p.finish();
    const c = compareTake(p, SONG, r.take(S));
    assert.deepEqual(c.expected.map((x) => x.pitch), [64, 67]);
    assert.deepEqual(c.played.map((x) => x.verdict), ['other']);
    assert.equal(c.steps[0].time, 1);
  });

  test('和弦只彈到一個音：彈到的照那一組的結果，沒彈到的是漏彈', () => {
    const notes = [n(60, 0), n(64, 0), n(67, 1)];
    const p = new RhythmPractice(buildSteps(notes, 'both'), 'both', notes, 'standard', 1);
    p.seek(0);
    const r = new TakeRecorder();
    r.press(S, 60, 0.01, 0.8, p.play(60, 0.01).kind, 0);
    p.finish();
    const c = compareTake(p, notes, r.take(S));
    assert.deepEqual(
      c.expected.map((x) => [x.pitch, x.verdict]),
      [
        [60, 'onTime'],
        [64, 'missed'],
        [67, 'missed'],
      ],
    );
    assert.deepEqual(c.played.map((x) => x.verdict), ['onTime']);
  });
});

describe('compareTake：快速同音連彈', () => {
  test('同一個音高的兩組靠得很近：每一下各配一組，不會兩下都算成第一組', () => {
    const notes = [n(60, 0, 0.05), n(60, 0.1, 0.05)];
    const p = new RhythmPractice(buildSteps(notes, 'both'), 'both', notes, 'standard', 1);
    p.seek(0);
    const r = new TakeRecorder();
    // 第一下準；第二下在 0.045 秒：離第一組比較近，但第一組已經彈到，引擎配給第二組（早 55 ms）
    r.press(S, 60, 0, 0.8, p.play(60, 0).kind, 0);
    r.press(S, 60, 0.045, 0.8, p.play(60, 0.045).kind, 45);
    p.finish();
    const c = compareTake(p, notes, r.take(S));
    assert.deepEqual(c.expected.map((x) => x.verdict), [p.result(0)!.verdict, p.result(1)!.verdict]);
    assert.deepEqual(c.played.map((x) => x.verdict), [p.result(0)!.verdict, p.result(1)!.verdict]);
    assert.equal(p.result(1)!.verdict, 'early', '第二下比第二組早 55 ms，引擎判早');
  });

  test('長曲子很快：4000 下對 3000 組', () => {
    const notes: Note[] = [];
    for (let i = 0; i < 3000; i++) notes.push(n(60 + (i % 12), i * 0.15, 0.1));
    const p = new RhythmPractice(buildSteps(notes, 'both'), 'both', notes, 'standard', 1);
    p.seek(0);
    const r = new TakeRecorder();
    for (let i = 0; i < 3000; i++) {
      const t = i * 0.15 + 0.01;
      r.press(S, 60 + (i % 12), t, 0.8, p.play(60 + (i % 12), t).kind, i);
      if (i % 3 === 0) r.press(S, 30, t + 0.05, 0.8, p.play(30, t + 0.05).kind, i); // 錯音
    }
    p.finish();
    const t0 = performance.now();
    const c = compareTake(p, notes, r.take(S));
    const ms = performance.now() - t0;
    assert.equal(c.playedCounts.onTime, 3000);
    assert.equal(c.playedCounts.extra, 1000);
    assert.ok(ms < 500, `花了 ${ms} ms`);
  });
});

describe('compareTake（等待模式）', () => {
  test('彈對的是 hit，錯音是多彈；只列彈過的組', () => {
    const p = new Practice(buildSteps(SONG, 'right'), 'right', SONG);
    p.seek(0);
    const r = new TakeRecorder();
    r.press(S, 60, 0, 0.8, p.press(60, 0), 0);
    r.press(S, 61, 0.5, 0.8, p.press(61, 100), 100);
    r.press(S, 62, 0.5, 0.8, p.press(62, 200), 200);
    const c = compareTake(p, SONG, r.take(S));
    assert.equal(c.mode, 'wait');
    assert.deepEqual(c.expected.map((x) => [x.pitch, x.verdict]), [
      [60, 'hit'],
      [62, 'hit'],
    ]);
    assert.deepEqual(c.played.map((x) => x.verdict), ['hit', 'extra', 'hit']);
  });
});

describe('stepNear', () => {
  const steps = [
    { time: 0, waitAt: 0 },
    { time: 1, waitAt: 1.02 },
    { time: 2, waitAt: 2 },
  ];
  test('點的地方之前最晚的那一組；在第一組之前就第一組', () => {
    assert.equal(stepNear(steps, 1.5)?.time, 1);
    assert.equal(stepNear(steps, 0.97)?.time, 1, '差一點點也算那一組');
    assert.equal(stepNear(steps, -1)?.time, 0);
    assert.equal(stepNear(steps, 9)?.time, 2);
    assert.equal(stepNear([], 1), null);
  });
});
