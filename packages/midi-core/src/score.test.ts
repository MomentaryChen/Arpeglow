import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Note } from './note.ts';
import { buildScore, quantizeNote, splitHands, staffStep, vexKey } from './score.ts';
import { assumedTiming } from './timing.ts';

const note6 = (pitch: number, start: number, duration: number) => ({ pitch, start, duration, velocity: 0.6 });

describe('buildScore', () => {
  test('固定輸入的輸出不變（抽出 quantizeNote 前後相同）', () => {
    const notes = [
      note6(48, 0.02, 0.95),
      note6(55, 0.01, 0.97),
      note6(72, 0.0, 0.23),
      note6(74, 0.26, 0.2),
      note6(76, 0.49, 0.7),
      note6(60, 1.13, 0.11),
      note6(67, 1.5, 1.4),
      note6(43, 2.0, 2.1),
    ];
    // 由抽出 quantizeNote 前的 buildScore 產生；之後唯一的改變是分手：1.13 秒的中央 C（60）離左手（55）近、
    // 離右手（76）遠，splitHands 把它放到低音譜（原本固定切在中央 C，放在高音譜）。量化結果沒有變
    const expected = JSON.parse(
      '[{"index":0,"start":0,"length":16,"num":4,"den":4,"showMeter":true,"treble":[{"start":0,"dur":2,"pitches":[72],"tie":false},{"start":2,"dur":1,"pitches":[74],"tie":false},{"start":3,"dur":1,"pitches":[76],"tie":true},{"start":4,"dur":4,"pitches":[76],"tie":false},{"start":8,"dur":2,"pitches":[],"tie":false},{"start":10,"dur":3,"pitches":[67],"tie":true},{"start":13,"dur":1,"pitches":[67],"tie":true},{"start":14,"dur":2,"pitches":[67],"tie":true}],"bass":[{"start":0,"dur":6,"pitches":[48,55],"tie":false},{"start":6,"dur":2,"pitches":[],"tie":false},{"start":8,"dur":1,"pitches":[60],"tie":false},{"start":9,"dur":1,"pitches":[],"tie":false},{"start":10,"dur":3,"pitches":[],"tie":false},{"start":13,"dur":1,"pitches":[43],"tie":true},{"start":14,"dur":2,"pitches":[43],"tie":true}]},{"index":1,"start":16,"length":16,"num":4,"den":4,"showMeter":false,"treble":[{"start":16,"dur":4,"pitches":[67],"tie":false},{"start":20,"dur":12,"pitches":[],"tie":false}],"bass":[{"start":16,"dur":12,"pitches":[43],"tie":false},{"start":28,"dur":4,"pitches":[],"tie":false}]}]',
    );
    assert.deepEqual(JSON.parse(JSON.stringify(buildScore(notes, assumedTiming(100)))), expected);
  });
  test('oneStaff：全部放在高音譜，低音譜每小節只有整小節休止符', () => {
    const notes = [note6(40, 0, 0.5), note6(52, 0, 0.5), note6(76, 0.5, 0.5), note6(45, 2.4, 0.5)];
    const measures = buildScore(notes, assumedTiming(100), { oneStaff: true });
    // 被連結線拆開的音會出現兩次，只看有哪些音
    const pitches = new Set(measures.flatMap((m) => m.treble.flatMap((e) => e.pitches)));
    assert.deepEqual([...pitches], [40, 52, 76, 45]);
    for (const m of measures) assert.deepEqual(m.bass.map((e) => e.wholeRest), [true]);
  });
});

describe('quantizeNote', () => {
  const t = assumedTiming(120); // 十六分音符 = 0.125 秒
  test('開始點取最近的十六分音符', () => {
    assert.deepEqual(quantizeNote({ start: 0.13, duration: 0.1 }, t), { start: 1, end: 2 });
    assert.deepEqual(quantizeNote({ start: 0.19, duration: 0.1 }, t), { start: 2, end: 2 + 1 });
  });
  test('八分音符以上的長度，結束點對齊到八分音符', () => {
    // 0 → 0.46 秒 = 3.68 q → 對齊到 4
    assert.deepEqual(quantizeNote({ start: 0, duration: 0.46 }, t), { start: 0, end: 4 });
  });
  test('長度至少一個十六分音符', () => {
    assert.deepEqual(quantizeNote({ start: 0.5, duration: 0.01 }, t), { start: 4, end: 5 });
  });
});

