import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSteps, Practice } from '@arpeglow/midi-core/practice'; // pragma: allowlist secret
import { RhythmPractice } from '@arpeglow/midi-core/rhythm'; // pragma: allowlist secret
import type { Note } from './engine';
import {
  BURST_MS,
  burstProgress,
  chordMarks,
  FINGER_TONES,
  fingerTone,
  formatDelta,
  HIT_AT,
  hitLineX,
  judgeAlpha,
  judgeLabel,
  judgementsOf,
  JudgeTracker,
  laneRingR,
  LANE_GUTTER,
  mapSteps,
} from './tabLaneGame';

const note = (pitch: number, start: number, duration = 0.4): Note => ({ pitch, start, duration, velocity: 80 }) as Note;

/** WCAG 相對亮度與對比 */
function contrast(a: string, b: string) {
  const lum = (h: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

test('手指色：深淺色的字在球上對比都 ≥ 4.5:1，空弦是空心', () => {
  for (const theme of ['dark', 'light'] as const) {
    for (const t of FINGER_TONES[theme].slice(1)) assert.ok(contrast(t.fill, t.text) >= 4.5, `${theme} ${t.fill}`);
  }
  // 淺色的球對淺色背景也要分得出來
  for (const t of FINGER_TONES.light) assert.ok(contrast(t.fill, '#f6f7fb') >= 4.5, t.fill);
  assert.deepEqual(fingerTone('dark', 0, 0).open, true);
  assert.equal(fingerTone('dark', 3, 2).tone.fill, '#6d92ff');
  assert.equal(fingerTone('light', 5, 4).tone.fill, '#d02a5c');
  // 推算不出手指：用食指色
  assert.equal(fingerTone('dark', 2, 0).tone.fill, '#2ee4ff');
});

test('判定字與時間差', () => {
  assert.deepEqual(['onTime', 'early', 'late', 'missed', 'wrong'].map(judgeLabel), ['準', '早', '晚', '漏掉', '錯音']);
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

test('判定線：寬的跑道在 18%，窄的（手機）讓開弦號欄和目標圈；光軌用同一個算法', () => {
  // 1280 寬、300 高的吉他跑道：目標圈 28（上限），18% = 230
  const wide = laneRingR(300 - 36, 6);
  assert.equal(wide, Math.max(11, Math.min(28, ((300 - 36 - 42) / 6) * 0.46)));
  assert.equal(hitLineX(1280, wide), Math.round(1280 * HIT_AT));
  // 390 寬的手機（跑道約 317 px）：18% 只有 57，被弦號欄和目標圈推到右邊
  const narrow = laneRingR(260 - 36, 6);
  assert.equal(hitLineX(317, narrow), Math.round(LANE_GUTTER + narrow + 16));
  assert.ok(hitLineX(317, narrow) - 317 * HIT_AT > 15);
  // 同樣高度，烏克麗麗只有 4 根弦，每一列比較高，目標圈比較大，判定線也比較右邊
  assert.ok(laneRingR(224, 4) > laneRingR(224, 6));
  assert.ok(hitLineX(317, laneRingR(224, 4)) > hitLineX(317, laneRingR(224, 6)));
  // 很矮也不會小於 11
  assert.equal(laneRingR(60, 6), 11);
});
