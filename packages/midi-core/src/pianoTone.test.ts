import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flatGain, REFERENCE_VELOCITY, roomImpulse, ROOMS, toneFilter, touchGain } from './pianoTone.ts';

const db = (x: number) => 20 * Math.log10(x);
const VELOCITIES = Array.from({ length: 127 }, (_, i) => (i + 1) / 127);

test('音量曲線：力度 90 跟以前一樣，80 到 100 差不到 1 dB', () => {
  assert.ok(Math.abs(touchGain(REFERENCE_VELOCITY) - flatGain(REFERENCE_VELOCITY)) < 1e-12);
  for (let v = 80; v <= 100; v++) assert.ok(Math.abs(db(touchGain(v / 127) / flatGain(v / 127))) < 1, String(v));
});

test('音量曲線：越重越大聲，輕重的差距比以前大；最輕還聽得到，最重不會爆掉', () => {
  for (let i = 1; i < VELOCITIES.length; i++) assert.ok(touchGain(VELOCITIES[i]) > touchGain(VELOCITIES[i - 1]));
  assert.ok(touchGain(20 / 127) < flatGain(20 / 127));
  assert.ok(touchGain(1) > flatGain(1));
  assert.ok(db(touchGain(1 / 127)) > -30);
  assert.ok(db(touchGain(1)) < 2);
});

test('濾波器：力度 90 不用；輕的是低通，越輕截止越低；重的推高頻，越重越多', () => {
  for (const pitch of [21, 60, 108]) {
    assert.equal(toneFilter(REFERENCE_VELOCITY, pitch, 48000), null);
    let last = 0;
    for (let v = 1; v < 90; v++) {
      const f = toneFilter(v / 127, pitch, 48000)!;
      assert.equal(f.type, 'lowpass');
      assert.ok(f.frequency > last);
      last = f.frequency;
    }
    last = 0;
    for (let v = 91; v <= 127; v++) {
      const f = toneFilter(v / 127, pitch, 48000)!;
      assert.ok(f.type === 'highshelf' && f.gain > last && f.gain <= 6);
      last = f.gain;
    }
  }
});

test('濾波器：截止頻率跟著音高走，最輕也留得住基音，而且不超過取樣率的一半', () => {
  for (const rate of [22050, 44100, 48000]) {
    let last = 0;
    for (let pitch = 21; pitch <= 108; pitch++) {
      const f0 = 440 * 2 ** ((pitch - 69) / 12);
      const f = toneFilter(1 / 127, pitch, rate)!;
      assert.ok(f.frequency >= last);
      last = f.frequency;
      assert.ok(f.frequency > 2 * f0 && f.frequency < rate / 2, `${pitch} @${rate}: ${f.frequency}`);
    }
  }
});

test('壞掉的力度（NaN、超出範圍）不會算出 NaN', () => {
  for (const v of [NaN, -1, 0, 2, Infinity]) {
    assert.ok(Number.isFinite(touchGain(v)) && Number.isFinite(flatGain(v)));
    const f = toneFilter(v, 60, 48000);
    assert.ok(f === null || Number.isFinite(f.frequency));
  }
});

for (const [name, room] of Object.entries(ROOMS)) {
  test(`殘響 ${name}：長度、能量、衰減、左右不同、每次一樣`, () => {
    const rate = 48000;
    const [l, r] = roomImpulse(room, rate);
    const pre = Math.round(room.preDelaySec * rate);
    assert.equal(l.length, pre + Math.round(room.decaySec * rate));
    assert.equal(r.length, l.length);
    const energy = (x: Float32Array, a = 0, z = 1) => {
      let e = 0;
      for (let i = pre + Math.round(a * room.decaySec * rate); i < pre + z * room.decaySec * rate && i < x.length; i++) e += x[i] ** 2;
      return e;
    };
    for (const ch of [l, r]) {
      assert.ok(ch.every(Number.isFinite));
      assert.ok(ch.subarray(0, pre).every((x) => x === 0));
      assert.ok(Math.abs(energy(ch) - 1) < 1e-3);
      assert.ok(Math.abs(ch[ch.length - 1]) < 1e-6);
      // 前四分之一到第三個四分之一：指數衰減至少 30 dB（高頻收得更快）
      assert.ok(10 * Math.log10(energy(ch, 0, 0.25) / energy(ch, 0.5, 0.75)) > 29);
    }
    let dot = 0;
    for (let i = 0; i < l.length; i++) dot += l[i] * r[i];
    assert.ok(Math.abs(dot) < 0.2, `左右相關 ${dot}`);
    assert.deepEqual(roomImpulse(room, rate)[0], l);
  });
}
