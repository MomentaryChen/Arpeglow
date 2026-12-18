import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import * as tf from '@tensorflow/tfjs';
// 對照組：套件本身的整段推論（evaluateModel），不是自己照抄的版本
import { BasicPitch } from '@spotify/basic-pitch/esm/inference.js';
import { modelWindow, StreamSession } from './inference.ts';
import { expectedFrames } from './activations.ts';
import { N_PITCHES } from './postprocess.ts';
import {
  LEAD_PAD_SAMPLES,
  Resampler,
  WINDOW_HOP_SAMPLES,
  WINDOW_SAMPLES,
  windowCount,
  WindowStream,
} from './streamWindows.ts';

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

function noise(n: number, seed = 7): Float32Array {
  const r = rng(seed);
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = r() * 2 - 1;
  return a;
}

/** 把一段聲音切成大小不一的小段（模擬 AudioWorklet 一段一段送來） */
function chunks(a: Float32Array, seed = 3, max = 5000): Float32Array[] {
  const r = rng(seed);
  const out: Float32Array[] = [];
  for (let i = 0; i < a.length; ) {
    const n = 1 + Math.floor(r() * max);
    out.push(a.subarray(i, i + n));
    i += n;
  }
  return out;
}

/** 依序 push 全部小段再 finish，收集所有窗口 */
function streamWindows(a: Float32Array, seed = 3, max = 5000): Float32Array[] {
  const ws = new WindowStream();
  const out: Float32Array[] = [];
  for (const c of chunks(a, seed, max)) out.push(...ws.push(c));
  out.push(...ws.finish());
  return out;
}

/**
 * 假的模型：輸出 [1, 172, 88]，每個值由輸入窗口的內容與位置決定（不同窗口、不同位置都不一樣），
 * 名稱不同的輸出再加上不同的偏移。窗口切錯、順序錯、截斷錯都會讓結果不同。
 */
const FAKE_OUT_FRAMES = 172;
const fakeModel = {
  execute(input: tf.Tensor | tf.Tensor[], names?: string | string[]) {
    const x = (input as tf.Tensor).dataSync();
    const list = Array.isArray(names) ? names : [names ?? 'Identity'];
    return list.map((name) => {
      const off = name === 'Identity_1' ? 1 : name === 'Identity_2' ? 2 : 3;
      const out = new Float32Array(FAKE_OUT_FRAMES * N_PITCHES);
      for (let j = 0; j < FAKE_OUT_FRAMES; j++) {
        for (let p = 0; p < N_PITCHES; p++) out[j * N_PITCHES + p] = x[(j * 251 + p * 37) % x.length] * 0.5 + off + j * 1e-3;
      }
      return tf.tensor3d(out, [1, FAKE_OUT_FRAMES, N_PITCHES]);
    });
  },
} as unknown as tf.GraphModel;

/** 套件整段一次跑的結果（與 inference.ts 的 runModel 一樣攤平成 Float32Array） */
async function batch(audio: Float32Array) {
  const bp = new BasicPitch(Promise.resolve(fakeModel));
  const frames: number[] = [];
  const onsets: number[] = [];
  await bp.evaluateModel(
    audio,
    (f, o) => {
      for (const r of f) frames.push(...r);
      for (const r of o) onsets.push(...r);
    },
    () => {},
  );
  return { frames: Float32Array.from(frames), onsets: Float32Array.from(onsets) };
}

/** 邊錄邊轉：聲音一段一段進來，窗口湊滿就跑 */
async function streaming(audio: Float32Array, seed = 3) {
  const session = new StreamSession((w) => modelWindow(fakeModel, w), 10);
  const ws = new WindowStream();
  let ranDuringRecording = 0;
  for (const c of chunks(audio, seed)) {
    for (const w of ws.push(c)) {
      await session.run(w);
      ranDuringRecording++;
    }
  }
  for (const w of ws.finish()) await session.run(w);
  return { ...session.finish(ws.nSamples), ranDuringRecording, windows: session.windows };
}

