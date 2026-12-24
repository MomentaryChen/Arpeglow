import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { seededRng } from './drillQuiz.ts';
import { RhythmPractice } from './rhythm.ts';
import { DURATIONS } from './score.ts';
import { patternKey, strumTapPattern, summarizeTaps, TAP_LEVELS, TAP_PITCH, TAP_REPEATS, TAP_ROUNDS, tapAdvice, tapLengthSec, tapPatterns, tapSteps, type TapInstrument } from './tapDrill.ts';

const INSTRUMENTS: TapInstrument[] = ['piano', 'guitar', 'ukulele'];

describe('節奏型', () => {
  it('同一個種子出一樣的題；每一題長度對、第一下在第一拍、前後不重複', () => {
    for (const inst of INSTRUMENTS) {
      for (const l of TAP_LEVELS[inst]) {
        for (let seed = 0; seed < 25; seed++) {
          const list = tapPatterns(inst, l, seededRng(seed));
          assert.deepEqual(list, tapPatterns(inst, l, seededRng(seed)));
          assert.equal(list.length, TAP_ROUNDS);
          list.forEach((p, i) => {
            assert.equal(p.hits[0].q, 0, `${inst} ${l.id}`);
            assert.ok(p.hits.length >= 2);
            if (i) assert.notEqual(patternKey(p), patternKey(list[i - 1]));
            if (inst === 'piano') {
              assert.equal(p.figures.reduce((a, f) => a + f.dur, 0), 32);
              for (const f of p.figures) {
                assert.ok(DURATIONS[f.dur], `寫不出來的長度 ${f.dur}`);
                assert.equal(Math.floor(f.q / 16), Math.floor((f.q + f.dur - 1) / 16), '跨小節');
              }
            } else {
              assert.equal(p.strokes.length, 4 * p.perBeat);
              // 手一直上下擺：拍點那一側一定往下（或切音），另一側往上
              p.strokes.forEach((s, k) => s !== '-' && assert.equal(s === 'U', p.perBeat > 1 && k % 2 === 1));
            }
          });
        }
      }
    }
  });
  it('每一級都有它要練的東西', () => {
    const all = (inst: TapInstrument, id: string) => tapPatterns(inst, TAP_LEVELS[inst].find((l) => l.id === id)!, seededRng(5));
    for (const p of all('piano', 'rests')) assert.ok(p.figures.some((f) => f.rest));
    for (const p of all('piano', 'sixteenths')) assert.ok(p.figures.some((f) => f.dur === 1));
    for (const p of all('guitar', 'syncopation')) assert.match(patternKey(p), /-U/);
    for (const p of all('ukulele', 'chuck')) assert.match(patternKey(p), /^..X.*/);
  });
  it('刷法：D-DU-UDU', () => {
    const p = strumTapPattern('D-DU-UDU', 2);
    assert.deepEqual(p.hits.map((h) => h.q), [0, 4, 6, 10, 12, 14]);
    assert.deepEqual(p.hits.map((h) => h.stroke).join(''), 'DDUUDU');
  });
  it('一輪大約兩分鐘（拍的時間加預備拍 70–130 秒）', () => {
    for (const inst of INSTRUMENTS) {
      for (const l of TAP_LEVELS[inst]) {
        const p = tapPatterns(inst, l, seededRng(1))[0];
        const sec = TAP_ROUNDS * (tapLengthSec(p, l.bpm, TAP_REPEATS[inst]) + (4 * 60) / l.bpm);
        assert.ok(sec >= 70 && sec <= 130, `${inst} ${l.id}: ${sec}`);
      }
    }
  });
});

describe('判定與分數', () => {
  const run = (offsets: (number | null)[], extra: number[] = []) => {
    const steps = tapSteps(strumTapPattern('DDDD', 1), 60, 1);
    assert.deepEqual(steps.map((s) => s.time), [0, 1, 2, 3]);
    const r = new RhythmPractice(steps, 'both');
    const taps = [...steps.flatMap((s, i) => (offsets[i] === null ? [] : [s.time + offsets[i]!])), ...extra].sort((a, b) => a - b);
    for (const t of taps) {
      r.poll(t);
      r.play(TAP_PITCH, t);
    }
    r.finish();
    return r.rhythmStats();
  };
  it('準、早、晚、漏掉、多拍', () => {
    const s = summarizeTaps([run([0.01, -0.15, 0.2, null], [0.5])]);
    assert.deepEqual({ ...s, meanOffsetMs: null }, { score: 20, total: 4, onTime: 1, early: 1, late: 1, missed: 1, extra: 1, meanOffsetMs: null });
    assert.equal(s.meanOffsetMs, 20);
  });
  it('幾題加起來；全準是 100 分', () => {
    const s = summarizeTaps([run([0, 0, 0, 0]), run([0.02, 0.02, 0.02, 0.02])]);
    assert.equal(s.score, 100);
    assert.equal(s.total, 8);
    assert.equal(s.meanOffsetMs, 10);
    assert.equal(tapAdvice(s), 'good');
  });
  it('建議：漏太多、多拍、偏早、偏晚', () => {
    assert.equal(tapAdvice(summarizeTaps([run([0, null, null, null])])), 'missed');
    assert.equal(tapAdvice(summarizeTaps([run([0, 0, 0, 0], [0.5, 1.5])])), 'extra');
    assert.equal(tapAdvice(summarizeTaps([run([-0.15, -0.15, 0, 0])])), 'early');
    assert.equal(tapAdvice(summarizeTaps([run([0.15, 0.15, 0, 0])])), 'late');
    assert.equal(tapAdvice(summarizeTaps([run([0.15, -0.15, 0, 0])])), 'uneven');
  });
  it('一下都沒拍：0 分', () => {
    const s = summarizeTaps([run([null, null, null, null])]);
    assert.equal(s.score, 0);
    assert.equal(s.meanOffsetMs, null);
  });
});
