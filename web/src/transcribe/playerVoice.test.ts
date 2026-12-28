/**
 * Player 用鋼琴取樣發聲（voice()）在長音情境下的行為：0.5× 播放、跳到長音中間、實體琴長按／踩踏板。
 * 用假的 AudioContext 記下排了什麼，不真的發聲。
 */
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Player } from './player.ts';
import { sampleList, sampleTrim, type PianoSamples } from './piano.ts';
import { setPianoSound } from './pianoSound.ts';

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
  exponentialRampToValueAtTime(v: number, t: number) {
    this.events.push(['exp', v, t]);
  }
  cancelScheduledValues(t: number) {
    this.events.push(['cancel', t]);
  }
}

class FakeNode {
  outs = new Set<unknown>();
  connect<T>(d: T) {
    this.outs.add(d);
    return d;
  }
  disconnect(d?: unknown) {
    if (d) this.outs.delete(d);
    else this.outs.clear();
  }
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
  constructor(
    private log: FakeSource[],
    private ctx: { currentTime: number },
  ) {
    super();
  }
  start(when = 0, offset?: number) {
    this.when = when;
    this.offset = offset;
    this.log.push(this);
  }
  /** 跟 Web Audio 一樣：不給時間就是現在；可以叫好幾次，最後一次算數 */
  stop(when?: number) {
    this.stopAt = when ?? this.ctx.currentTime;
  }
  /** 真的會出聲：停的時間在開始之後 */
  get audible() {
    return this.stopAt === undefined || this.stopAt > this.when;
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
  sampleRate = 8000;
  filters: (FakeNode & { type: string; frequency: Param; gain: Param })[] = [];
  convolvers: FakeNode[] = [];
  createBiquadFilter() {
    const f = Object.assign(new FakeNode(), { type: 'lowpass', frequency: new Param(), Q: new Param(), gain: new Param() });
    this.filters.push(f);
    return f;
  }
  createConvolver() {
    const c = Object.assign(new FakeNode(), { normalize: true, buffer: null });
    this.convolvers.push(c);
    return c;
  }
  createBuffer(_channels: number, length: number) {
    return { getChannelData: () => new Float32Array(length) };
  }
  createDynamicsCompressor() {
    return new FakeNode();
  }
  createBufferSource() {
    return new FakeSource(this.started, this);
  }
  createOscillator() {
    return new FakeSource(this.started, this);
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

// ───────── 變速時從音符中間接上：取樣的位置用真實時間 ─────────

test('0.5×：跳到 10 秒長音的第 4 秒（歌曲時間），已經按了 8 秒真實時間，取樣從第 8 秒接', async () => {
  const { ctx, p } = setup();
  p.setRate(0.5);
  await p.play([note(60, 0, 10)], 12, null, 4);
  assert.equal(ctx.started.length, 1);
  const s = ctx.started[0];
  assert.ok(near(s.offset, ONSET + 8), String(s.offset));
  // 還要按住 6 秒歌曲時間 = 12 秒真實時間
  assert.ok(near(s.stopAt, 0.05 + 12 + 0.12 * 6), String(s.stopAt));
  p.stop();
});

test('2×：跳到第 4 秒（歌曲時間），真實時間只按了 2 秒，取樣從第 2 秒接', async () => {
  const { ctx, p } = setup();
  p.setRate(2);
  await p.play([note(60, 0, 10)], 12, null, 4);
  assert.equal(ctx.started.length, 1);
  assert.ok(near(ctx.started[0].offset, ONSET + 2), String(ctx.started[0].offset));
  p.stop();
});

test('2×：不是取樣本身的音（C#4 用 C4 升半音）中途接上，位置 = 真實秒 × 升半音的速率', async () => {
  const { ctx, p } = setup();
  p.setRate(2);
  await p.play([note(61, 0, 10)], 12, null, 4);
  assert.equal(ctx.started.length, 1);
  const s = ctx.started[0];
  const r = 2 ** (1 / 12);
  assert.ok(near(s.playbackRate.value, r));
  assert.ok(near(s.offset, ONSET + 2 * r), String(s.offset));
  p.stop();
});

test('沒聲的界線跟著真實時間：0.5× 跳到第 7 秒（真實 14 秒）已經衰減完；2× 跳到第 13 秒（真實 6.5 秒）還有聲', async () => {
  {
    const { ctx, p } = setup();
    p.setRate(0.5);
    await p.play([note(60, 0, 20)], 25, null, 7);
    assert.equal(ctx.started.length, 0);
    p.stop();
  }
  {
    const { ctx, p } = setup();
    p.setRate(2);
    await p.play([note(60, 0, 20)], 25, null, 13);
    assert.equal(ctx.started.length, 1);
    assert.ok(near(ctx.started[0].offset, ONSET + 6.5));
    p.stop();
  }
});

test('播放中改速度（2× → 0.5×）：從目前位置重排，取樣位置照新速度換成真實時間', async () => {
  const { ctx, p } = setup();
  p.setRate(2);
  await p.play([note(60, 0, 10)], 12, null, 0);
  ctx.currentTime = 1.05; // 真實 1 秒 = 歌曲 2 秒
  p.setRate(0.5);
  await new Promise((r) => setTimeout(r, 0));
  const last = ctx.started[ctx.started.length - 1];
  // 歌曲第 2 秒、×0.5 → 真實 4 秒
  assert.ok(near(last.offset, ONSET + 4), String(last.offset));
  p.stop();
});

// ───────── 節奏模式：伴奏跟著練習的時鐘、預備拍、嘀嗒收回 ─────────

test('伴奏（clock）：對在練習的時鐘上；時鐘的起點還沒到就等到那時候', async () => {
  const { ctx, p } = setup();
  ctx.currentTime = 10;
  await p.play([note(48, 2, 1), note(50, 3, 1)], 8, null, 0, { ctxAt: 10.2, songAt: 2 });
  assert.equal(p.following, true);
  assert.equal(ctx.started.length, 1);
  assert.ok(near(ctx.started[0].when, 10.2));
  assert.ok(near(ctx.started[0].offset, ONSET), '從頭起音');
  p.stop();
});

test('伴奏（clock）：時鐘的起點已經過了，沿同一條對照從現在之後接上，不把錯過的音一次冒出來', async () => {
  const { ctx, p } = setup();
  p.setRate(0.5);
  ctx.currentTime = 10;
  // 對照：ctx 9 秒 = 歌曲 2 秒，×0.5。現在（10.05）是歌曲 2.525 秒：2 秒的音已經按了 1.05 秒真實時間
  await p.play([note(60, 2, 4), note(62, 2.2, 0.1)], 8, null, 0, { ctxAt: 9, songAt: 2 });
  assert.equal(ctx.started.length, 1, '已經結束的短音不補');
  const s = ctx.started[0];
  assert.ok(near(s.when, 10.05));
  assert.ok(near(s.offset, ONSET + 1.05), String(s.offset));
  p.stop();
});

test('伴奏：播完不呼叫 onEnded（不會自己循環）；改速度時先停，等時鐘重新對好', async () => {
  const { ctx, p } = setup();
  let ended = 0;
  p.onEnded = () => ended++;
  await p.play([note(60, 0, 1)], 1, null, 0, { ctxAt: 0.05, songAt: 0 });
  const n = ctx.started.length;
  p.setRate(0.5);
  assert.equal(p.playing, false);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(ctx.started.length, n, '沒有自己用舊的對照重播');
  await p.play([note(60, 0, 1)], 1, null, 0, { ctxAt: 0.05, songAt: 0 });
  ctx.currentTime = 5;
  await new Promise((r) => setTimeout(r, 130));
  assert.equal(p.playing, false);
  assert.equal(ended, 0);
  p.stop();
});

const clicks = (ctx: FakeContext) => ctx.started.filter((s) => s.type === 'square');

/** 讓 ctx 時間走到 t，等節拍器的計時器（80 ms）跑一次 */
async function tick(ctx: FakeContext, t: number) {
  ctx.currentTime = t;
  await new Promise((r) => setTimeout(r, 100));
}

test('預備拍（節奏模式提早交棒）：預備拍後的第一下嘀嗒排得到', async () => {
  const { ctx, p } = setup();
  // 120 BPM：一拍 0.5 秒。預備拍 4 下在 0.05、0.55、1.05、1.55，下一拍 2.05
  const pending = p.countIn(4, 120, 0.3);
  // 提早 0.3 秒交棒：計時器在 2.05 − 0.3 時回來
  ctx.currentTime = 1.75;
  const downbeat = await pending;
  assert.ok(near(downbeat, 2.05));
  p.startPulse(120, 4, { ctxAt: downbeat, songAt: 0, origin: 0 });
  await tick(ctx, 1.83);
  const after = clicks(ctx).filter((c) => c.when > 1.6);
  assert.ok(after.length >= 1 && near(after[0].when, 2.05), `第一下在 ${after[0]?.when}`);
  assert.equal(after[0].audible, true);
  p.stopPulse();
});

test('重新對時（拖動）：已經排好、還沒響的嘀嗒收回來，不會兩串疊在一起', async () => {
  const { ctx, p } = setup();
  ctx.currentTime = 10;
  p.startPulse(120, 4, { ctxAt: 9.75, songAt: 0, origin: 0 });
  const old = clicks(ctx).slice();
  assert.deepEqual(old.map((c) => c.when), [10.25]);
  // 新的對照差了 0.13 秒
  ctx.currentTime = 10.02;
  p.startPulse(120, 4, { ctxAt: 9.88, songAt: 0, origin: 0 });
  await tick(ctx, 10.1);
  assert.equal(old[0].audible, false, '舊的那一下收回了');
  const live = clicks(ctx).filter((c) => c.audible).map((c) => c.when);
  assert.ok(live.length >= 1);
  for (let i = 1; i < live.length; i++) assert.ok(live[i] - live[i - 1] > 0.4, `相鄰兩下只差 ${live[i] - live[i - 1]}：${live}`);
  assert.ok(near(live[0], 10.38));
  p.stopPulse();
});

test('停掉節拍器：還沒響的收回，正在響的那一下不切', () => {
  const { ctx, p } = setup();
  ctx.currentTime = 0;
  p.startPulse(300, 4); // 一拍 0.2 秒：0.3 秒內排了 0.05、0.25
  const all = clicks(ctx).slice();
  assert.equal(all.length, 2);
  ctx.currentTime = 0.06;
  p.stopPulse();
  assert.equal(all[0].audible, true);
  assert.equal(all[1].audible, false);
});

test('節奏模式改速度：用舊對照排的嘀嗒先收掉，等新的對照', () => {
  const { ctx, p } = setup();
  ctx.currentTime = 0;
  p.startPulse(120, 4, { ctxAt: 0.1, songAt: 0, origin: 0 });
  const before = clicks(ctx).length;
  p.setRate(0.5);
  assert.equal(clicks(ctx).length, before, '沒有用舊的對照照現在重新數');
  assert.ok(clicks(ctx).every((c) => !c.audible || c.when <= ctx.currentTime));
});

// ───────── 觸鍵音色與殘響 ─────────

test('觸鍵音色：輕的過低通、重的推高頻、力度 90 不過濾波器；關掉就都不過', () => {
  const { ctx, p } = setup();
  p.liveOn(60, 40 / 127);
  p.liveOn(62, 90 / 127);
  p.liveOn(64, 120 / 127);
  assert.deepEqual(ctx.filters.map((f) => f.type), ['lowpass', 'highshelf']);
  setPianoSound({ touch: false });
  p.liveOn(65, 40 / 127);
  assert.equal(ctx.filters.length, 2);
  setPianoSound({ touch: true });
});

test('按鍵當下就排好發聲，不加延遲；播完把取樣、濾波器都斷開', () => {
  const { ctx, p } = setup();
  ctx.currentTime = 3;
  p.liveOn(60, 0.3);
  const s = ctx.started[0];
  assert.equal(s.when, 3);
  const [f] = ctx.filters;
  const [gain] = f.outs as Set<FakeNode>;
  assert.equal(gain.outs.size, 1);
  p.liveOff(60);
  s.onended!();
  assert.deepEqual([s.outs.size, f.outs.size, gain.outs.size], [0, 0, 0]);
});

test('殘響：預設關（不建 convolver）；打開後幾個 Player、幾個音都只有一個；關掉就斷開', async () => {
  const { ctx, p } = setup();
  p.liveOn(60, 0.7);
  assert.equal(ctx.convolvers.length, 0);
  setPianoSound({ reverb: 'large' });
  const q = new Player(ctx as unknown as AudioContext);
  players.push(q);
  q.setPiano(piano());
  for (let i = 0; i < 20; i++) q.liveOn(40 + i, 0.5);
  assert.equal(ctx.convolvers.length, 1);
  assert.equal(ctx.convolvers[0].outs.size, 1);
  setPianoSound({ reverb: 'off' });
  await new Promise((r) => setTimeout(r, 260));
  assert.equal(ctx.convolvers[0].outs.size, 0);
});