describe('邊錄邊轉的模型窗口與套件 evaluateModel 一致', () => {
  test('窗口內容與 tf.signal.frame（補零 3840 + padEnd）相同，跟聲音怎麼切段無關', () => {
    for (const n of [0, 1, 1000, WINDOW_SAMPLES - LEAD_PAD_SAMPLES, WINDOW_SAMPLES - LEAD_PAD_SAMPLES + 1, 5 * WINDOW_HOP_SAMPLES - LEAD_PAD_SAMPLES, 200_003]) {
      const a = noise(n, n + 1);
      const padded = tf.concat1d([tf.zeros([LEAD_PAD_SAMPLES]), tf.tensor1d(a)]);
      const ref = tf.signal.frame(padded, WINDOW_SAMPLES, WINDOW_HOP_SAMPLES, true, 0).arraySync() as number[][];
      for (const [seed, max] of [
        [1, 5000],
        [2, 128],
        [3, 100_000],
      ]) {
        const got = streamWindows(a, seed, max);
        assert.equal(got.length, ref.length, `n=${n} 窗口數`);
        assert.equal(got.length, windowCount(n), `n=${n} windowCount`);
        got.forEach((w, k) => assert.deepEqual(w, Float32Array.from(ref[k]), `n=${n} 第 ${k} 個窗口`));
      }
    }
  });

  test('窗口一湊滿就交出去：錄音中就能跑完大部分窗口', () => {
    const ws = new WindowStream();
    // 第一個窗口需要 43844 − 3840 個樣本
    assert.equal(ws.push(new Float32Array(WINDOW_SAMPLES - LEAD_PAD_SAMPLES - 1)).length, 0);
    assert.equal(ws.push(new Float32Array(1)).length, 1);
    assert.equal(ws.push(new Float32Array(WINDOW_HOP_SAMPLES - 1)).length, 0);
    assert.equal(ws.push(new Float32Array(1)).length, 1);
    assert.equal(ws.nWindows, 2);
  });

  const lengths: [string, number][] = [
    ['很短（不滿一個窗口）', 5000],
    ['剛好跨過窗口邊界（最後一個窗口整個被截掉）', 3 * WINDOW_HOP_SAMPLES - LEAD_PAD_SAMPLES + 1],
    ['截在窗口中間', 7 * WINDOW_HOP_SAMPLES + 12_345],
    ['約 1 分鐘', 60 * 22050 + 77],
    ['10 分鐘（錄音中跑完的窗口也要被截斷）', 600 * 22050 - 3],
  ];
  for (const [name, n] of lengths) {
    test(`activations 逐位元相同：${name}`, async () => {
      const audio = noise(n, n);
      const ref = await batch(audio);
      const got = await streaming(audio);
      assert.equal(got.nFrames, expectedFrames(n));
      assert.equal(got.frames.length, ref.frames.length);
      assert.ok(got.frames.every((v, i) => v === ref.frames[i]), 'frames 相同');
      assert.ok(got.onsets.every((v, i) => v === ref.onsets[i]), 'onsets 相同');
      assert.equal(got.windows, windowCount(n));
      if (n > 60 * 22050) assert.ok(got.ranDuringRecording >= got.windows - 2, '只剩最後一兩個窗口留到錄完才跑');
    });
  }

  test('窗口長度不對就報錯', async () => {
    await assert.rejects(() => modelWindow(fakeModel, new Float32Array(10)));
  });
});

describe('Resampler', () => {
  function runAll(r: Resampler, parts: Float32Array[]): Float32Array {
    const outs = parts.map((p) => r.push(p));
    outs.push(r.flush());
    const total = outs.reduce((s, o) => s + o.length, 0);
    const res = new Float32Array(total);
    let i = 0;
    for (const o of outs) {
      res.set(o, i);
      i += o.length;
    }
    return res;
  }

  test('結果跟怎麼切段無關，長度與 OfflineAudioContext 相同', () => {
    for (const rate of [48000, 44100, 16000, 22050]) {
      const a = noise(rate * 3 + 17, rate);
      const whole = runAll(new Resampler(rate), [a]);
      assert.equal(whole.length, Math.ceil((a.length * 22050) / rate), `${rate} 長度`);
      for (const [seed, max] of [
        [1, 128],
        [2, 4096],
        [5, 50_000],
      ]) {
        assert.deepEqual(runAll(new Resampler(rate), chunks(a, seed, max)), whole, `${rate} 切段 ${seed}`);
      }
    }
  });

  function sine(freq: number, rate: number, secs: number) {
    const a = new Float32Array(Math.round(rate * secs));
    for (let i = 0; i < a.length; i++) a[i] = Math.sin((2 * Math.PI * freq * i) / rate);
    return a;
  }

  function rms(a: Float32Array) {
    return Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
  }

  test('音域內的聲音原樣保留（振幅、相位）', () => {
    for (const rate of [48000, 44100]) {
      const out = runAll(new Resampler(rate), [sine(440, rate, 1)]);
      const ideal = sine(440, 22050, 1);
      let maxErr = 0;
      for (let i = 1000; i < 20000; i++) maxErr = Math.max(maxErr, Math.abs(out[i] - ideal[i]));
      assert.ok(maxErr < 2e-3, `${rate}: 最大誤差 ${maxErr}`);
    }
  });

  test('11 kHz 以上濾掉，不會折回低頻（48 kHz 的 15 kHz 會變成假的 7 kHz）', () => {
    const out = runAll(new Resampler(48000), [sine(15000, 48000, 1)]);
    const level = rms(out.subarray(1000, out.length - 1000));
    assert.ok(level < 0.01, `殘留 ${level}`);
  });
});
