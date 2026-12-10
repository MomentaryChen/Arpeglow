import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { detectOnsets, OnsetDetector, type Onset } from './listenOnset.ts';
import { renderTrack, rng, type TestClick, type TestStrum } from './listenSignals.ts';

const SR = 48000;
const CHORDS = ['C', 'G', 'Am', 'F'];

/** 一拍一下、下上交替，每兩拍換和弦；第一根弦的時間有一點點抖動 */
function strumSequence(n: number, bpm: number, seed: number, opts: { gain?: number; vel?: [number, number]; start?: number } = {}): TestStrum[] {
  const r = rng(seed);
  const beat = 60 / bpm;
  const [lo, hi] = opts.vel ?? [0.4, 1];
  return Array.from({ length: n }, (_, k) => ({
    time: (opts.start ?? 1) + k * beat + (r() - 0.5) * 0.04,
    chord: CHORDS[Math.floor(k / 2) % 4],
    direction: k % 2 ? ('up' as const) : ('down' as const),
    velocity: lo + r() * (hi - lo),
    strumMs: 10 + r() * 30,
    gain: opts.gain ?? 1,
  }));
}

/** 每一下刷弦配最近的起音（±60 ms 內），回傳找到幾下、誤差（ms） */
function match(strums: TestStrum[], onsets: Onset[]) {
  const used = new Set<number>();
  const errors: number[] = [];
  const missed: TestStrum[] = [];
  for (const s of strums) {
    let best = -1;
    for (let i = 0; i < onsets.length; i++) {
      if (used.has(i)) continue;
      const d = onsets[i].time - s.time;
      if (Math.abs(d) < 0.06 && (best < 0 || Math.abs(d) < Math.abs(onsets[best].time - s.time))) best = i;
    }
    if (best < 0) missed.push(s);
    else {
      used.add(best);
      errors.push((onsets[best].time - s.time) * 1000);
    }
  }
  return { found: errors.length, extra: onsets.length - errors.length, errors, missed };
}

const p95 = (xs: number[]) => {
  const s = xs.map(Math.abs).sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))] ?? 0;
};

function sequenceCase(label: string, o: { instrument?: 'guitar' | 'ukulele'; gain?: number; noise?: number; vel?: [number, number]; bpm?: number; clicks?: number }) {
  const bpm = o.bpm ?? 100;
  const strums = strumSequence(24, bpm, 11, { gain: o.gain, vel: o.vel });
  const clicks: TestClick[] = o.clicks ? strums.map((s, k) => ({ time: 1 + (k * 60) / bpm, accent: k % 4 === 0, gain: o.clicks })) : [];
  const x = renderTrack({ sampleRate: SR, seconds: 1 + (24 * 60) / bpm + 1.5, instrument: o.instrument, strums, clicks, noiseRms: o.noise ?? 0 });
  const m = match(strums, detectOnsets(x, SR));
  const downs = strums.filter((s) => s.direction === 'down');
  const downFound = downs.length - m.missed.filter((s) => s.direction === 'down').length;
  return { label, ...m, downs: downs.length, downFound, total: strums.length };
}