describe('vexKey：依調號決定音名', () => {
  test('C 大調的自然音', () => assert.deepEqual([60, 62, 64, 65, 67, 69, 71, 72].map((p) => vexKey(p, 0)), ['c/4', 'd/4', 'e/4', 'f/4', 'g/4', 'a/4', 'b/4', 'c/5']));
  test('C 大調的變化音：#1、b3、#4、#5、b7', () => assert.deepEqual([61, 63, 66, 68, 70].map((p) => vexKey(p, 0)), ['c#/4', 'eb/4', 'f#/4', 'g#/4', 'bb/4']));
  test('降 E 大調用降記號', () => assert.deepEqual([63, 68, 70].map((p) => vexKey(p, -3)), ['eb/4', 'ab/4', 'bb/4']));
  test('F 大調裡 D 小調的導音寫成升 C', () => assert.equal(vexKey(61, -1), 'c#/4'));
  test('升 F 大調的 E# 在 F 的位置、八度不變', () => assert.equal(vexKey(65, 6), 'e#/4'));
  test('降 G 大調的 Cb 屬於上一個八度的 C', () => assert.equal(vexKey(71, -6), 'cb/5'));
  test('譜表高度：C4 = 28，B#3（= C4）在 B3 的位置', () => {
    assert.equal(staffStep(60, 0), 28);
    assert.equal(staffStep(60, 7), 27);
  });
});

const note = (pitch: number, start: number, duration = 0.5): Note => ({ pitch, start, duration, velocity: 0.7 });

describe('splitHands：分左右手', () => {
  test('跨過中央 C 的左手和弦留在低音譜', () => {
    const notes: Note[] = [];
    for (let bar = 0; bar < 8; bar++) {
      const t = bar * 1.5;
      notes.push(note(43, t), note(79, t, 0.5)); // 低音 + 旋律
      for (const k of [0.5, 1]) notes.push(note(59, t + k), note(62, t + k), note(76 + (k === 1 ? 2 : 0), t + k)); // 和弦跨過中央 C
    }
    const { treble, bass } = splitHands(notes);
    assert.ok(bass.some((n) => n.pitch === 62), 'D4 是左手和弦的一部分');
    assert.ok(treble.every((n) => n.pitch >= 76), `高音譜只有旋律：${treble.map((n) => n.pitch)}`);
  });
  test('和弦的音不是剛好同時開始（轉譜結果）也分得對', () => {
    const jitter = [0.012, -0.008, 0.017, -0.015, 0.004];
    const notes: Note[] = [];
    for (let bar = 0; bar < 8; bar++) {
      const t = bar * 1.5;
      // 高音先出現、低音晚一點：組內的順序和音高相反
      notes.push(note(79, t), note(43, t + 0.02));
      for (const k of [0.5, 1]) notes.push(note(76, t + k + jitter[bar % 5]), note(62, t + k + 0.01), note(59, t + k + 0.025));
    }
    notes.sort((a, b) => a.start - b.start);
    const { treble, bass } = splitHands(notes);
    assert.deepEqual([...new Set(treble.map((n) => n.pitch))].sort(), [76, 79]);
    assert.deepEqual([...new Set(bass.map((n) => n.pitch))].sort(), [43, 59, 62]);
  });
  test('只有旋律、在中央 C 附近時不會掉到低音譜', () => {
    const mel = [67, 65, 64, 62, 60, 62, 64, 65, 67, 69, 67, 64];
    const { bass } = splitHands(mel.map((p, i) => note(p, i * 0.5)));
    assert.equal(bass.length, 0);
  });
  test('一組裡低的音給左手、高的給右手（不交叉）', () => {
    const { treble, bass } = splitHands([note(36, 0), note(48, 0), note(72, 0), note(76, 0)]);
    assert.deepEqual(bass.map((n) => n.pitch), [36, 48]);
    assert.deepEqual(treble.map((n) => n.pitch), [72, 76]);
  });
});
