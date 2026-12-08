import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ClockSync } from './clock';

/** A JS clock that advances by `step` ms every time it is read */
function steppingClock(start: number, steps: number[]) {
  let t = start;
  let i = 0;
  return { now: () => (t += steps[i++ % steps.length]), set: (v: number) => (t = v), get: () => t };
}

test('offset from a symmetric round trip', () => {
  // JS clock = native + 1000; every read costs 0.01 ms
  let native = 5_000;
  const js = { t: 6_000 };
  const jsNow = () => (js.t += 0.01);
  const nativeNow = () => {
    native = js.t - 1000 + 0.005;
    return native;
  };
  const c = new ClockSync(jsNow, nativeNow);
  c.sync();
  assert.ok(Math.abs(c.offset - 1000) < 0.01, `offset ${c.offset}`);
  assert.ok(Math.abs(c.toJs(5_100) - 6_100) < 0.02);
  assert.ok(Math.abs(c.toNative(6_100) - 5_100) < 0.02);
});

test('the sample with the shortest round trip wins', () => {
  // sample 1: round trip 5 ms (answer skewed); sample 2: round trip 0.1 ms
  const reads = [100, 105, 200, 200.1];
  const natives = [4, 50.05];
  let r = 0;
  let n = 0;
  const c = new ClockSync(() => reads[r++], () => natives[n++], { samples: 2 });
  c.sync();
  assert.ok(Math.abs(c.roundTrip - 0.1) < 1e-9, `round trip ${c.roundTrip}`);
  assert.ok(Math.abs(c.offset - 150) < 1e-9, `offset ${c.offset}`);
});

test('re-measures only when stale, and after the JS clock goes backwards', () => {
  const js = steppingClock(0, [1]);
  let calls = 0;
  const c = new ClockSync(js.now, () => (calls++, 0), { samples: 1, maxAgeMs: 100 });
  c.toJs(0);
  assert.equal(calls, 1);
  c.toJs(0);
  c.toNative(0);
  assert.equal(calls, 1);
  js.set(500);
  c.toJs(0);
  assert.equal(calls, 2);
  js.set(10);
  c.toJs(0);
  assert.equal(calls, 3);
});

test('tracks a clock that jumped (e.g. after sleep)', () => {
  let offset = 1000;
  let t = 0;
  const jsNow = () => (t += 0.001);
  const c = new ClockSync(jsNow, () => t - offset, { samples: 3, maxAgeMs: 50 });
  c.sync();
  assert.ok(Math.abs(c.offset - 1000) < 0.01);
  offset = 4000;
  t += 1000;
  assert.ok(Math.abs(c.toJs(0) - 4000) < 0.01);
});
