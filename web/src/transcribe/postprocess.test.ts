import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { frameToTime, N_PITCHES, toFrameNotes, type Activations, type PostParams } from './postprocess.ts';

const SR = 22050;
const HOP = 256;

describe('frameToTime', () => {
  test('第 0 個 frame 為 0 秒', () => assert.equal(frameToTime(0), 0));
  test('第一個 2 秒視窗內是單純的 frame × hop / sampleRate', () => {
    for (const f of [1, 86, 171]) assert.equal(frameToTime(f), (f * HOP) / SR);
  });
  test('每跨過一個 2 秒視窗（172 frame）扣掉固定的視窗校正', () => {
    // 與 @spotify/basic-pitch 相同的校正量（含原作者的 0.0018）
    const windowOffset = (HOP / SR) * (172 - (SR * 2 - HOP) / HOP) + 0.0018;
    assert.ok(Math.abs(frameToTime(172) - ((172 * HOP) / SR - windowOffset)) < 1e-12);
    assert.ok(Math.abs(frameToTime(400) - ((400 * HOP) / SR - 2 * windowOffset)) < 1e-12);
  });
  test('隨 frame 遞增', () => {
    for (let f = 1; f < 1000; f++) assert.ok(frameToTime(f) > frameToTime(f - 1), String(f));
  });
});

/** 建立 nFrames × 88 的空白 activations，再用 set 填值 */
function makeActs(nFrames: number) {
  const a: Activations = {
    frames: new Float32Array(nFrames * N_PITCHES),
    onsets: new Float32Array(nFrames * N_PITCHES),
    nFrames,
  };
  const fill = (arr: Float32Array, pitchIdx: number, from: number, to: number, v: number) => {
    for (let t = from; t < to; t++) arr[t * N_PITCHES + pitchIdx] = v;
  };
  return {
    a,
    frame: (pitchIdx: number, from: number, to: number, v: number) => fill(a.frames, pitchIdx, from, to, v),
    onset: (pitchIdx: number, t: number, v: number) => fill(a.onsets, pitchIdx, t, t + 1, v),
  };
}

const params = (over: Partial<PostParams> = {}): PostParams => ({
  onsetThreshold: 0.7,
  frameThreshold: 0.3,
  minNoteFrames: 3,
  melodiaTrick: false,
  ...over,
});

const C4 = 60 - 21; // MIDI 60 在 88 鍵矩陣中的索引

describe('toFrameNotes', () => {
  test('沒有 frame 時回傳空陣列', () => {
    assert.deepEqual(toFrameNotes(makeActs(0).a, params()), []);
    assert.deepEqual(toFrameNotes(makeActs(0).a, params({ melodiaTrick: true })), []);
  });

  test('全部為 0 時沒有音符', () => {
    assert.deepEqual(toFrameNotes(makeActs(30).a, params({ melodiaTrick: true })), []);
  });

  test('有起音的單音：起點、長度、音高、平均能量', () => {
    const { a, frame, onset } = makeActs(30);
    onset(C4, 2, 0.875);
    frame(C4, 2, 12, 0.75);
    assert.deepEqual(toFrameNotes(a, params()), [{ startFrame: 2, durationFrames: 10, pitchMidi: 60, amplitude: 0.75 }]);
  });

  test('長度剛好等於 minNoteFrames 時捨棄，多 1 frame 才保留', () => {
    const { a, frame, onset } = makeActs(30);
    onset(C4, 2, 0.875);
    frame(C4, 2, 12, 0.75); // 長度 10
    assert.equal(toFrameNotes(a, params({ minNoteFrames: 10 })).length, 0);
    assert.equal(toFrameNotes(a, params({ minNoteFrames: 9 })).length, 1);
  });

  test('起音低於門檻時不成立', () => {
    const { a, frame, onset } = makeActs(30);
    onset(C4, 2, 0.5);
    frame(C4, 2, 12, 0.5);
    assert.deepEqual(toFrameNotes(a, params()), []);
  });

  test('兩個不同時間的音都抓得到', () => {
    const { a, frame, onset } = makeActs(60);
    onset(C4, 2, 0.875);
    frame(C4, 2, 10, 0.75);
    onset(C4 + 7, 30, 0.875);
    frame(C4 + 7, 30, 40, 0.75);
    const notes = toFrameNotes(a, params()).sort((x, y) => x.startFrame - y.startFrame);
    assert.deepEqual(
      notes.map((n) => [n.startFrame, n.durationFrames, n.pitchMidi]),
      [
        [2, 8, 60],
        [30, 10, 67],
      ],
    );
  });

  test('melodia trick：沒有起音、只有持續能量的音只在開啟時補抓', () => {
    const { a, frame } = makeActs(30);
    frame(50, 10, 21, 0.5);
    assert.deepEqual(toFrameNotes(a, params({ melodiaTrick: false })), []);
    const notes = toFrameNotes(a, params({ melodiaTrick: true }));
    assert.equal(notes.length, 1);
    assert.equal(notes[0].pitchMidi, 50 + 21);
    assert.equal(notes[0].startFrame, 10);
    assert.equal(notes[0].amplitude, 0.5);
    assert.ok(notes[0].durationFrames >= 9 && notes[0].durationFrames <= 11, String(notes[0].durationFrames));
  });

  test('已成立的音會吃掉相鄰半音的能量，melodia 不會再抓成另一個音', () => {
    const { a, frame, onset } = makeActs(30);
    onset(C4, 2, 0.875);
    frame(C4, 2, 12, 0.75);
    frame(C4 + 1, 2, 12, 0.5); // 相鄰半音的殘響
    const notes = toFrameNotes(a, params({ melodiaTrick: true }));
    assert.deepEqual(
      notes.map((n) => n.pitchMidi),
      [60],
    );
  });

  test('不修改輸入的 activations', () => {
    const { a, frame, onset } = makeActs(30);
    onset(C4, 2, 0.875);
    frame(C4, 2, 12, 0.75);
    frame(50, 15, 25, 0.5);
    const framesBefore = a.frames.slice();
    const onsetsBefore = a.onsets.slice();
    toFrameNotes(a, params({ melodiaTrick: true }));
    assert.deepEqual(a.frames, framesBefore);
    assert.deepEqual(a.onsets, onsetsBefore);
  });
});
