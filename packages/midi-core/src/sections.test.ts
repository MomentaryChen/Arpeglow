import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Note } from './note.ts';
import { assumedTiming, type Timing } from './timing.ts';
import {
  barStarts,
  MAX_SECTIONS,
  mergeEmptySections,
  sectionIndexAt,
  sectionsByBars,
  sectionsByGaps,
  sectionSignature,
  songSections,
} from './sections.ts';

const n = (start: number, pitch = 60, duration = 0.2): Note => ({ pitch, start, duration, velocity: 0.7 });
/** 檔案裡寫了速度與拍號的拍子資訊 */
const fileTiming = (bpm: number, meters: Timing['meters'] = [{ beat: 0, num: 4, den: 4 }]): Timing => ({
  tempos: [{ beat: 0, sec: 0, bpm }],
  meters,
  fifths: 0,
  assumed: false,
});

describe('barStarts', () => {
  test('4/4、120 BPM：每小節 2 秒，到曲子結尾為止', () => {
    assert.deepEqual(barStarts(fileTiming(120), 9), [0, 2, 4, 6, 8]);
  });

  test('拍號中途改成 3/4：從改的那一拍重新數', () => {
    // 第 8 拍（4 秒）改成 3/4，每小節 1.5 秒
    const t = fileTiming(120, [
      { beat: 0, num: 4, den: 4 },
      { beat: 8, num: 3, den: 4 },
    ]);
    assert.deepEqual(barStarts(t, 8), [0, 2, 4, 5.5, 7]);
  });

  test('6/8：一小節 3 拍（四分音符）', () => {
    assert.deepEqual(barStarts(fileTiming(60, [{ beat: 0, num: 6, den: 8 }]), 7), [0, 3, 6]);
  });

  test('速度中途改了照速度換算', () => {
    const t: Timing = { ...fileTiming(120), tempos: [{ beat: 0, sec: 0, bpm: 120 }, { beat: 4, sec: 2, bpm: 60 }] };
    assert.deepEqual(barStarts(t, 10), [0, 2, 6]);
  });
});

describe('sectionsByBars', () => {
  test('每 4 小節一段，最後一段到結尾', () => {
    // 10 小節（20 秒）：1–4、5–8、9–10（2 小節，剛好一半，留著）
    const s = sectionsByBars(fileTiming(120), 20);
    assert.deepEqual(
      s.map((x) => [x.start, x.end, x.bars]),
      [
        [0, 8, [1, 4]],
        [8, 16, [5, 8]],
        [16, 20, [9, 10]],
      ],
    );
  });

  test('最後一段不到一半的小節數：併到前一段', () => {
    // 9 小節：最後一段只有 1 小節
    const s = sectionsByBars(fileTiming(120), 18);
    assert.deepEqual(
      s.map((x) => [x.start, x.end, x.bars]),
      [
        [0, 8, [1, 4]],
        [8, 18, [5, 9]],
      ],
    );
  });

  test('很長的曲子不會切得太碎', () => {
    const s = sectionsByBars(fileTiming(240), 1000);
    assert.ok(s.length <= MAX_SECTIONS, String(s.length));
    assert.equal(s[0].start, 0);
    assert.equal(s[s.length - 1].end, 1000);
  });
});

describe('sectionsByGaps', () => {
  test('短曲子只有一段', () => {
    assert.deepEqual(sectionsByGaps([n(0), n(1), n(2)], 3), [{ index: 0, start: 0, end: 3 }]);
  });

  test('在 4–14 秒之間挑空隙最大的地方斷，斷點在音頭前面一點', () => {
    // 每 0.5 秒一個音，第 9 秒前空了 1 秒（8 秒那個音沒有）、第 21 秒前也空了 1 秒
    const notes: Note[] = [];
    for (let t = 0; t < 30; t += 0.5) if (t !== 8.5 && t !== 20.5) notes.push(n(t));
    const s = sectionsByGaps(notes, 30);
    assert.deepEqual(
      s.map((x) => [x.start, x.end]),
      [
        [0, 8.8],
        [8.8, 20.8],
        [20.8, 30],
      ],
    );
  });

  test('空隙一樣大：挑最接近 8 秒的', () => {
    const notes: Note[] = [];
    for (let t = 0; t < 20; t += 1) notes.push(n(t));
    const s = sectionsByGaps(notes, 20);
    assert.equal(s[1].start, 7.8);
  });

  test('結尾剩下太短不再切', () => {
    const notes: Note[] = [];
    for (let t = 0; t < 15; t += 1) notes.push(n(t));
    const s = sectionsByGaps(notes, 15);
    assert.ok(s.every((x) => x.end - x.start >= 2), JSON.stringify(s));
  });
});

describe('mergeEmptySections / songSections', () => {
  test('沒有音頭的段併到下一段；最後的空白併到前一段', () => {
    const merged = mergeEmptySections(
      [
        { index: 0, start: 0, end: 8, bars: [1, 4] },
        { index: 1, start: 8, end: 16, bars: [5, 8] },
        { index: 2, start: 16, end: 24, bars: [9, 12] },
        { index: 3, start: 24, end: 30, bars: [13, 15] },
      ],
      [n(10), n(20)],
    );
    assert.deepEqual(
      merged.map((x) => [x.index, x.start, x.end, x.bars]),
      [
        [0, 0, 16, [1, 8]],
        [1, 16, 30, [9, 15]],
      ],
    );
  });

  test('有拍子資訊照小節，沒有（假設的）照空隙', () => {
    const notes = Array.from({ length: 40 }, (_, i) => n(i * 0.5));
    assert.equal(songSections(notes, 20, fileTiming(120)).length, 3);
    assert.equal(songSections(notes, 20, assumedTiming(120)).every((s) => s.bars === undefined), true);
    assert.equal(songSections(notes, 20, null)[0].start, 0);
    assert.deepEqual(songSections([], 0, null), []);
  });

  test('首尾相接，從 0 到結尾', () => {
    const notes = Array.from({ length: 200 }, (_, i) => n(i * 0.37 + (i % 7 === 0 ? 0.4 : 0)));
    for (const s of [songSections(notes, 80, null), songSections(notes, 80, fileTiming(100))]) {
      assert.equal(s[0].start, 0);
      assert.equal(s[s.length - 1].end, 80);
      for (let i = 1; i < s.length; i++) assert.equal(s[i].start, s[i - 1].end);
      s.forEach((x, i) => assert.equal(x.index, i));
    }
  });
});

describe('sectionIndexAt / sectionSignature', () => {
  const s = sectionsByBars(fileTiming(120), 20);
  test('落在哪一段；剛好在小節線上（含浮點誤差）算後一段', () => {
    assert.equal(sectionIndexAt(s, 0), 0);
    assert.equal(sectionIndexAt(s, 7.99), 0);
    assert.equal(sectionIndexAt(s, 8 - 1e-9), 1);
    assert.equal(sectionIndexAt(s, 19), 2);
    assert.equal(sectionIndexAt([], 1), -1);
  });

  test('簽名跟著段落變', () => {
    assert.equal(sectionSignature(s), '0.00,8.00,16.00|20.00');
    assert.notEqual(sectionSignature(sectionsByBars(fileTiming(100), 20)), sectionSignature(s));
  });
});
