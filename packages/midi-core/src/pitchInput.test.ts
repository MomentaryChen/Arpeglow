import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { buildSteps, Practice } from './practice.ts';
import { estimatePitch, hzToMidi, PitchTracker, quantizeHz, type NoteEdge, type PitchFrame } from './pitchInput.ts';
import type { Note } from './note.ts';

function tone(hz: number, rate: number, n: number, amp = 0.2, partials: number[] = []): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    let s = amp * Math.sin(2 * Math.PI * hz * t);
    for (const [k, g] of partials.entries()) s += g * Math.sin(2 * Math.PI * hz * (k + 2) * t);
    out[i] = s;
  }
  return out;
}

function centsOff(hz: number, target: number): number {
  return Math.abs(1200 * Math.log2(hz / target));
}

function feed(tracker: PitchTracker, hz: number | null, times: number[], extra: Partial<PitchFrame> = {}): NoteEdge[] {
  const edges: NoteEdge[] = [];
  for (const nowMs of times) {
    edges.push(...tracker.push({ hz, confidence: 0.95, rms: 0.08, nowMs, ...extra }));
  }
  return edges;
}

describe('hzToMidi / quantizeHz', () => {
  test('A4 是 69、0 音分', () => {
    assert.deepEqual(hzToMidi(440), { pitch: 69, cents: 0 });
  });

  test('高半音是 70', () => {
    assert.equal(hzToMidi(440 * 2 ** (1 / 12))?.pitch, 70);
  });

  test('不是正頻率就沒有音高', () => {
    assert.equal(hzToMidi(0), null);
    assert.equal(hzToMidi(Number.NaN), null);
  });

  test('按住 A 時，往上 58 音分仍算 A；沒按住則收到最接近的 A#', () => {
    // 455 Hz 比 A4 高約 58 音分，四捨五入會進到 A#
    const free = quantizeHz(455, null, 70);
    assert.equal(free.pitch, 70);
    const held = quantizeHz(455, 69, 70);
    assert.equal(held.pitch, 69);
    assert.ok(held.cents > 50 && held.cents < 70);
  });
});

describe('estimatePitch', () => {
  test('純正弦在 16 kHz 與 48 kHz 都估回 A4', () => {
    for (const rate of [16000, 48000]) {
      const est = estimatePitch(tone(440, rate, 2048), rate);
      assert.ok(est.hz != null, `rate ${rate}`);
      assert.ok(centsOff(est.hz, 440) < 15, `rate ${rate} got ${est.hz}`);
      assert.ok(est.confidence > 0.85);
      assert.ok(est.rms > 0.05);
    }
  });

  test('帶諧波時仍抓基頻，不跳高八度', () => {
    const est = estimatePitch(tone(440, 16000, 2048, 0.2, [0.12, 0.06]), 16000);
    assert.ok(est.hz != null);
    assert.ok(centsOff(est.hz, 440) < 20, `got ${est.hz}`);
    assert.ok(centsOff(est.hz, 880) > 100);
  });

  test('低音 E2 在 48 kHz、2048 點的視窗裡仍抓得到', () => {
    const est = estimatePitch(tone(82.41, 48000, 2048), 48000);
    assert.ok(est.hz != null);
    assert.ok(centsOff(est.hz, 82.41) < 30, `got ${est.hz}`);
  });

  test('安靜沒有音高', () => {
    const est = estimatePitch(new Float32Array(2048), 48000);
    assert.equal(est.hz, null);
    assert.ok(est.rms < 1e-6);
  });

  test('一段 48 kHz 的視窗夠快，活頁每 30 ms 跑一次不會卡住', () => {
    const samples = tone(440, 48000, 2048);
    const t0 = performance.now();
    estimatePitch(samples, 48000);
    assert.ok(performance.now() - t0 < 40);
  });
});

