/**
 * Player 用鋼琴取樣發聲（voice()）在長音情境下的行為：0.5× 播放、跳到長音中間、實體琴長按／踩踏板。
 * 用假的 AudioContext 記下排了什麼，不真的發聲。
 */
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Player } from './player.ts';
import { sampleList, sampleTrim, type PianoSamples } from './piano.ts';

// player.ts 用 window.setInterval 排程；node 裡 globalThis 就有 setInterval
(globalThis as unknown as { window: typeof globalThis }).window ??= globalThis;

class Param {
  events: [string, ...number[]][] = [];
  value = 1;
  setValueAtTime(v: number, t: number) {
    this.events.push(['set', v, t]);
  }
  setTargetAtTime(v: number, t: number, tau: number) {
    this.events.push(['target', v, t, tau]);
  }
  linearRampToValueAtTime(v: number, t: number) {
    this.events.push(['ramp', v, t]);
  }
  cancelScheduledValues(t: number) {
    this.events.push(['cancel', t]);
  }
}

class FakeNode {
  connect<T>(d: T) {
    return d;
  }
  disconnect() {}
}

class FakeSource extends FakeNode {
  buffer: { duration: number } | null = null;
  playbackRate = new Param();
  frequency = new Param();
  type = 'sine';
  when = -1;
  offset: number | undefined;
  stopAt: number | undefined;
  onended: (() => void) | null = null;
  constructor(private log: FakeSource[]) {
    super();
  }
  start(when = 0, offset?: number) {
    this.when = when;
    this.offset = offset;
    this.log.push(this);
  }
  stop(when?: number) {
    this.stopAt = when;
  }
}

class FakeContext {
  currentTime = 0;
  state = 'running';
  destination = new FakeNode();
  started: FakeSource[] = [];
  async resume() {}
  createGain() {
    return Object.assign(new FakeNode(), { gain: new Param() });
  }
  createDynamicsCompressor() {
    return new FakeNode();
  }
  createBufferSource() {
    return new FakeSource(this.started);
  }
  createOscillator() {
    return new FakeSource(this.started);
  }
}

const ONSET = 0.01;
/** 每個取樣的長度照 sampleTrim（C6 以上原始檔只有約 4 秒） */
function piano(): PianoSamples {
  return {
    samples: sampleList().map(({ pitch }) => ({
      pitch,
      offset: ONSET,
      buffer: { duration: pitch >= 84 ? 4 : sampleTrim(pitch).maxSec } as AudioBuffer,
    })),
  };
}

const players: Player[] = [];
function setup() {
  const ctx = new FakeContext();
  const p = new Player(ctx as unknown as AudioContext);
  p.setPiano(piano());
  players.push(p);
  return { ctx, p };
}
after(() => {
  for (const p of players) p.dispose();
});

const note = (pitch: number, start: number, duration: number) => ({ pitch, start, duration, velocity: 0.6 });
const near = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) < 1e-9;

test('0.5×：4 秒的低音按住 8 秒牆鐘時間，取樣從頭播、14 秒的取樣夠長，放開才衰減', async () => {
  const { ctx, p } = setup();
  p.setRate(0.5);
  await p.play([note(36, 0, 4)], 10, null, 0);
  assert.equal(ctx.started.length, 1);
  const s = ctx.started[0];
  assert.ok(near(s.when, 0.05));
  assert.ok(near(s.offset, ONSET));
  assert.ok(s.buffer!.duration - ONSET > 8, '取樣比按住的時間長，不會在按住途中沒聲音');
  assert.ok(near(s.stopAt, 0.05 + 8 + 0.12 * 6), String(s.stopAt));
  p.stop();
});

test('0.5×：中音區 4 秒的音按住 8 秒，12 秒的取樣在放開前不會播完', async () => {
  const { ctx, p } = setup();
  p.setRate(0.5);
  await p.play([note(60, 0, 4)], 10, null, 0);
  assert.equal(ctx.started.length, 1);
  const s = ctx.started[0];
  assert.ok(s.buffer!.duration - ONSET > 8);
  assert.ok(near(s.stopAt, 0.05 + 8 + 0.12 * 6), String(s.stopAt));
  p.stop();
});

test('跳到長音中間（第 9 秒）：中音區取樣 12 秒還在，接著對應位置播；以前 5 秒的取樣這裡已經沒聲', async () => {
  const { ctx, p } = setup();
  await p.play([note(60, 0, 15)], 16, null, 9);
  assert.equal(ctx.started.length, 1);
  assert.ok(near(ctx.started[0].offset, ONSET + 9));
  p.stop();
});

test('跳到超過取樣長度的位置：不發聲（取樣已衰減完），也不改用合成音', async () => {
  const { ctx, p } = setup();
  await p.play([note(60, 0, 20)], 25, null, 13);
  assert.equal(ctx.started.length, 0);
  p.stop();
});

test('實體琴長按／踩踏板：低音區整段 14 秒取樣都播得到，放開琴鍵才收掉', () => {
  const { ctx, p } = setup();
  p.liveOn(21, 0.8);
  assert.equal(ctx.started.length, 1);
  const s = ctx.started[0];
  assert.ok(near(s.offset, ONSET));
  assert.equal(s.buffer!.duration, 14);
  // 30 秒上限比取樣長：聲音由取樣本身的淡出結束，而不是被 stop 切掉
  assert.ok(s.stopAt! > s.buffer!.duration);
  ctx.currentTime = 12;
  p.liveOff(21);
  assert.ok(near(s.stopAt, 12 + 0.12 * 6), String(s.stopAt));
});
