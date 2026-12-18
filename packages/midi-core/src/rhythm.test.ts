import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Note } from './note.ts';
import { buildSteps, Practice } from './practice.ts';
import {
  calibrationClicks,
  classify,
  estimateLatency,
  parseCalibration,
  parseRhythmLevel,
  PIANO_CALIBRATION,
  PIANO_LATENCY_OPTIONS,
  PIANO_LATENCY_RANGE,
  DEFAULT_RHYTHM,
  RHYTHM_LEVELS,
  rhythmWindow,
  RhythmPractice,
  type RhythmLevel,
} from './rhythm.ts';

const n = (pitch: number, start: number, duration = 0.4): Note => ({ pitch, start, duration, velocity: 0.8 });
/** 右手 C4 D4 E4 G4，每 0.5 秒一個 */
const MELODY = [n(60, 0), n(62, 0.5), n(64, 1), n(67, 1.5)];

function rhythm(notes: Note[], rate = 1, hand: 'both' | 'right' | 'left' = 'both') {
  const p = new RhythmPractice(buildSteps(notes, hand), hand, notes, {}, rate);
  p.seek(0);
  return p;
}

describe('classify', () => {
  test('容許範圍以內算準，外面分早晚', () => {
    assert.equal(classify(0, 80), 'onTime');
    assert.equal(classify(80, 80), 'onTime');
    assert.equal(classify(81, 80), 'late');
    assert.equal(classify(-81, 80), 'early');
  });
});

describe('rhythmWindow', () => {
  const steps = buildSteps(MELODY, 'both');
  test('原速：配對範圍是相鄰兩組距離的一半，容許範圍 ±80 ms', () => {
    assert.deepEqual(rhythmWindow(steps, 1, 1), { windowMs: 250, toleranceMs: 80 });
  });
  test('放慢到 ×0.5：真實時間的距離變兩倍，配對範圍變寬（上限 350 ms），容許範圍仍是你手上的 ±80 ms', () => {
    assert.deepEqual(rhythmWindow(steps, 1, 0.5), { windowMs: 350, toleranceMs: 80 });
  });
  test('加快到 ×2：配對範圍縮成 125 ms，容許範圍不超過它的 0.8 倍', () => {
    assert.deepEqual(rhythmWindow(steps, 1, 2), { windowMs: 125, toleranceMs: 80 });
    const dense = buildSteps([n(60, 0), n(62, 0.1), n(64, 0.2)], 'both');
    // 相距 100 ms → 一半 50，夾到下限 60；容許 48
    const w = rhythmWindow(dense, 1, 1);
    assert.equal(w.windowMs, 60);
    assert.ok(Math.abs(w.toleranceMs - 48) < 1e-9);
  });
  test('第一組和最後一組只看一邊', () => {
    assert.equal(rhythmWindow(steps, 0, 1).windowMs, 250);
    assert.equal(rhythmWindow(buildSteps([n(60, 0)], 'both'), 0, 1).windowMs, 350);
  });
});

