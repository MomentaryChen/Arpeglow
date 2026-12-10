import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyzeTunerFrame } from '@arpeglow/midi-core/tunings';
import { GUITAR, UKULELE } from '@arpeglow/midi-core/instrument';
import { pluckSeconds, renderChuck, renderPluck, renderStrum, strumStrokes, targetT60 } from './pluckDsp.ts';

const midiHz = (p: number) => 440 * 2 ** ((p - 69) / 12);

/** 自相關找週期，拋物線內插到小數；取 0.3–0.6 秒（起音的雜訊已經過去） */
function measureHz(x: Float32Array, sr: number, hz0: number): number {
  const s = Math.round(0.3 * sr);
  const n = Math.round(0.3 * sr);
  const r = (l: number) => {
    let a = 0;
    for (let i = 0; i < n; i++) a += x[s + i] * x[s + i + l];
    return a;
  };
  const P = sr / hz0;
  let best = -Infinity;
  let bl = 0;
  for (let l = Math.floor(P * 0.9); l <= Math.ceil(P * 1.1); l++) {
    const v = r(l);
    if (v > best) {
      best = v;
      bl = l;
    }
  }
  const a = r(bl - 1);
  const b = r(bl);
  const c = r(bl + 1);
  return sr / (bl + (a - c) / (2 * (a - 2 * b + c)));
}

function rmsAt(x: Float32Array, sr: number, t: number): number {
  const s = Math.round(t * sr);
  const n = Math.round(0.05 * sr);
  let a = 0;
  for (let i = 0; i < n; i++) a += x[s + i] ** 2;
  return Math.sqrt(a / n);
}

function peakOf(x: Float32Array): number {
  let p = 0;
  for (const v of x) {
    assert.ok(Number.isFinite(v), '不能有 NaN / Infinity');
    p = Math.max(p, Math.abs(v));
  }
  return p;
}

for (const sr of [44100, 48000]) {
  test(`音高準：吉他 E2…E5、烏克麗麗 G3…A5 在 ${sr} Hz 都在 ±1 音分內`, () => {
    const cases: ['guitar' | 'ukulele', number][] = [
      ...[40, 45, 50, 55, 59, 64, 69, 76].map((p) => ['guitar', p] as ['guitar', number]),
      ...[55, 60, 64, 67, 69, 72, 81].map((p) => ['ukulele', p] as ['ukulele', number]),
    ];
    for (const [instrument, p] of cases) {
      const hz = midiHz(p);
      const x = renderPluck({ hz, sampleRate: sr, instrument });
      const cents = 1200 * Math.log2(measureHz(x, sr, hz) / hz);
      assert.ok(Math.abs(cents) < 1, `${instrument} ${p}：差 ${cents.toFixed(2)} 音分`);
    }
  });
}

test('調音器自己的音高分析也認得合成的空弦（±3 音分）', () => {
  const sr = 48000;
  for (const p of [...GUITAR.open, ...UKULELE.open, 55]) {
    const x = renderPluck({ hz: midiHz(p), sampleRate: sr, instrument: p >= 60 || p === 55 ? 'ukulele' : 'guitar' });
    const frame = analyzeTunerFrame(x.subarray(Math.round(0.2 * sr), Math.round(0.2 * sr) + 4096), sr);
    assert.ok(frame.hz != null, `${p} 沒有讀數`);
    const cents = 1200 * Math.log2(frame.hz / midiHz(p));
    assert.ok(Math.abs(cents) < 3, `${p}：差 ${cents.toFixed(2)} 音分`);
  }
});

test('沒有 NaN、不爆音；峰值正規化到 hard 0.9 / soft 0.6，最後淡出到 0', () => {
  for (const layer of ['hard', 'soft'] as const) {
    const x = renderPluck({ hz: 110, sampleRate: 48000, instrument: 'guitar', layer });
    const peak = peakOf(x);
    assert.ok(Math.abs(peak - (layer === 'hard' ? 0.9 : 0.6)) < 1e-3, `${layer} 峰值 ${peak}`);
    assert.equal(Math.abs(x[x.length - 1]), 0);
    assert.equal(x.length, Math.round(pluckSeconds('steel') * 48000));
  }
});

