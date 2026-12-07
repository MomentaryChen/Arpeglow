import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { detectTempo, estimatePhase, onsetEvents } from './tempo.ts';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

/** 固定速度的節奏：每拍一個低音，旋律隨機是四分或八分音符，起音時間加上高斯抖動 */
function steady(bpm: number, opts: { seconds?: number; jitter?: number; offset?: number; seed?: number } = {}) {
  const { seconds = 30, jitter = 0.01, offset = 0.3, seed = 1 } = opts;
  const r = rng(seed);
  const gauss = () => (r() + r() + r() + r() + r() + r() - 3) / Math.sqrt(0.5);
  const beat = 60 / bpm;
  const notes: { start: number; velocity: number }[] = [];
  for (let b = 0; offset + b * beat < seconds; b++) {
    const t = offset + b * beat;
    notes.push({ start: t + gauss() * jitter, velocity: b % 4 === 0 ? 0.8 : 0.5 });
    notes.push({ start: t + gauss() * jitter, velocity: 0.6 });
    if (r() < 0.5) notes.push({ start: t + beat / 2 + gauss() * jitter, velocity: 0.5 });
  }
  return notes;
}

describe('onsetEvents', () => {
  test('30 ms 內的起音合成一個事件，權重是力度總和', () => {
    const ev = onsetEvents([
      { start: 1.0, velocity: 0.5 },
      { start: 1.02, velocity: 0.3 },
      { start: 1.2, velocity: 0.4 },
    ]);
    assert.equal(ev.length, 2);
    assert.ok(Math.abs(ev[0].w - 0.8) < 1e-9);
  });
});

describe('detectTempo', () => {
  for (const bpm of [66, 80, 96, 110, 128, 150]) {
    test(`固定 ${bpm} BPM（±10 ms 抖動）：誤差 1% 以內且可信`, () => {
      const r = detectTempo(steady(bpm, { seed: bpm }))!;
      assert.ok(r, 'null');
      assert.ok(Math.abs(r.bpm / bpm - 1) < 0.01, `偵測到 ${r.bpm}`);
      assert.ok(r.reliable, `confidence ${r.confidence}`);
    });
  }

  test('很快的速度可能被判成半速（已知限制）：172 BPM → 172 或 86', () => {
    const r = detectTempo(steady(172, { seed: 172 }))!;
    const ratio = r.bpm / 172;
    assert.ok(Math.abs(ratio - 1) < 0.01 || Math.abs(ratio - 0.5) < 0.01, `偵測到 ${r.bpm}`);
  });

  test('相位：拍點落在 offset + k × 一拍', () => {
    const bpm = 100;
    const beat = 60 / bpm;
    const r = detectTempo(steady(bpm, { offset: 0.37, jitter: 0.005 }))!;
    const d = Math.abs(((r.phase - 0.37) / beat + 0.5) % 1) - 0.5;
    assert.ok(Math.abs(d * beat) < 0.02, `phase ${r.phase}`);
    // 已知速度時 estimatePhase 也一樣
    const p = estimatePhase(steady(bpm, { offset: 0.37, jitter: 0.005 }), bpm);
    assert.ok(Math.abs(p - 0.37) < 0.02, `estimatePhase ${p}`);
  });

  test('沒有規律的起音（Poisson）：不可信，呼叫端退回預設速度', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const r = rng(seed);
      const notes: { start: number; velocity: number }[] = [];
      for (let t = 0.1; t < 40; t += -Math.log(1 - r()) * 0.3) notes.push({ start: t, velocity: 0.3 + r() * 0.5 });
      const est = detectTempo(notes);
      assert.ok(est === null || !est.reliable, `seed ${seed}: ${est?.bpm} conf ${est?.confidence}`);
    }
  });

  test('速度慢慢漂移（90 秒內 100 → 102 BPM）：仍可信，回報平均速度；整首同一條格線的吻合度較低', () => {
    const notes: { start: number; velocity: number }[] = [];
    for (let t = 0.2; t < 90; ) {
      const bpm = 100 * (1 + (0.02 * t) / 90);
      notes.push({ start: t, velocity: 0.7 }, { start: t + 60 / bpm / 2, velocity: 0.5 });
      t += 60 / bpm;
    }
    const r = detectTempo(notes)!;
    assert.ok(r.reliable, `confidence ${r.confidence}`);
    assert.ok(r.bpm > 100 && r.bpm < 102, `偵測到 ${r.bpm}`);
    assert.ok(r.globalConfidence < r.confidence);
  });

  test('音符太少或太短時回傳 null', () => {
    assert.equal(detectTempo([]), null);
    assert.equal(detectTempo(steady(120, { seconds: 3 })), null);
  });
});