describe('RhythmPractice', () => {
  test('是 Practice：瀑布、五線譜照樣讀 idx / current / hit', () => {
    const p = rhythm(MELODY);
    assert.ok(p instanceof Practice);
    assert.equal(p.idx, 0);
    assert.deepEqual(p.current?.pitches, [60]);
  });

  test('準、晚、早：彈齊就馬上判，差多少以真實時間算', () => {
    const p = rhythm(MELODY);
    const a = p.play(60, 0.01);
    assert.equal(a.kind, 'step');
    assert.deepEqual(a.result, { index: 0, time: 0, verdict: 'onTime', deltaMs: 10, played: 1, missing: 0 });
    assert.equal(p.idx, 1);
    assert.equal(p.play(62, 0.65).result?.verdict, 'late');
    assert.equal(p.play(64, 0.88).result?.verdict, 'early');
    assert.equal(p.play(67, 1.5).result?.verdict, 'onTime');
    assert.ok(p.finished);
    const s = p.rhythmStats();
    assert.equal(s.judged, 4);
    assert.equal(s.onTime, 2);
    assert.equal(s.late, 1);
    assert.equal(s.early, 1);
    assert.equal(s.onTimeRate, 0.5);
    assert.equal(s.meanOffsetMs, Math.round((10 + 150 - 120 + 0) / 4));
    assert.equal(s.meanAbsOffsetMs, Math.round((10 + 150 + 120 + 0) / 4));
  });

  test('放慢到 ×0.5：歌曲時間晚 60 ms 是真實時間晚 120 ms，算晚了', () => {
    const p = rhythm(MELODY, 0.5);
    const r = p.play(60, 0.06).result!;
    assert.equal(r.deltaMs, 120);
    assert.equal(r.verdict, 'late');
    // 同一個歌曲時間差在原速只差 60 ms，算準
    assert.equal(rhythm(MELODY, 1).play(60, 0.06).result?.verdict, 'onTime');
  });

  test('配對範圍過了沒彈：poll 判漏彈，idx 往前走但標記不是彈過去的', () => {
    const p = rhythm(MELODY);
    p.play(60, 0);
    assert.equal(p.advancedByPlaying, true);
    assert.deepEqual(p.poll(0.7), []); // 0.5 + 250 ms 還沒過
    const out = p.poll(0.76);
    assert.deepEqual(out, [{ index: 1, time: 0.5, verdict: 'missed', deltaMs: null, played: 0, missing: 1 }]);
    assert.equal(p.idx, 2);
    assert.equal(p.advancedByPlaying, false);
    assert.equal(p.play(64, 1).kind, 'step');
    assert.equal(p.advancedByPlaying, true);
  });

  test('和弦沒彈齊：範圍過了照有彈的判，記下沒彈齊；hit 是等你彈的那一組已經彈到的音', () => {
    const notes = [n(60, 1), n(64, 1), n(67, 1.02), n(72, 3)];
    const p = rhythm(notes);
    assert.equal(p.play(60, 1.0).kind, 'hit');
    assert.equal(p.play(64, 1.05).kind, 'hit');
    assert.deepEqual([...p.hit].sort(), [60, 64]);
    const [r] = p.poll(1.4);
    assert.equal(r.verdict, 'onTime');
    assert.equal(r.played, 2);
    assert.equal(r.missing, 1);
    assert.equal(r.deltaMs, 25);
    assert.equal(p.hit.size, 0);
    assert.equal(p.rhythmStats().partial, 1);
    // 火花只放彈到的音：沒彈的 G4 不算
    assert.deepEqual([...p.playedIn(0)].sort(), [60, 64]);
  });

  test('playedIn：彈齊是整組、漏彈是空的；等待模式（Practice）一定是整組', () => {
    const p = rhythm(MELODY);
    p.play(60, 0);
    assert.deepEqual(p.playedIn(0), [60]);
    p.poll(0.9);
    assert.deepEqual(p.playedIn(1), []);
    const w = new Practice(buildSteps([n(60, 0), n(64, 0)], 'both'), 'both');
    assert.deepEqual(w.playedIn(0), [60, 64]);
  });

  test('held：彈到的鍵按著時在裡面，放開就拿掉；錯音不算', () => {
    const p = rhythm([n(60, 0), n(64, 0), n(67, 2)]);
    p.play(60, 0);
    p.play(61, 0.01);
    assert.deepEqual([...p.held], [60]);
    p.release(60);
    assert.equal(p.held.size, 0);
  });

  test('附近沒有這個音算錯音，標紅到放開；重複按同一個已經彈到的音不算', () => {
    const p = rhythm([n(60, 0), n(64, 0), n(67, 2)]);
    assert.equal(p.play(61, 0).kind, 'wrong');
    assert.ok(p.wrong.has(61));
    assert.equal(p.release(61), true);
    assert.equal(p.play(60, 0).kind, 'hit');
    assert.equal(p.play(60, 0.02).kind, 'ignored');
    // 太晚了（超出配對範圍）：不是在彈那一組，算錯音
    assert.equal(p.play(67, 1.0).kind, 'wrong');
    assert.equal(p.rhythmStats().wrong, 2);
    assert.deepEqual(p.missSpots().map((s) => s.pitch), [61, 67]);
    // 五線譜畫幽靈符頭用：每個錯音按下的歌曲時間，放開了也留著
    assert.deepEqual(p.recentWrong(), [
      { pitch: 61, sec: 0 },
      { pitch: 67, sec: 1.0 },
    ]);
    p.seek(0);
    assert.deepEqual(p.recentWrong(), []);
  });

  test('配到離得最近的那一組（同音連彈）', () => {
    const p = rhythm([n(60, 0), n(60, 0.5), n(60, 1)]);
    p.play(60, 0.4); // 比較靠近第二組（早 100 ms）
    assert.equal(p.result(1)?.verdict, 'early');
    assert.equal(p.result(0), undefined);
    assert.equal(p.idx, 0); // 第一組還沒判
    p.poll(0.3);
    assert.equal(p.result(0)?.verdict, 'missed');
    assert.equal(p.idx, 2);
  });

  test('只練右手：只屬於左手的音不算錯；左手那一組也不用彈', () => {
    const notes = [n(48, 0, 1), n(60, 0), n(62, 0.5)];
    const p = rhythm(notes, 1, 'right');
    assert.equal(p.steps.length, 2);
    assert.equal(p.play(48, 0).kind, 'ignored');
    assert.equal(p.play(60, 0).kind, 'step');
  });

  test('seek：從那裡開始，統計歸零；finish 把剩下的定成漏彈', () => {
    const p = rhythm(MELODY);
    p.play(60, 0);
    p.seek(1);
    assert.equal(p.idx, 2);
    assert.equal(p.rhythmStats().judged, 0);
    p.play(64, 1);
    p.finish();
    const s = p.rhythmStats();
    assert.equal(s.startStep, 2);
    assert.equal(s.judged, 2);
    assert.equal(s.missed, 1);
    assert.equal(s.onTimeRate, 0.5);
    assert.ok(p.finished);
  });

  test('stats() 的正確率永遠是 null：不跟等待模式混在一起', () => {
    const p = rhythm(MELODY);
    p.play(60, 0);
    assert.equal(p.stats(0).accuracy, null);
  });

  test('setRate：之後的判定用新的速度', () => {
    const p = rhythm(MELODY);
    p.setRate(0.5);
    assert.equal(p.window(1).windowMs, 350);
    assert.equal(p.play(60, 0.05).result?.deltaMs, 100);
  });
});

