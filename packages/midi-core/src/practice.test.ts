import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Note } from './note.ts';
import { HAND_SPLIT, buildSteps, inHand, Practice } from './practice.ts';
import { leftHandNotes, splitHands } from './score.ts';

const n = (pitch: number, start: number, duration = 0.4): Note => ({ pitch, start, duration, velocity: 0.7 });

// 右手 C–E–G 和弦（音頭差 20 ms）、左手 C3，接著右手 D、左手 G2
const song = [n(48, 0), n(60, 0), n(64, 0.01), n(67, 0.02), n(62, 1), n(43, 1.5)];

describe('buildSteps', () => {
  test('50 ms 內同時開始的音為一組，停在最後一個音頭', () => {
    const steps = buildSteps(song, 'both');
    assert.deepEqual(steps, [
      { time: 0, waitAt: 0.02, pitches: [48, 60, 64, 67] },
      { time: 1, waitAt: 1, pitches: [62] },
      { time: 1.5, waitAt: 1.5, pitches: [43] },
    ]);
  });

  test('這首簡單的曲子高音在右手、低音在左手（跟中央 C 切的結果一樣）', () => {
    assert.deepEqual(
      buildSteps(song, 'right').map((s) => s.pitches),
      [[60, 64, 67], [62]],
    );
    assert.deepEqual(
      buildSteps(song, 'left').map((s) => s.pitches),
      [[48], [43]],
    );
  });

  test('同一組裡重複的音只算一次', () => {
    assert.deepEqual(buildSteps([n(60, 0), n(60, 0.01)], 'both')[0].pitches, [60]);
  });
});

