import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSteps, Practice } from '@arpeglow/midi-core/practice'; // pragma: allowlist secret
import { RhythmPractice } from '@arpeglow/midi-core/rhythm'; // pragma: allowlist secret
import type { Note } from './engine';
import {
  BURST_MS,
  DIGIT_MIN,
  HIT_AT,
  JudgeTracker,
  LANE_GUTTER_NARROW,
  LANE_PAD_BOTTOM,
  LANE_PAD_TOP,
  badgeX,
  burstProgress,
  chordMarks,
  digitHalf,
  fitDigits,
  formatDelta,
  hitLineX,
  judgeAlpha,
  judgeEm,
  judgeLabel,
  judgementsOf,
  laneRows,
  laneSpeed,
  lastAtOrBefore,
  mapSteps,
  sayGroup,
  typicalGap,
} from './tabLaneGame';

const note = (pitch: number, start: number, duration = 0.4): Note => ({ pitch, start, duration, velocity: 80 }) as Note;

test('判定字與時間差', () => {
  assert.deepEqual(['onTime', 'early', 'late', 'missed', 'wrong'].map(judgeLabel), ['準', '早', '晚', '漏掉', '錯音']);
  // 漢字不用量：兩個字就是 2 em，字級跟以前一樣
  assert.equal(judgeEm(() => 9), 2);
  // 等待模式彈完一組不寫字（彈對才會往下走）
  assert.equal(judgeLabel('hit'), '');
  assert.equal(formatDelta(12.4), '+12 ms');
  assert.equal(formatDelta(-8), '−8 ms');
  assert.equal(formatDelta(0.2), '±0 ms');
  assert.equal(formatDelta(null), '');
});

test('mapSteps：和弦的音都屬於同一組，另一隻手的不算', () => {
  const notes = [note(60, 0), note(64, 0.01), note(67, 0.02), note(62, 1), note(40, 1)];
  const steps = buildSteps(notes, 'both');
  const { stepOf, notesOf } = mapSteps(notes, steps, (n) => n.pitch !== 40);
  assert.equal(notesOf[0].length, 3);
  assert.equal(stepOf.get(notes[3]), 1);
  assert.equal(stepOf.has(notes[4]), false);
});

test('chordMarks：三音以上認得出的和弦才標，連續一樣的只標一次', () => {
  const marks = chordMarks([
    { start: 0, pitches: [48, 52, 55] },
    { start: 1, pitches: [48, 52, 55, 60] },
    { start: 2, pitches: [53, 57, 60] },
    { start: 3, pitches: [60] },
    { start: 4, pitches: [43, 47, 50] },
  ]);
  assert.deepEqual(marks, [
    { time: 0, name: 'C' },
    { time: 2, name: 'F' },
    { time: 4, name: 'G' },
  ]);
  // 旋律：一個都不標
  assert.deepEqual(chordMarks([{ start: 0, pitches: [60] }, { start: 1, pitches: [62] }]), []);
});

test('judgementsOf：節奏模式讀 recent，等待模式彈完一組算一個 hit', () => {
  const notes = [note(60, 0), note(62, 1), note(64, 2)];
  const rp = new RhythmPractice(buildSteps(notes, 'both'), 'both', notes);
  rp.play(60, 0.01);
  rp.poll(2); // 第 2 組（1 秒）過了配對範圍：漏掉
  const js = judgementsOf(rp, true);
  assert.deepEqual(
    js.map((j) => j.verdict),
    ['onTime', 'missed'],
  );

  const wp = new Practice(buildSteps(notes, 'both'), 'both', notes);
  wp.press(61, 0); // 錯音
  wp.release(61);
  wp.press(60, 10);
  wp.release(60);
  const wj = judgementsOf(wp, false);
  assert.equal(wj.length, 1);
  assert.equal(wj[0].verdict, 'hit');
  assert.equal(wj[0].wrong, true);
});

test('JudgeTracker：第一次看到不放特效，數量變少只重新記', () => {
  const t = new JudgeTracker();
  const a = { index: 0, time: 0, verdict: 'onTime' };
  const b = { index: 1, time: 1, verdict: 'late' };
  const src = {};
  assert.deepEqual(t.update(src, [a]), []);
  assert.deepEqual(t.update(src, [a, b]), [b]);
  assert.deepEqual(t.update(src, []), []);
  assert.deepEqual(t.update(src, [a]), [a]);
  assert.deepEqual(t.update({}, [a, b]), []);
});

test('特效的淡出', () => {
  assert.equal(judgeAlpha(0), 1);
  assert.equal(judgeAlpha(5000), 0);
  assert.ok(judgeAlpha(1050) > 0 && judgeAlpha(1050) < 1);
  assert.equal(burstProgress(0), 0);
  assert.equal(burstProgress(BURST_MS + 1), null);
});

