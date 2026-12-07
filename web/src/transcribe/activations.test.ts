import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ActivationBuffer, expectedFrames } from './activations.ts';
import { N_PITCHES } from './postprocess.ts';

/** 舊做法：先累積 number[][] 再攤平（改寫前 inference.ts 的實作），當作對照 */
function flattenOld(batches: number[][][]): Float32Array {
  const rows: number[][] = [];
  for (const b of batches) for (const r of b) rows.push(r);
  const out = new Float32Array(rows.length * N_PITCHES);
  rows.forEach((r, t) => out.set(r, t * N_PITCHES));
  return out;
}

/** 決定性的亂數（含 float32 無法精確表示的值），模擬模型逐段輸出 */
function makeBatches(sizes: number[], seed = 1): number[][][] {
  let s = seed;
  const rnd = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  return sizes.map((n) => Array.from({ length: n }, () => Array.from({ length: N_PITCHES }, () => rnd() / 3)));
}

function collect(estimate: number, batches: number[][][]) {
  const buf = new ActivationBuffer(estimate);
  for (const b of batches) buf.push(b);
  const n = buf.nRows;
  return { n, data: buf.finish() };
}

const sameBits = (a: Float32Array, b: Float32Array) =>
  assert.deepEqual(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), new Uint8Array(b.buffer, b.byteOffset, b.byteLength));

describe('ActivationBuffer', () => {
  const sizes = [142, 142, 142, 57];
  const total = sizes.reduce((x, y) => x + y, 0);
  const batches = makeBatches(sizes);
  const expected = flattenOld(batches);

  for (const [label, estimate] of [
    ['預估剛好', total],
    ['低估（要成長）', 10],
    ['預估為 0', 0],
    ['高估（要裁切）', total + 500],
  ] as const) {
    test(`${label}：與舊做法逐位元相同`, () => {
      const { n, data } = collect(estimate, batches);
      assert.equal(n, total);
      assert.equal(data.length, total * N_PITCHES);
      sameBits(data, expected);
    });
  }

  test('結果獨占自己的 ArrayBuffer（worker 會 transfer .buffer）', () => {
    for (const estimate of [total, 10, total + 500]) {
      const { data } = collect(estimate, batches);
      assert.equal(data.byteOffset, 0);
      assert.equal(data.buffer.byteLength, data.byteLength);
    }
  });

  test('沒有任何 frame', () => {
    const { n, data } = collect(100, []);
    assert.equal(n, 0);
    assert.equal(data.length, 0);
    assert.equal(data.buffer.byteLength, 0);
  });

  test('預估剛好時不額外複製（峰值 = 最終大小）', () => {
    const buf = new ActivationBuffer(total);
    const before = (buf as unknown as { data: Float32Array }).data;
    for (const b of batches) buf.push(b);
    assert.equal(buf.finish(), before);
  });
});

describe('expectedFrames', () => {
  test('與 basic-pitch 的 nOutputFramesOriginal 公式相同', () => {
    for (const n of [0, 1, 22050, 22050 * 60 + 123, 22050 * 600]) {
      assert.equal(expectedFrames(n), Math.floor(n * (Math.floor(22050 / 256) / 22050)));
    }
    assert.equal(expectedFrames(22050), 86);
  });
});
