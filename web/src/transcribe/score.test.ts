import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { buildScore, quantizeNote } from './score.ts';
import { assumedTiming } from './timing.ts';

const note = (pitch: number, start: number, duration: number) => ({ pitch, start, duration, velocity: 0.6 });

describe('buildScore', () => {
  test('固定輸入的輸出不變（抽出 quantizeNote 前後相同）', () => {
    const notes = [
      note(48, 0.02, 0.95),
      note(55, 0.01, 0.97),
      note(72, 0.0, 0.23),
      note(74, 0.26, 0.2),
      note(76, 0.49, 0.7),
      note(60, 1.13, 0.11),
      note(67, 1.5, 1.4),
      note(43, 2.0, 2.1),
    ];
    // 由重構前的 buildScore 產生
    const expected = JSON.parse(
      '[{"index":0,"start":0,"length":16,"num":4,"den":4,"showMeter":true,"treble":[{"start":0,"dur":2,"pitches":[72],"tie":false},{"start":2,"dur":1,"pitches":[74],"tie":false},{"start":3,"dur":1,"pitches":[76],"tie":true},{"start":4,"dur":4,"pitches":[76],"tie":false},{"start":8,"dur":1,"pitches":[60],"tie":false},{"start":9,"dur":1,"pitches":[],"tie":false},{"start":10,"dur":3,"pitches":[67],"tie":true},{"start":13,"dur":1,"pitches":[67],"tie":true},{"start":14,"dur":2,"pitches":[67],"tie":true}],"bass":[{"start":0,"dur":6,"pitches":[48,55],"tie":false},{"start":6,"dur":3,"pitches":[],"tie":false},{"start":9,"dur":1,"pitches":[],"tie":false},{"start":10,"dur":3,"pitches":[],"tie":false},{"start":13,"dur":1,"pitches":[43],"tie":true},{"start":14,"dur":2,"pitches":[43],"tie":true}]},{"index":1,"start":16,"length":16,"num":4,"den":4,"showMeter":false,"treble":[{"start":16,"dur":4,"pitches":[67],"tie":false},{"start":20,"dur":12,"pitches":[],"tie":false}],"bass":[{"start":16,"dur":12,"pitches":[43],"tie":false},{"start":28,"dur":4,"pitches":[],"tie":false}]}]',
    );
    assert.deepEqual(JSON.parse(JSON.stringify(buildScore(notes, assumedTiming(100)))), expected);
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