describe('Practice', () => {
  test('和弦要整組彈對才前進，順序不限', () => {
    const p = new Practice(buildSteps(song, 'both'), 'both');
    assert.equal(p.press(67, 0), 'hit');
    assert.equal(p.press(48, 10), 'hit');
    assert.equal(p.press(60, 20), 'hit');
    assert.equal(p.idx, 0);
    assert.equal(p.press(64, 30), 'step');
    assert.equal(p.idx, 1);
    assert.deepEqual([...p.hit], [], '進到下一組時清空');
  });

  test('錯音標紅直到放開，計入統計但不清掉已彈對的音', () => {
    const p = new Practice(buildSteps(song, 'right'), 'right', song);
    p.press(60, 0);
    assert.equal(p.press(61, 100), 'wrong');
    assert.deepEqual([...p.wrong], [61]);
    assert.equal(p.release(61), true);
    assert.deepEqual([...p.wrong], []);
    p.press(64, 200);
    assert.equal(p.press(67, 300), 'step');
    assert.equal(p.press(62, 1300), 'step');
    assert.equal(p.finished, true);
    assert.deepEqual(p.stats(5000), { startStep: 0, totalSteps: 2, steps: 2, cleanSteps: 1, correct: 4, wrong: 1, accuracy: 0.8, elapsedMs: 1300, misses: [61] });
  });

  test('held：彈對的鍵按著時在裡面，放開、換位置就拿掉；錯音不算', () => {
    const p = new Practice(buildSteps(song, 'both'), 'both');
    p.press(48, 0);
    assert.deepEqual([...p.held], [48]);
    p.press(61, 10);
    assert.deepEqual([...p.held], [48], '錯音不算按著的長音');
    for (const x of [60, 64, 67]) p.press(x, 20);
    assert.equal(p.idx, 1);
    assert.deepEqual([...p.held].sort((a, b) => a - b), [48, 60, 64, 67], '換下一組時還按著的鍵照樣算');
    assert.equal(p.release(48), false);
    assert.equal(p.held.has(48), false);
    p.seek(0);
    assert.equal(p.held.size, 0);
  });

  test('只練右手：按到左手的音不算錯', () => {
    const p = new Practice(buildSteps(song, 'right'), 'right', song);
    assert.equal(p.press(48, 0), 'ignored');
    assert.equal(p.stats(0).wrong, 0);
  });

  test('沒給整首音符時，仍用中央 C 判斷哪隻手', () => {
    const p = new Practice(buildSteps(song, 'right'), 'right');
    assert.equal(p.press(48, 0), 'ignored');
    assert.equal(p.press(59, 0), 'ignored');
    assert.equal(p.plays(n(59, 0)), false);
    assert.equal(p.plays(n(60, 0)), true);
  });

  test('同一組重複按同一個鍵不算；同音連彈要重新按', () => {
    const p = new Practice(buildSteps([n(60, 0), n(60, 1)], 'both'), 'both');
    assert.equal(p.press(60, 0), 'step');
    assert.equal(p.idx, 1, '上一組按著的鍵不會自動算進下一組');
    assert.equal(p.press(60, 1000), 'step');
    assert.equal(p.finished, true);
    assert.equal(p.press(60, 2000), 'ignored');
  });

  test('advance：播放停在目前這一組，彈完才繼續', () => {
    const p = new Practice(buildSteps(song, 'both'), 'both');
    assert.equal(p.advance(0, 0.5), 0.02);
    assert.equal(p.advance(0.02, 0.5), 0.02);
    for (const k of [48, 60, 64, 67]) p.press(k, 0);
    assert.equal(p.advance(0.02, 0.5), 0.52);
    assert.equal(p.advance(0.9, 0.5), 1);
  });

  test('錯音記在 stats().misses，seek 會清掉', () => {
    const p = new Practice(buildSteps(song, 'right'), 'right');
    assert.equal(p.press(48, 0), 'ignored');
    assert.equal(p.press(61, 10), 'wrong');
    assert.equal(p.press(60, 20), 'hit');
    assert.equal(p.press(61, 30), 'wrong');
    assert.deepEqual(p.stats(40).misses, [61, 61]);
    for (let i = 0; i < 400; i++) assert.equal(p.press(63, 40 + i), 'wrong');
    const misses = p.stats(500).misses;
    assert.equal(misses.length, 400);
    assert.equal(misses[0], 61);
    assert.equal(misses[1], 61);
    assert.equal(misses[2], 63);
    p.seek(0);
    assert.deepEqual(p.stats(600).misses, []);
    assert.deepEqual(p.missSpots(), []);
  });

  test('錯音的時間記在 missSpots，不放進 stats', () => {
    const steps = buildSteps(song, 'right');
    const p = new Practice(steps, 'right');
    assert.equal(p.press(61, 10), 'wrong');
    assert.deepEqual(p.missSpots(), [{ pitch: 61, at: steps[0].waitAt }]);
    assert.deepEqual(p.stats(10), {
      startStep: 0,
      totalSteps: steps.length,
      steps: 0,
      cleanSteps: 0,
      correct: 0,
      wrong: 1,
      accuracy: 0,
      elapsedMs: 0,
      misses: [61],
    });
    for (let i = 0; i < 401; i++) p.press(63, 20 + i);
    assert.equal(p.missSpots().length, 400);
    assert.equal(p.stats(500).misses.length, 400);
    assert.equal(p.missSpots()[0].pitch, 61);
    assert.equal(p.missSpots()[0].at, steps[0].waitAt);
    p.seek(1);
    assert.deepEqual(p.missSpots(), []);
    assert.deepEqual(p.stats(600).misses, []);
  });

  test('seek：從中間開始練，統計歸零', () => {
    const p = new Practice(buildSteps(song, 'both'), 'both');
    p.press(50, 0);
    p.seek(0.5);
    assert.equal(p.idx, 1);
    assert.equal(p.startStep, 1);
    assert.deepEqual(p.stats(0), { startStep: 1, totalSteps: p.steps.length, steps: 0, cleanSteps: 0, correct: 0, wrong: 0, accuracy: null, elapsedMs: 0, misses: [] });
    p.seek(99);
    assert.equal(p.finished, true);
  });
});

