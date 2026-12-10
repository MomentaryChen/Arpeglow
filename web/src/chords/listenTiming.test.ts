import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { detectOnsets } from './listenOnset.ts';
import { renderTrack, rng, type TestClick, type TestStrum } from './listenSignals.ts';
import {
  CALIBRATION,
  calibrationClicks,
  ChangeJudge,
  classify,
  EMPTY_TALLY,
  estimateLatency,
  judgeWindow,
  onTimePct,
  parseCalibration,
  tally,
} from './listenTiming.ts';

const SR = 48000;

describe('校準延遲', () => {
  const clicks = [1, 2, 3, 4, 5, 6, 7, 8];

  test('每一下晚 150 ms（有一點抖動）：估出 150', () => {
    const r = rng(1);
    const onsets = clicks.map((c) => c + 0.15 + (r() - 0.5) * 0.02);
    const e = estimateLatency(clicks, onsets);
    assert.ok(e.ok);
    assert.ok(Math.abs(e.ms - 150) <= 10, `${e.ms}`);
    assert.equal(e.used, 8);
  });

  test('離群值（漏刷一下、多刷一下、刷錯時間）被排除', () => {
    const onsets = [1.2, 2.21, 3.19, 4.6, 5.2, 6.2, 7.21, 7.4, 8.19];
    const e = estimateLatency(clicks, onsets);
    assert.ok(e.ok);
    assert.ok(Math.abs(e.ms - 200) <= 5, `${e.ms}`);
    assert.ok(e.used >= 6);
  });

  test('聽到的太少：請使用者再試一次', () => {
    const e = estimateLatency(clicks, [1.1, 2.1, 3.1]);
    assert.deepEqual(e, { ok: false, reason: 'tooFew', used: 3 });
  });

  test('每一下差很多：不給結果', () => {
    const r = rng(4);
    const onsets = clicks.map((c) => c + 0.1 + r() * 0.3);
    const e = estimateLatency(clicks, onsets);
    assert.equal(e.ok, false);
    if (!e.ok) assert.equal(e.reason, 'unsteady');
  });

  test('沒有人刷、只有嘀嗒：不會校準成功', () => {
    assert.equal(estimateLatency(clicks, []).ok, false);
  });

  test('稍微搶拍（-40 ms）也算，存成負的', () => {
    const e = estimateLatency(clicks, clicks.map((c) => c - 0.04));
    assert.ok(e.ok);
    assert.equal(e.ms, -40);
  });

  test('嘀嗒的時間：先聽 3 下（不算）、再刷 8 下，70 BPM', () => {
    const { lead, counted } = calibrationClicks(10);
    assert.equal(lead.length, CALIBRATION.lead);
    assert.equal(counted.length, CALIBRATION.count);
    assert.equal(lead[0], 10);
    assert.ok(Math.abs(counted[0] - (10 + 3 * (60 / 70))) < 1e-9);
  });

  test('合成的刷弦（延遲 180 ms、手抖 ±15 ms）＋漏進來的嘀嗒：偵測後估出的延遲在 ±15 ms 內', () => {
    for (const instrument of ['guitar', 'ukulele'] as const) {
      const { lead, counted } = calibrationClicks(0.5);
      const r = rng(instrument === 'guitar' ? 21 : 22);
      const latency = 0.18;
      const strums: TestStrum[] = [...lead, ...counted].map((c, i) => ({
        time: c + latency + (r() - 0.5) * 0.03,
        chord: 'C',
        direction: 'down',
        velocity: 0.5 + r() * 0.4,
        strumMs: 10 + r() * 25,
      }));
      // 喇叭的嘀嗒也被麥克風收到（延遲一樣是 180 ms，跟準時刷一樣）
      const bleed: TestClick[] = [...lead, ...counted].map((c, i) => ({ time: c + latency, accent: i === 0, gain: 2 }));
      const x = renderTrack({ sampleRate: SR, seconds: counted[counted.length - 1] + 1.5, instrument, strums, clicks: bleed, noiseRms: 0.003 });
      const e = estimateLatency(
        counted,
        detectOnsets(x, SR).map((o) => o.time),
      );
      assert.ok(e.ok, `${instrument}: ${JSON.stringify(e)}`);
      assert.ok(Math.abs(e.ms - 180) <= 15, `${instrument}: ${e.ms}`);
    }
  });

  test('只有漏進來的嘀嗒、沒有人刷：校準失敗（不會把嘀嗒當成你）', () => {
    const { lead, counted } = calibrationClicks(0.5);
    const bleed: TestClick[] = [...lead, ...counted].map((c, i) => ({ time: c + 0.12, accent: i === 0, gain: 3 }));
    const x = renderTrack({ sampleRate: SR, seconds: counted[counted.length - 1] + 1.5, clicks: bleed, noiseRms: 0.002 });
    const e = estimateLatency(
      counted,
      detectOnsets(x, SR).map((o) => o.time),
    );
    assert.deepEqual(e, { ok: false, reason: 'tooFew', used: 0 });
  });

  test('讀存下的校準：壞掉或不合理的值當成沒校準', () => {
    assert.deepEqual(parseCalibration(JSON.stringify({ ms: 120.5, spreadMs: 8, used: 7, at: 5 })), { ms: 120.5, spreadMs: 8, used: 7, at: 5 });
    assert.equal(parseCalibration(null), null);
    assert.equal(parseCalibration('{x'), null);
    assert.equal(parseCalibration(JSON.stringify({ ms: 'a' })), null);
    assert.equal(parseCalibration(JSON.stringify({ ms: 99999 })), null);
    assert.deepEqual(parseCalibration(JSON.stringify({ ms: 50 })), { ms: 50, spreadMs: 0, used: 0, at: 0 });
  });
});

