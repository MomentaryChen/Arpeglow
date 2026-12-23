import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Practice, type Step } from './practice';
import { WaitClock } from './waitClock';

const RATES = [0.25, 0.5, 1, 2];
const FRAMES = [1 / 144, 1 / 60, 1 / 30];

/** 每 gap 歌曲秒一個音，第一個在 1 秒 */
const song = (n: number, gap: number): Step[] => Array.from({ length: n }, (_, i) => ({ time: 1 + i * gap, waitAt: 1 + i * gap, pitches: [60 + (i % 12)] }));

/**
 * 照 pressAt（真實秒）彈。回傳每一格的位置與畫面位置
 */
function play(steps: Step[], pressAt: number[], rate: number, dt: number) {
  const p = new Practice(steps, 'both');
  p.seek(0);
  const clock = new WaitClock();
  clock.jump(0);
  const frames: { at: number; shown: number }[] = [];
  let t = 0;
  while (!p.finished) {
    t += dt;
    const before = p.current!.waitAt;
    clock.tick(p, dt, rate);
    assert.ok(clock.shown <= clock.at + 1e-12, '畫面不超過練習位置');
    assert.ok(clock.at <= before + 1e-12, '不超過還沒彈的那一組');
    frames.push({ at: clock.at, shown: clock.shown });
    while (!p.finished && t >= pressAt[p.idx]) {
      const s = p.current!;
      const shown = clock.shown;
      p.press(s.pitches[0], t * 1000);
      clock.finishStep(s.waitAt);
      assert.equal(clock.shown, shown, '彈完一組的那一刻畫面不瞬移');
      assert.ok(clock.at >= s.waitAt);
    }
  }
  return frames;
}

test('early finish: the picture speeds up to catch up instead of teleporting', () => {
  for (const rate of RATES)
    for (const dt of FRAMES) {
      // 每組提早 60 ms（真實時間）
      const steps = song(12, 0.5 * rate);
      const frames = play(steps, steps.map((s) => s.waitAt / rate - 0.06), rate, dt);
      let prev = 0;
      for (const f of frames) {
        const speed = (f.shown - prev) / (dt * rate);
        assert.ok(speed >= 0 && speed < 2, `rate ${rate} dt ${dt}: speed ${speed}`);
        prev = f.shown;
      }
    }
});

test('a long early jump is covered quickly and without a one-frame leap', () => {
  const steps: Step[] = [1, 5].map((s, i) => ({ time: s, waitAt: s, pitches: [60 + i] }));
  const p = new Practice(steps, 'both');
  p.seek(0);
  const clock = new WaitClock();
  clock.jump(1);
  p.press(60, 0);
  p.press(61, 0); // 4 秒後的音現在就彈
  clock.finishStep(5);
  assert.equal(clock.at, 5);
  let t = 0;
  let biggest = 0;
  while (clock.at - clock.shown > 0.05 && t < 5) {
    const was = clock.shown;
    clock.tick(p, 1 / 60, 1);
    biggest = Math.max(biggest, clock.shown - was);
    t += 1 / 60;
  }
  assert.ok(t < 0.8, `追上花了 ${t} 秒`);
  assert.ok(biggest < 1.5, `一格走了 ${biggest} 秒`);
});

test('stops exactly on waitAt shortly after the clock gets there, slowing down on the way', () => {
  for (const rate of RATES)
    for (const dt of FRAMES) {
      const p = new Practice(song(1, 1), 'both');
      p.seek(0);
      const clock = new WaitClock();
      clock.jump(1 - 0.3 * rate);
      let t = 0;
      let last = Infinity;
      while (clock.shown < 1) {
        const was = clock.shown;
        clock.tick(p, dt, rate);
        t += dt;
        last = (clock.shown - was) / (dt * rate);
        assert.ok(t < 0.3 + 0.07 + 2 * dt, `rate ${rate} dt ${dt}: 太久才停`);
      }
      assert.equal(clock.shown, 1);
      assert.ok(last < 0.7, `停下前的速度 ${last}`);
      clock.tick(p, dt, rate);
      assert.equal(clock.shown, 1, '停著等');
    }
});

test('slightly late playing (30 ms) never freezes the picture', () => {
  const steps = song(12, 0.5);
  const frames = play(steps, steps.map((s) => s.waitAt + 0.03), 1, 1 / 60);
  for (let i = 1; i < frames.length; i++) assert.ok(frames[i].shown > frames[i - 1].shown, `第 ${i} 格停住了`);
});

test('steadily early players and fast runs do not pull away from the picture', () => {
  for (const rate of RATES)
    for (const dt of FRAMES) {
      // 比原速快一倍彈密的音群：每組真實 60 ms
      const steps = song(200, 0.12 * rate);
      const frames = play(steps, steps.map((_, i) => 0.9 + i * 0.06), rate, dt);
      const lag = frames.map((f) => (f.at - f.shown) / rate);
      const half = lag.length >> 1;
      const early = Math.max(...lag.slice(0, half));
      const late = Math.max(...lag.slice(half));
      assert.ok(late <= early + 0.02, `越落越後面：${early} → ${late}`);
      assert.ok(late < 0.3, `rate ${rate} dt ${dt}: 落後 ${late} 秒`);
    }
});

test('the practice position is the same as without smoothing', () => {
  const steps = song(20, 0.3);
  const pressAt = steps.map((s, i) => s.waitAt + (i % 3 === 0 ? -0.05 : i % 3 === 1 ? 0.04 : 0));
  const frames = play(steps, pressAt, 1, 1 / 60);
  const p = new Practice(steps, 'both');
  p.seek(0);
  let pos = 0;
  let t = 0;
  for (const f of frames) {
    t += 1 / 60;
    pos = p.advance(pos, 1 / 60);
    assert.ok(Math.abs(pos - f.at) < 1e-9);
    while (!p.finished && t >= pressAt[p.idx]) {
      const s = p.current!;
      p.press(s.pitches[0], 0);
      pos = Math.max(pos, s.waitAt);
    }
  }
});

test('seek, restart and loop jumps are instant; a long pause between frames does not glide', () => {
  const p = new Practice(song(3, 1), 'both');
  p.seek(0);
  const clock = new WaitClock();
  clock.jump(2.5);
  assert.deepEqual([clock.at, clock.shown], [2.5, 2.5]);
  clock.jump(0);
  assert.deepEqual([clock.at, clock.shown], [0, 0]);
  clock.tick(p, 30, 1);
  assert.deepEqual([clock.at, clock.shown], [1, 1]);
});

test('the clock and the picture both end at the end of the song', () => {
  const p = new Practice([], 'both');
  const clock = new WaitClock();
  clock.jump(1.8);
  for (let i = 0; i < 30; i++) clock.tick(p, 1 / 60, 1, 2);
  assert.deepEqual([clock.at, clock.shown], [2, 2]);
});