describe('PitchTracker', () => {
  test('音高要穩定才送 note on，而且只送一次', () => {
    const tracker = new PitchTracker({ stableMs: 70 });
    assert.deepEqual(feed(tracker, 440, [0, 30]), []);
    const on = feed(tracker, 440, [70, 100]);
    assert.equal(on.length, 1);
    assert.equal(on[0].type, 'on');
    assert.equal(on[0].pitch, 69);
    assert.ok(on[0].velocity >= 40 && on[0].velocity <= 114);
    assert.equal(tracker.reading().held, 69);
  });

  test('音量夠、信心不夠，不會變成一個鍵', () => {
    const tracker = new PitchTracker({ stableMs: 10 });
    const edges = feed(tracker, 440, [0, 20, 40, 60], { confidence: 0.2 });
    assert.deepEqual(edges, []);
    assert.equal(tracker.reading().held, null);
  });

  test('C2 以下與 C7 以上不收', () => {
    const tracker = new PitchTracker({ stableMs: 10 });
    const low = feed(tracker, 32.7, [0, 20, 40]);
    const high = feed(tracker, 4186, [100, 120, 140]);
    assert.deepEqual([...low, ...high], []);
  });

  test('按住之後小幅偏高不會跳到隔壁鍵，跟彈就不會算錯', () => {
    const tracker = new PitchTracker({ stableMs: 30 });
    feed(tracker, 440, [0, 30]);
    const drift = feed(tracker, 455, [60, 90, 120, 150]);
    assert.deepEqual(drift, []);
    assert.equal(tracker.reading().held, 69);
    assert.equal(tracker.reading().pitch, 69);
  });

  test('真的換到隔壁音，先放開再按下', () => {
    const tracker = new PitchTracker({ stableMs: 40 });
    feed(tracker, 440, [0, 40]);
    const moved = feed(tracker, 466.16, [80, 100, 120]);
    assert.deepEqual(
      moved.map((e) => e.type + e.pitch),
      ['off69', 'on70'],
    );
    assert.equal(tracker.reading().held, 70);
  });

  test('短暫停頓保持按住；安靜夠久才放開，同一個音可以再彈', () => {
    const tracker = new PitchTracker({ stableMs: 20, silenceMs: 70, hangMs: 130 });
    feed(tracker, 440, [0, 20]);
    // 安靜從 50 ms 開始算，80 ms 時只過了 30 ms
    const blip = feed(tracker, null, [50, 80], { rms: 0, confidence: 0 });
    assert.deepEqual(blip, []);
    assert.equal(tracker.reading().held, 69);

    const off = feed(tracker, null, [120], { rms: 0, confidence: 0 });
    assert.equal(off.length, 1);
    assert.equal(off[0].type, 'off');

    const again = feed(tracker, 440, [150, 170]);
    assert.equal(again[0].type, 'on');
    assert.equal(again[0].pitch, 69);
  });

  test('音量還在但忽然沒有音高，多留一下再放開', () => {
    const tracker = new PitchTracker({ stableMs: 10, silenceMs: 40, hangMs: 100 });
    feed(tracker, 440, [0, 10]);
    // 音量還在，從 40 ms 起算；90 ms 時過了 50 ms，還沒到 hangMs
    assert.deepEqual(feed(tracker, null, [40, 90], { rms: 0.08, confidence: 0 }), []);
    const off = feed(tracker, null, [140], { rms: 0.08, confidence: 0 });
    assert.equal(off[0]?.type, 'off');
  });

  test('還沒按下去時，空幀會把穩定時間歸零', () => {
    const tracker = new PitchTracker({ stableMs: 60 });
    feed(tracker, 440, [0, 30]);
    feed(tracker, null, [40], { rms: 0, confidence: 0 });
    assert.deepEqual(feed(tracker, 440, [50, 80]), []);
    const on = feed(tracker, 440, [110]);
    assert.equal(on[0]?.type, 'on');
  });

  test('reset 放開還按著的音', () => {
    const tracker = new PitchTracker({ stableMs: 10 });
    feed(tracker, 440, [0, 10]);
    const off = tracker.reset();
    assert.deepEqual(off, [{ type: 'off', pitch: 69, velocity: 0 }]);
    assert.equal(tracker.reading().held, null);
    assert.equal(tracker.reading().pitch, null);
  });

  test('收成的音高可以直接過跟彈的一組', () => {
    const notes: Note[] = [{ pitch: 69, start: 0, duration: 0.5, velocity: 0.8 }];
    const practice = new Practice(buildSteps(notes, 'both'), 'both', notes);
    const tracker = new PitchTracker({ stableMs: 40 });
    const edges = feed(tracker, 440, [0, 20, 40]);
    const on = edges.find((e) => e.type === 'on');
    assert.ok(on);
    assert.equal(practice.press(on.pitch, 40), 'step');
    assert.equal(practice.finished, true);
  });
});