test('會衰減：低音弦延音比高音弦長，烏克麗麗比吉他短', () => {
  const sr = 48000;
  const decayDb = (x: Float32Array) => 20 * Math.log10(rmsAt(x, sr, 0.1) / rmsAt(x, sr, 1.0));
  const e2 = decayDb(renderPluck({ hz: midiHz(40), sampleRate: sr, instrument: 'guitar' }));
  const e4 = decayDb(renderPluck({ hz: midiHz(64), sampleRate: sr, instrument: 'guitar' }));
  const ukeE4 = decayDb(renderPluck({ hz: midiHz(64), sampleRate: sr, instrument: 'ukulele' }));
  // 0.9 秒內掉的 dB：E2 約 18、E4 約 31、烏克麗麗 E4 約 45
  assert.ok(e2 > 10 && e2 < e4, `E2 ${e2.toFixed(1)} dB、E4 ${e4.toFixed(1)} dB`);
  assert.ok(ukeE4 > e4, `烏克麗麗 ${ukeE4.toFixed(1)} dB 應該比吉他 ${e4.toFixed(1)} dB 掉得快`);
  assert.ok(targetT60(midiHz(40), 'steel') > targetT60(midiHz(76), 'steel'));
});

test('同樣的參數算出同樣的波形（快取靠這個）', () => {
  const a = renderPluck({ hz: 196, sampleRate: 44100, instrument: 'ukulele' });
  const b = renderPluck({ hz: 196, sampleRate: 44100, instrument: 'ukulele' });
  assert.deepEqual(a, b);
});

test('下刷照弦的位置從 index 0 開始、上刷反過來；x 的弦跳過', () => {
  const down = strumStrokes(GUITAR.open, ['x', 3, 2, 0, 1, 0], 'down', 30, 1);
  assert.deepEqual(
    down.map((s) => s.string),
    [1, 2, 3, 4, 5],
  );
  assert.deepEqual(
    down.map((s) => s.pitch),
    [48, 52, 55, 60, 64],
  );
  assert.ok(Math.abs(down[4].offset - 0.03) < 1e-9);
  assert.equal(down[0].offset, 0);
  const up = strumStrokes(GUITAR.open, ['x', 3, 2, 0, 1, 0], 'up', 30, 1);
  assert.deepEqual(
    up.map((s) => s.string),
    [5, 4, 3, 2, 1],
  );
  assert.ok(up[0].velocity < down[0].velocity, '上刷比較輕');
});

test('烏克麗麗 re-entrant：下刷先碰 4 弦 G4，雖然它比 3 弦 C4 高', () => {
  const down = strumStrokes(UKULELE.open, [0, 0, 0, 3], 'down', 18, 0.8);
  assert.deepEqual(
    down.map((s) => s.pitch),
    [67, 60, 64, 72],
  );
  assert.deepEqual(
    strumStrokes(UKULELE.open, [0, 0, 0, 3], 'up', 18, 0.8).map((s) => s.string),
    [3, 2, 1, 0],
  );
});

test('只有一根弦時沒有間隔；全部 x 時什麼都不彈', () => {
  assert.deepEqual(strumStrokes(GUITAR.open, ['x', 'x', 'x', 'x', 'x', 0], 'down', 30, 1).map((s) => s.offset), [0]);
  assert.equal(strumStrokes(GUITAR.open, ['x', 'x', 'x', 'x', 'x', 'x'], 'down', 30, 1).length, 0);
});

test('六弦同時刷（strumMs 0，最壞情況）、力度 1：混起來不爆音', () => {
  const x = renderStrum({
    sampleRate: 48000,
    instrument: 'guitar',
    open: GUITAR.open,
    frets: [3, 2, 0, 0, 0, 3],
    direction: 'down',
    strumMs: 0,
    velocity: 1,
  });
  const peak = peakOf(x);
  assert.ok(peak < 1 && peak > 0.3, `峰值 ${peak}`);
});

test('悶音刷很短、沒有 NaN', () => {
  const x = renderChuck({ sampleRate: 48000, instrument: 'guitar', openHz: GUITAR.open.map(midiHz) });
  assert.equal(x.length, Math.round(0.15 * 48000));
  assert.ok(Math.abs(peakOf(x) - 0.8) < 1e-3);
  assert.equal(Math.abs(x[x.length - 1]), 0);
});