describe('準 / 早了 / 晚了', () => {
  test('容許範圍內是準，外面分早晚', () => {
    assert.equal(classify(0, 80), 'onTime');
    assert.equal(classify(80, 80), 'onTime');
    assert.equal(classify(-80, 80), 'onTime');
    assert.equal(classify(81, 80), 'late');
    assert.equal(classify(-120, 80), 'early');
  });

  test('配對範圍是刷法一格的一半（最多 350 ms）；容許範圍不超過配對範圍', () => {
    // 80 BPM、一拍兩格：一格 375 ms → 配對 ±187.5 ms
    const a = judgeWindow(80, 2, 80);
    assert.ok(Math.abs(a.window - 0.1875) < 1e-9);
    assert.equal(a.tolerance, 0.08);
    // 很慢、一拍一格：配對最多 350 ms
    assert.equal(judgeWindow(40, 1, 120).window, 0.35);
    // 很快：240 BPM 八分音符一格 125 ms → 配對 62.5 ms，寬鬆的 120 ms 被壓到 50 ms
    const c = judgeWindow(240, 2, 120);
    assert.ok(Math.abs(c.window - 0.0625) < 1e-9);
    assert.ok(Math.abs(c.tolerance - 0.05) < 1e-9);
  });

  test('判斷：離拍子最近的那一下；配對範圍過了才回傳；沒刷是「沒聽到」', () => {
    const j = new ChangeJudge();
    j.addOnset(9.5);
    j.addOnset(10.03);
    j.addChange(0, 10, 0.2, 0.08);
    j.addOnset(10.12); // 也在範圍內，但比 10.03 遠
    assert.deepEqual(j.poll(10.1), []);
    assert.deepEqual(j.poll(10.3), [{ index: 0, verdict: 'onTime', deltaMs: 30, time: 10 }]);

    j.addChange(1, 11, 0.2, 0.08);
    j.addOnset(11.15);
    assert.deepEqual(j.poll(12), [{ index: 1, verdict: 'late', deltaMs: 150, time: 11 }]);

    j.addOnset(11.85);
    j.addChange(2, 12, 0.2, 0.08);
    assert.deepEqual(j.poll(13), [{ index: 2, verdict: 'early', deltaMs: -150, time: 12 }]);

    j.addChange(3, 14, 0.2, 0.08);
    assert.deepEqual(j.poll(15), [{ index: 3, verdict: 'missed', deltaMs: null, time: 14 }]);
  });

  test('reset：還沒判斷的都不算', () => {
    const j = new ChangeJudge();
    j.addOnset(1);
    j.addChange(0, 1, 0.2, 0.08);
    j.reset();
    assert.deepEqual(j.poll(5), []);
  });

  test('統計與準確率：沒聽到的不算進準確率；太少不給', () => {
    let t = EMPTY_TALLY;
    for (const v of ['onTime', 'onTime', 'onTime', 'late', 'missed'] as const) t = tally(t, v);
    assert.deepEqual(t, { changes: 0, onTime: 3, early: 0, late: 1, missed: 1 });
    assert.equal(onTimePct(t), 75);
    assert.equal(onTimePct({ onTime: 2, early: 1, late: 0 }), undefined);
  });
});
