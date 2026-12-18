import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { alignToSixteenths, detectTempo, estimatePhase, onsetEvents } from './tempo.ts';
import { gridTiming } from './timing.ts';
import { quantizeNote } from './score.ts';
import { gridSongs, makeGridSongs } from './testing/gridSongs.ts';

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

/** d 摺進 (−period/2, period/2] */
function wrap(d: number, period: number) {
  d %= period;
  if (d > period / 2) d -= period;
  if (d <= -period / 2) d += period;
  return d;
}

describe('相位對到十六分音符格線（MIDI 匯出的格線）', () => {
  // 起音點在一拍裡分布不均的四首：以前的相位（拍層的加權平均）差了 70–87 ms（將近半個十六分音符），
  // 第四首（拍層弱）差了半拍，可信度也是 0。現在要在真正的拍點 ±5 ms 內（同一拍，不只是同一條十六分音符格線）
  for (const song of gridSongs.filter((s) => s.subdiv === 4)) {
    const beat = 60 / song.bpm;
    test(`${song.name}：estimatePhase 在真正的拍點上`, () => {
      const off = wrap(estimatePhase(song.notes, song.bpm) - song.origin, beat);
      assert.ok(Math.abs(off) < 0.005, `偏了 ${(off * 1000).toFixed(1)} ms`);
    });
    test(`${song.name}：量化匯出時同時按的音在同一格`, () => {
      const t = gridTiming(song.bpm, estimatePhase(song.notes, song.bpm));
      for (const c of song.chords) {
        const qs = new Set(c.notes.map((n) => quantizeNote(n, t).start));
        assert.equal(qs.size, 1, `第 ${c.q} 個十六分音符的和弦被拆成 ${[...qs].join('、')}`);
      }
    });
    test(`${song.name}：detectTempo 速度可信、相位在拍點上`, () => {
      const d = detectTempo(song.notes)!;
      assert.ok(d.reliable, `confidence ${d.confidence}`);
      assert.ok(Math.abs(d.bpm / song.bpm - 1) < 0.005, `速度 ${d.bpm}`);
      const off = wrap(d.phase - song.origin, 60 / d.bpm);
      assert.ok(Math.abs(off) < 0.01, `偏了 ${(off * 1000).toFixed(1)} ms`);
    });
    test(`${song.name}：音剛好在格線上時可信度接近 1`, () => {
      const s16 = beat / 4;
      const snapped = song.notes.map((n) => ({ ...n, start: song.origin + Math.round((n.start - song.origin) / s16) * s16 }));
      const d = detectTempo(snapped)!;
      assert.ok(d.confidence > 0.9 && d.globalConfidence > 0.9, `confidence ${d.confidence} / ${d.globalConfidence}`);
      // 在真正的拍點上（不只是同一條十六分音符格線）
      const off = wrap(d.phase - song.origin, 60 / d.bpm);
      assert.ok(Math.abs(off) < 0.005, `偏了 ${(off * 1000).toFixed(1)} ms`);
    });
  }

  test('換 20 組隨機誤差：estimatePhase 仍在真正的拍點 ±5 ms 內', () => {
    for (let k = 1; k <= 20; k++) {
      for (const song of makeGridSongs(k * 1000).filter((s) => s.subdiv === 4)) {
        const off = wrap(estimatePhase(song.notes, song.bpm) - song.origin, 60 / song.bpm);
        assert.ok(Math.abs(off) < 0.005, `${song.name}（第 ${k} 組）偏了 ${(off * 1000).toFixed(1)} ms`);
      }
    }
  });

  test('三連音為主：十六分音符層不集中，不微調（仍是拍層的平均，在拍點附近）', () => {
    const song = gridSongs.find((s) => s.subdiv === 3)!;
    const beat = 60 / song.bpm;
    for (const x of [0.1, 0.37, 0.55]) assert.equal(alignToSixteenths(song.notes, x, beat), x);
    const off = wrap(estimatePhase(song.notes, song.bpm) - song.origin, beat);
    assert.ok(Math.abs(off) < 0.015, `偏了 ${(off * 1000).toFixed(1)} ms`);
  });

  test('alignToSixteenths：挪到最近的十六分音符格線，不超過半格', () => {
    const song = gridSongs[0];
    const beat = 60 / song.bpm;
    const s16 = beat / 4;
    for (const shift of [-0.45, -0.2, 0.2, 0.45]) {
      const got = alignToSixteenths(song.notes, song.origin + shift * s16, beat);
      assert.ok(Math.abs(got - song.origin) < 0.005, `從 ${shift} 格挪到 ${((got - song.origin) / s16).toFixed(2)} 格`);
    }
  });
});