describe('判定的寬嚴（寬鬆／標準／嚴格）', () => {
  const level = (notes: Note[], lv: RhythmLevel, rate = 1) => {
    const p = new RhythmPractice(buildSteps(notes, 'both'), 'both', notes, lv, rate);
    p.seek(0);
    return p;
  };
  test('標準就是原本的設定（預設不變）', () => {
    assert.deepEqual(RHYTHM_LEVELS.standard, DEFAULT_RHYTHM);
    assert.equal(rhythm(MELODY).level, 'standard');
    const steps = buildSteps(MELODY, 'both');
    for (const i of [0, 1, 3]) assert.deepEqual(rhythmWindow(steps, i, 1, RHYTHM_LEVELS.standard), rhythmWindow(steps, i, 1));
  });
  test('同樣晚 65 ms：寬鬆、標準算準，嚴格算晚了；晚 100 ms 只有寬鬆算準', () => {
    const verdict = (lv: RhythmLevel, ms: number) => level(MELODY, lv).play(60, ms / 1000).result?.verdict;
    assert.equal(verdict('loose', 65), 'onTime');
    assert.equal(verdict('standard', 65), 'onTime');
    assert.equal(verdict('strict', 65), 'late');
    assert.equal(verdict('strict', -65), 'early');
    assert.equal(verdict('strict', 50), 'onTime');
    assert.equal(verdict('loose', 100), 'onTime');
    assert.equal(verdict('standard', 100), 'late');
    assert.equal(verdict('loose', 121), 'late');
  });
  test('容許範圍永遠小於配對範圍（早／晚判得出來）；很密的段落寬鬆仍比標準鬆', () => {
    const dense = buildSteps([n(60, 0), n(62, 0.1), n(64, 0.2)], 'both');
    const sparse = buildSteps(MELODY, 'both');
    for (const lv of ['loose', 'standard', 'strict'] as const) {
      for (const steps of [dense, sparse]) {
        for (const rate of [0.5, 1, 2]) {
          for (let i = 0; i < steps.length; i++) {
            const w = rhythmWindow(steps, i, rate, RHYTHM_LEVELS[lv]);
            assert.ok(w.toleranceMs <= w.windowMs * 0.8 + 1e-9, `${lv} ${rate} ${i}`);
          }
        }
      }
    }
    const loose = rhythmWindow(dense, 1, 1, RHYTHM_LEVELS.loose);
    const std = rhythmWindow(dense, 1, 1, RHYTHM_LEVELS.standard);
    assert.equal(loose.windowMs, 80);
    assert.ok(Math.abs(loose.toleranceMs - 64) < 1e-9);
    assert.ok(loose.toleranceMs > std.toleranceMs);
    // 稀疏（相距 0.5 秒）的段落：三級都是各自的 ±120 / ±80 / ±50
    assert.equal(rhythmWindow(sparse, 1, 1, RHYTHM_LEVELS.loose).toleranceMs, 120);
    assert.equal(rhythmWindow(sparse, 1, 1, RHYTHM_LEVELS.strict).toleranceMs, 50);
  });
  test('配對範圍的上限：晚 380 ms 寬鬆算晚了，標準、嚴格算錯音', () => {
    const one = [n(60, 0), n(64, 2)];
    assert.equal(level(one, 'loose').play(60, 0.38).result?.verdict, 'late');
    assert.equal(level(one, 'standard').play(60, 0.38).kind, 'wrong');
    assert.equal(level(one, 'strict').play(60, 0.32).kind, 'wrong');
    assert.equal(level(one, 'strict').play(60, 0.28).result?.verdict, 'late');
  });
  test('放慢到 ×0.5：嚴格仍是你手上的 ±50 ms', () => {
    const p = level(MELODY, 'strict', 0.5);
    // 歌曲時間晚 30 ms = 真實時間晚 60 ms
    assert.equal(p.play(60, 0.03).result?.verdict, 'late');
  });
  test('讀存下的等級：看不懂就是標準', () => {
    assert.equal(parseRhythmLevel('loose'), 'loose');
    assert.equal(parseRhythmLevel('strict'), 'strict');
    assert.equal(parseRhythmLevel('standard'), 'standard');
    assert.equal(parseRhythmLevel(null), 'standard');
    assert.equal(parseRhythmLevel('hard'), 'standard');
  });
});