test('判定線：寬的跑道照比例，窄的（手機）讓開弦號欄和判定字；光軌用同一個算法', () => {
  const guitar = laneRows(400, 6).digit;
  assert.equal(hitLineX(1280, guitar), Math.round(1280 * HIT_AT));
  // 手機寬：照比例會壓到弦號欄和判定字，往右推
  const narrow = hitLineX(317, laneRows(260, 6).digit);
  assert.ok(narrow > 317 * HIT_AT && narrow >= LANE_GUTTER_NARROW + 56);
  // 同樣高度，烏克麗麗的字比較大，判定線也比較右邊
  assert.ok(hitLineX(317, laneRows(224, 4).digit) > hitLineX(317, laneRows(224, 6).digit));
});

test('laneRows：弦把高度分完，字高小於弦距，再矮也有最小的字', () => {
  for (const rows of [4, 6]) {
    for (const h of [120, 260, 430, 800]) {
      const r = laneRows(h, rows);
      assert.ok(Math.abs(r.gap * rows + LANE_PAD_TOP + LANE_PAD_BOTTOM - h) < 1e-6);
      assert.equal(r.top, LANE_PAD_TOP + r.gap / 2);
      assert.ok(r.digit <= r.gap || r.digit === DIGIT_MIN);
    }
  }
  assert.ok(laneRows(430, 4).digit > laneRows(430, 6).digit);
  assert.equal(laneRows(60, 6).digit, DIGIT_MIN);
});

test('fitDigits：同一根弦上相鄰的品數（含兩位數、手指小圓）不重疊，擠的時候縮小、收掉小圓', () => {
  const notes = Array.from({ length: 40 }, (_, i) => ({ start: i * 0.125, string: i % 2, fret: i % 3 ? 12 : 5, finger: 1 + (i % 4) }));
  for (const pps of [90, 200, 400, 900]) {
    const fit = fitDigits(notes, pps, 70);
    notes.forEach((n, i) => {
      const j = fit.next[i];
      assert.ok(fit.size[i] >= DIGIT_MIN && fit.size[i] <= 70);
      if (j < 0 || fit.size[i] === DIGIT_MIN || fit.size[j] === DIGIT_MIN) return;
      assert.equal(notes[j].string, n.string);
      const right = n.start * pps + fit.size[i] * (fit.badge[i] ? badgeX(n.fret) + 0.26 : digitHalf(n.fret));
      assert.ok(right <= notes[j].start * pps - fit.size[j] * digitHalf(notes[j].fret) + 0.01, `pps ${pps} 第 ${i} 個`);
    });
  }
  assert.equal(fitDigits(notes, 90, 70).badge.some((b) => b === 1), false);
  // 空弦沒有手指；關掉手指就全部沒有
  assert.deepEqual([...fitDigits([{ start: 0, string: 0, fret: 0, finger: 0 }], 200, 60).badge], [0]);
  assert.deepEqual([...fitDigits([{ start: 0, string: 0, fret: 3, finger: 2 }], 200, 60, false).badge], [0]);
  assert.equal(fitDigits([], 200, 60).size.length, 0);
});

test('typicalGap、laneSpeed：快的歌捲得比較快，但前面至少看得到 1.4 秒', () => {
  assert.equal(typicalGap([]), 0.5);
  assert.equal(typicalGap([0, 0, 0.01, 0.5, 1, 1.5]), 0.5);
  const slow = laneSpeed(1, 1200, 280, 60);
  const fast = laneSpeed(0.25, 1200, 280, 60);
  assert.ok(fast > slow);
  assert.ok((1200 - 280) / laneSpeed(0.05, 1200, 280, 60) >= 1.4 - 1e-9);
  assert.ok(laneSpeed(10, 1200, 280, 60) >= 90);
});

test('lastAtOrBefore：二分找最後一個不比 t 晚的', () => {
  assert.equal(lastAtOrBefore([], 1), -1);
  assert.equal(lastAtOrBefore([1, 2, 2, 3], 0.5), -1);
  assert.equal(lastAtOrBefore([1, 2, 2, 3], 2), 2);
  assert.equal(lastAtOrBefore([1, 2, 2, 3], 9), 3);
});

test('sayGroup：弦從最細的數起，空弦、單音、和弦、多根弦', () => {
  assert.deepEqual(sayGroup([], 6, null), { pos: '', finger: '' });
  assert.deepEqual(sayGroup([{ string: 5, fret: 1, finger: 1 }], 6, null), { pos: '1 弦 1 格', finger: '食指' });
  assert.deepEqual(sayGroup([{ string: 0, fret: 0 }], 4, null), { pos: '4 弦空弦', finger: '' });
  assert.deepEqual(sayGroup([{ string: 1, fret: 3 }, { string: 4, fret: 1 }], 6, 'C'), { pos: 'C 和弦', finger: '' });
  assert.deepEqual(sayGroup([{ string: 1, fret: 3 }, { string: 4, fret: 1 }], 6, null), { pos: '2 弦 1 格、5 弦 3 格', finger: '' });
});