describe('跟樂譜的 splitHands 分左右手', () => {
  test('inHand 是沒給整首音符時的退路，仍切在中央 C', () => {
    assert.equal(HAND_SPLIT, 60);
    assert.equal(inHand(60, 'right'), true);
    assert.equal(inHand(59, 'right'), false);
    assert.equal(inHand(60, 'left'), false);
    assert.equal(inHand(59, 'left'), true);
    assert.equal(inHand(48, 'both'), true);
  });

  test('跨過中央 C 的左手和弦算左手，不是切在 60', () => {
    const notes: Note[] = [];
    for (let bar = 0; bar < 8; bar++) {
      const t = bar * 1.5;
      notes.push(n(43, t), n(79, t));
      for (const k of [0.5, 1]) notes.push(n(59, t + k), n(62, t + k), n(76 + (k === 1 ? 2 : 0), t + k));
    }
    const right = buildSteps(notes, 'right').flatMap((s) => s.pitches);
    const left = buildSteps(notes, 'left').flatMap((s) => s.pitches);
    assert.ok(left.includes(62), 'D4 是左手和弦的音');
    assert.ok(!right.includes(62));
    assert.ok(right.includes(79));
    assert.ok(!left.includes(79));
    assert.equal(inHand(62, 'right'), true, '舊的中央 C 切法會把 D4 放進右手');

    const p = new Practice(buildSteps(notes, 'right'), 'right', notes);
    assert.equal(p.press(62, 0), 'ignored');
    assert.equal(p.press(59, 0), 'ignored');
    assert.equal(p.stats(0).wrong, 0);
    assert.equal(p.press(50, 0), 'wrong', '曲子裡沒有的音算錯');
    assert.equal(p.stats(0).wrong, 1);
  });

  // 前半左手在中央 C 附近、右手在高音，單獨的 C4 跟左手；
  // 後半左手沉下去、右手降到 C4 附近，同一個 C4 改跟右手。
  function bothHands(): Note[] {
    const notes: Note[] = [];
    for (let i = 0; i < 8; i++) {
      const t = i * 0.5;
      notes.push(n(53, t), n(55, t), n(76, t), n(81, t));
    }
    for (let i = 0; i < 4; i++) notes.push(n(60, 4 + i * 0.5));
    for (let i = 0; i < 12; i++) {
      const t = 6 + i * 0.5;
      notes.push(n(36, t), n(62, t));
    }
    for (let i = 0; i < 4; i++) notes.push(n(60, 12 + i * 0.5));
    return notes;
  }

  test('同一個音高兩手都有：不在這一組就算錯；只屬於另一隻手的音不算', () => {
    const notes = bothHands();
    const { treble, bass } = splitHands(notes);
    const pitches = (xs: Note[]) => new Set(xs.map((note) => note.pitch));
    const shared = [...pitches(treble)].filter((p) => pitches(bass).has(p));
    assert.deepEqual(shared, [60]);

    const right = new Practice(buildSteps(notes, 'right'), 'right', notes);
    assert.deepEqual(right.current?.pitches, [76, 81]);
    assert.equal(right.press(60, 0), 'wrong', '兩手都用過的 C4，這一組沒有，算錯');
    assert.equal(right.press(53, 0), 'ignored', '只在左手');
    assert.equal(right.press(36, 0), 'ignored');
    assert.equal(right.press(99, 0), 'wrong', '曲子裡沒有的音');
    assert.equal(right.press(62, 0), 'wrong', '右手晚一點會用到，但不是這一組');
    assert.equal(right.stats(0).wrong, 3);

    right.seek(12);
    assert.deepEqual(right.current?.pitches, [60]);
    assert.equal(right.press(60, 1), 'step', '這時的 C4 是右手的');

    const left = new Practice(buildSteps(notes, 'left'), 'left', notes);
    assert.equal(left.press(76, 0), 'ignored');
    assert.equal(left.press(62, 0), 'ignored', '62 高過中央 C，但只在高音譜');
    left.seek(4);
    assert.deepEqual(left.current?.pitches, [60]);
    assert.equal(inHand(60, 'left'), false, '舊分法會把這個 C4 當右手、直接忽略');
    assert.equal(left.press(60, 2), 'step');
  });

  test('瀑布變淡與顏色看音符物件，不看音高：同一個 C4 可以一手亮、一手淡，左右手顏色也不同', () => {
    const notes = bothHands();
    const { treble, bass } = splitHands(notes);
    const right = new Practice(buildSteps(notes, 'right'), 'right', notes);
    const bass60 = bass.filter((note) => note.pitch === 60);
    const treble60 = treble.filter((note) => note.pitch === 60);
    assert.ok(bass60.length > 0 && treble60.length > 0);
    assert.equal(right.plays(bass60[0]), false);
    assert.equal(right.plays(treble60[0]), true);
    // 顏色（leftHandNotes）和變淡是同一套分法：左手色的音，練右手時一定是淡的那些
    const left = leftHandNotes(notes);
    assert.ok(left.has(bass60[0]) && !left.has(treble60[0]));
    for (const note of notes) assert.equal(left.has(note), !right.plays(note));
    for (const note of bass) assert.equal(right.plays(note), false);
    for (const note of treble) assert.equal(right.plays(note), true);

    const both = new Practice(buildSteps(notes, 'both'), 'both', notes);
    assert.equal(both.plays(bass60[0]), true);
    assert.equal(both.plays(treble60[0]), true);
  });
});