describe('鋼琴的延遲校準', () => {
  test('跟著嘀嗒按：估出固定的偏移', () => {
    const { counted } = calibrationClicks(10, PIANO_CALIBRATION);
    assert.equal(counted.length, 8);
    const jitter = [3, -4, 2, 0, -2, 5, -1, 1];
    const taps = counted.map((c, i) => c + 0.06 + jitter[i] / 1000);
    const r = estimateLatency(counted, taps, PIANO_LATENCY_OPTIONS);
    assert.equal(r.ok, true);
    if (r.ok) assert.ok(Math.abs(r.ms - 60.5) < 1.5, String(r.ms));
  });

  test('搶拍（按得比嘀嗒早）也算得到', () => {
    const { counted } = calibrationClicks(0, PIANO_CALIBRATION);
    const r = estimateLatency(counted, counted.map((c) => c - 0.15), PIANO_LATENCY_OPTIONS);
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.ms, -150);
  });

  test('按太少或太亂：請你再試一次', () => {
    const { counted } = calibrationClicks(0, PIANO_CALIBRATION);
    assert.deepEqual(estimateLatency(counted, counted.slice(0, 3), PIANO_LATENCY_OPTIONS), { ok: false, reason: 'tooFew', used: 3 });
    const messy = counted.map((c, i) => c + (i % 2 ? 0.02 : 0.2));
    const r = estimateLatency(counted, messy, PIANO_LATENCY_OPTIONS);
    assert.equal(r.ok, false);
  });

  test('讀存下的校準：超出範圍就當沒校準', () => {
    assert.equal(parseCalibration(JSON.stringify({ ms: 900 }), PIANO_LATENCY_RANGE), null);
    assert.equal(parseCalibration('nope', PIANO_LATENCY_RANGE), null);
    assert.deepEqual(parseCalibration(JSON.stringify({ ms: 42, spreadMs: 3, used: 8, at: 1 }), PIANO_LATENCY_RANGE), { ms: 42, spreadMs: 3, used: 8, at: 1 });
  });
});