describe('刷弦起音偵測（合成的吉他、烏克麗麗刷弦）', () => {
  test('乾淨、有底噪、小聲、輕刷：下刷全部抓到，沒有多出來的，時間誤差 P95 ≤ 15 ms', () => {
    const cases = [
      sequenceCase('吉他', {}),
      sequenceCase('吉他 有底噪（約 15 dB SNR）', { noise: 0.02 }),
      sequenceCase('吉他 小聲 ×0.05', { gain: 0.05 }),
      sequenceCase('吉他 輕刷', { vel: [0.15, 0.35] }),
      sequenceCase('烏克麗麗', { instrument: 'ukulele' }),
      sequenceCase('烏克麗麗 有底噪', { instrument: 'ukulele', noise: 0.02 }),
    ];
    for (const c of cases) {
      assert.equal(c.downFound, c.downs, `${c.label}：下刷 ${c.downFound}/${c.downs}`);
      // 上刷（同一個和弦、比較輕）偶爾會漏，至少九成
      assert.ok(c.found >= Math.ceil(c.total * 0.9), `${c.label}：全部 ${c.found}/${c.total}`);
      assert.equal(c.extra, 0, `${c.label}：多出 ${c.extra} 下`);
      assert.ok(p95(c.errors) <= 15, `${c.label}：P95 ${p95(c.errors).toFixed(1)} ms`);
    }
  });

  test('160 BPM、前一個和弦還在響：下刷至少八成抓得到（研究報告也指出這是弱點）', () => {
    const c = sequenceCase('吉他 160 BPM', { bpm: 160 });
    assert.ok(c.downFound >= Math.ceil(c.downs * 0.8), `下刷 ${c.downFound}/${c.downs}`);
    assert.equal(c.extra, 0);
  });

  test('只有底噪：沒有起音', () => {
    const x = renderTrack({ sampleRate: SR, seconds: 8, noiseRms: 0.01, seed: 3 });
    assert.deepEqual(detectOnsets(x, SR), []);
  });

  test('「聽我彈」的嘀嗒從喇叭漏進來：就算接近滿格也聽不到（安靜房間與有底噪都一樣）', () => {
    const clicks: TestClick[] = Array.from({ length: 16 }, (_, k) => ({ time: 0.5 + k * 0.5, accent: k % 4 === 0, gain: 4.5 }));
    const quiet = renderTrack({ sampleRate: SR, seconds: 9, clicks });
    const peak = quiet.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    assert.ok(peak > 0.5 && peak <= 1, `峰值 ${peak}`);
    assert.deepEqual(detectOnsets(quiet, SR), []);
    const noisy = renderTrack({ sampleRate: SR, seconds: 9, clicks, noiseRms: 0.002 });
    assert.deepEqual(detectOnsets(noisy, SR), []);
  });

  test('對照組：平常的節拍器嘀嗒（880 Hz 方波、瞬間起音）聽得到，所以聽的時候一定要換掉', () => {
    const clicks: TestClick[] = Array.from({ length: 8 }, (_, k) => ({ time: 0.5 + k * 0.5, accent: k % 4 === 0, kind: 'metronome' }));
    const x = renderTrack({ sampleRate: SR, seconds: 5, clicks });
    assert.ok(detectOnsets(x, SR).length >= 6);
  });

  test('嘀嗒跟刷弦同時進來（準時刷）：刷弦照樣抓到，時間不受影響', () => {
    const c = sequenceCase('吉他 + 嘀嗒', { clicks: 2 });
    assert.equal(c.downFound, c.downs);
    assert.equal(c.extra, 0);
    assert.ok(p95(c.errors) <= 15);
  });

  test('一段一段餵（128、512、333 個取樣）結果一樣', () => {
    const strums = strumSequence(8, 90, 5);
    const x = renderTrack({ sampleRate: SR, seconds: 7.5, strums, noiseRms: 0.005 });
    const frames = (block: number) => detectOnsets(x, SR, {}, block).map((o) => o.frame);
    const a = frames(128);
    assert.ok(a.length >= 7);
    assert.deepEqual(frames(512), a);
    assert.deepEqual(frames(333), a);
  });

  test('時間軸從 startFrame 起算；中間掉了一段就重新開始，不會報出假的起音', () => {
    const strums = strumSequence(6, 90, 9);
    const x = renderTrack({ sampleRate: SR, seconds: 6, strums });
    const d = new OnsetDetector(SR);
    const base = 1_000_000;
    const got: Onset[] = [];
    for (let i = 0; i < x.length; i += 128) {
      // 第 3 秒附近掉了 4800 個取樣
      if (i >= 3 * SR && i < 3 * SR + 4800) continue;
      got.push(...d.push(x.subarray(i, i + 128), base + i));
    }
    for (const o of got) {
      assert.equal(o.time, o.frame / SR);
      const near = strums.some((s) => Math.abs(o.frame - base - s.time * SR) < 0.06 * SR);
      assert.ok(near, `假的起音 at ${(o.frame - base) / SR}`);
    }
    assert.ok(got.length >= 4);
  });

  test('44.1 kHz 也能用（1024 點）；16 kHz 用 512 點', () => {
    const strums = strumSequence(8, 90, 13);
    const x = renderTrack({ sampleRate: 44100, seconds: 7.5, strums });
    const m = match(strums, detectOnsets(x, 44100));
    assert.ok(m.found >= 7, `${m.found}/8`);
    assert.equal(new OnsetDetector(16000).fftSize, 512);
  });

  test('成本：10 秒的音訊在 1 秒內算完（桌機實際約 1%）', () => {
    const x = renderTrack({ sampleRate: SR, seconds: 10, noiseRms: 0.01 });
    const t0 = performance.now();
    detectOnsets(x, SR);
    assert.ok(performance.now() - t0 < 1000);
  });
});
