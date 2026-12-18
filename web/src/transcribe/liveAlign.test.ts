import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimateLag, shiftActivations } from './liveAlign.ts';
import { N_PITCHES } from './postprocess.ts';

const SR = 22050;

/** 決定性的亂數（mulberry32） */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 規律的音階（每 0.37 秒一個音，8 個音一輪）：包絡每一拍都很像，只有波形分得出差幾拍 */
function scale(secs: number, seed = 1): Float32Array {
  const notes = [60, 64, 67, 72, 71, 67, 65, 62];
  const r = rng(seed);
  const a = new Float32Array(Math.round(secs * SR));
  const beat = Math.round(0.37 * SR);
  for (let i = 0; i < a.length; i++) {
    const k = Math.floor(i / beat);
    const t = (i % beat) / SR;
    const f = 440 * 2 ** ((notes[k % 8] - 69) / 12);
    a[i] = t < 0.25 ? 0.6 * Math.sin(2 * Math.PI * f * t) + (r() - 0.5) * 0.01 : (r() - 0.5) * 0.01;
  }
  return a;
}

/** live = ref 往後移 lag 個樣本（前面補 0 或切掉），再加一點雜訊 */
function delayed(ref: Float32Array, lag: number, seed = 9): Float32Array {
  const r = rng(seed);
  const out = new Float32Array(ref.length);
  for (let i = 0; i < out.length; i++) {
    const j = i - lag;
    out[i] = (j >= 0 && j < ref.length ? ref[j] : 0) + (r() - 0.5) * 0.02;
  }
  return out;
}

test('找出邊錄邊轉比錄音檔晚（或早）了幾個樣本', () => {
  const ref = scale(10);
  for (const lag of [0, 7, 1000, 8047, -300, -2000]) {
    const got = estimateLag(delayed(ref, lag), ref, 11025);
    assert.ok(got, `lag ${lag} 應該找得到`);
    assert.ok(Math.abs(got.lag - lag) <= 1, `lag ${lag}：找到 ${got.lag}`);
  }
});

test('節奏規律、剛好差一拍：不會誤認成對齊', () => {
  const ref = scale(10);
  const beat = Math.round(0.37 * SR);
  const got = estimateLag(delayed(ref, beat), ref, 11025);
  assert.ok(got);
  assert.ok(Math.abs(got.lag - beat) <= 1, `找到 ${got.lag}`);
});

test('開頭有一段靜音也找得到', () => {
  const ref = new Float32Array(10 * SR);
  ref.set(scale(6), 4 * SR);
  const got = estimateLag(delayed(ref, 900), ref, 11025);
  assert.ok(got);
  assert.ok(Math.abs(got.lag - 900) <= 1, `找到 ${got.lag}`);
});

test('全是靜音或兩段不相關：不移動', () => {
  assert.equal(estimateLag(new Float32Array(5 * SR), new Float32Array(5 * SR), 11025), null);
  const r = rng(5);
  const a = Float32Array.from({ length: 5 * SR }, () => r() - 0.5);
  const b = Float32Array.from({ length: 5 * SR }, () => r() - 0.5);
  assert.equal(estimateLag(a, b, 11025), null);
});

test('一直響同一個音（週期訊號）：差幾個週期都一樣像，當作對不出來', () => {
  for (const hz of [330, 440]) {
    const ref = Float32Array.from({ length: 10 * SR }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / SR));
    for (const lag of [0, 900, -1500]) {
      assert.equal(estimateLag(delayed(ref, lag), ref, 11025), null, `${hz} Hz、lag ${lag}`);
    }
  }
});

test('模型輸出整格移動：往前移切掉開頭、往後移前面補 0', () => {
  const nFrames = 5;
  const frames = Float32Array.from({ length: nFrames * N_PITCHES }, (_, i) => i);
  const onsets = frames.map((v) => -v);
  const raw = { frames, onsets, nFrames };
  assert.equal(shiftActivations(raw, 0), raw);

  const fwd = shiftActivations(raw, 2);
  assert.equal(fwd.nFrames, 3);
  assert.equal(fwd.frames.length, 3 * N_PITCHES);
  assert.equal(fwd.frames[0], 2 * N_PITCHES);
  assert.equal(fwd.onsets[0], -2 * N_PITCHES);

  const back = shiftActivations(raw, -1);
  assert.equal(back.nFrames, 6);
  assert.equal(back.frames.length, 6 * N_PITCHES);
  assert.equal(back.frames[N_PITCHES - 1], 0);
  assert.equal(back.frames[N_PITCHES], 0);
  assert.equal(back.frames[N_PITCHES + 1], 1);
  assert.equal(back.frames.buffer.byteLength, back.frames.length * 4, '獨占自己的 ArrayBuffer');
});
