import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseChordSheet } from '@arpeglow/midi-core/chordSheet';
import { chordShape } from '@arpeglow/midi-core/chordShapes';
import { DEMO_CHORD_SONGS } from '@arpeglow/midi-core/demoChordSongs';
import { FakeContext, FakeTimers, type FakeOscillator } from '../testing/fakeAudio';
import { prepareSheet, strumPattern, type Phase } from '@arpeglow/midi-core/playAlong';
import { PlayEngine, type EngineConfig } from './playEngine';
import type { StrumSong } from '@arpeglow/midi-core/strummer';

const twinkle = prepareSheet(parseChordSheet(DEMO_CHORD_SONGS[0].sheet), { transpose: 0, capo: 0, simplify: false });
const { events, totalBeats, beatsPerBar } = twinkle.timeline;

function song(): StrumSong {
  return {
    instrument: 'guitar',
    pattern: strumPattern('down', beatsPerBar, 4),
    beatsPerBar,
    events,
    frets: events.map((e) => chordShape(e.chord, 'guitar')?.frets ?? null),
  };
}

function setup(over: Partial<EngineConfig> = {}, withAudio = true) {
  const ctx = new FakeContext();
  const timers = new FakeTimers();
  const frames: (() => void)[] = [];
  const phases: Phase[] = [];
  let ended = 0;
  let clock = 0;
  const e = new PlayEngine(
    { bpm: 60, totalBeats, beatsPerBar, metronome: true, chordSound: false, loop: null, ...over },
    (p) => phases.push(p),
    () => ended++,
    {
      ctx: () => (withAudio ? ctx : null),
      now: () => clock,
      setInterval: (fn) => timers.setInterval(fn),
      clearInterval: (id) => timers.clearInterval(id),
      requestFrame: (fn) => {
        frames.push(fn);
        return frames.length;
      },
      cancelFrame: () => {},
    },
  );
  const step = (sec: number) => {
    ctx.currentTime += sec;
    clock += sec;
    timers.tick();
    const fs = frames.splice(0);
    fs.forEach((f) => f());
  };
  /** 時間往前走但計時器不動（模擬 JS 被卡住） */
  const block = (sec: number) => {
    ctx.currentTime += sec;
    clock += sec;
  };
  return { e, ctx, timers, phases, step, block, ended: () => ended };
}

/** 讓每算一個音都卡住 JS cost 秒（手機上算一個音約 0.1–0.5 秒） */
function slowRender(ctx: FakeContext, block: (sec: number) => void, cost: number) {
  const make = ctx.createBuffer.bind(ctx);
  ctx.createBuffer = (ch, length, rate) => {
    block(cost);
    return make(ch, length, rate);
  };
}

const clicks = (ctx: FakeContext) => ctx.started.filter((s): s is FakeOscillator => s.kind === 'osc');

test('預備拍：先數一小節（4 拍），節拍器第一下是重音', async () => {
  const { e, ctx, phases, step } = setup();
  await e.play(0, 4);
  assert.equal(phases[0].kind, 'countIn');
  assert.equal((phases[0] as { left: number }).left, 4);
  step(0.15);
  const first = clicks(ctx)[0];
  assert.ok(first, 'first click scheduled');
  assert.equal((first.frequency.events[0] as number[])[1], 1760);
  // 數完預備拍就進入歌曲
  for (let i = 0; i < 18; i++) step(0.25);
  assert.equal(phases.at(-1)?.kind, 'play');
  assert.ok(clicks(ctx).length >= 4);
});

test('暫停回傳目前的歌曲拍，再播放從那裡接著', async () => {
  const { e, step } = setup();
  await e.play(0, 0);
  for (let i = 0; i < 12; i++) step(0.25); // 約 3 拍
  const pos = e.pause();
  assert.ok(pos > 2.5 && pos < 3.2, `pos ${pos}`);
  assert.equal(e.playing, false);
  assert.equal(e.position(), pos);
});

test('彈到最後：呼叫 onEnd，停下來', async () => {
  const { e, step, ended } = setup({ bpm: 240 });
  await e.play(totalBeats - 2, 0);
  for (let i = 0; i < 20; i++) step(0.1);
  assert.equal(ended(), 1);
  assert.equal(e.playing, false);
});

test('沒有音訊也能跟彈（只是沒有聲音）', async () => {
  const { e, ctx, phases, step } = setup({}, false);
  await e.play(0, 0);
  step(1.1);
  const last = phases.at(-1);
  assert.equal(last?.kind, 'play');
  assert.ok((last as { beat: number }).beat > 0.9);
  assert.equal(ctx.started.length, 0);
});

test('和弦聲：一次算一個音，不在換歌時一口氣算完；播放時照刷法刷', async () => {
  const { e, ctx, step } = setup({ chordSound: true });
  e.prime();
  e.setStrumSong(song());
  assert.equal(ctx.buffersMade, 0);
  assert.ok(e.warming > 0);
  const total = e.warming;
  step(0.03);
  assert.equal(ctx.buffersMade, 1);
  for (let i = 0; i < total + 2; i++) step(0.03);
  assert.equal(e.warming, 0);
  const made = ctx.buffersMade;
  await e.play(0, 0);
  for (let i = 0; i < 12; i++) step(0.1);
  const plucks = ctx.started.filter((s) => s.kind === 'buffer');
  assert.ok(plucks.length >= 6, `plucks ${plucks.length}`);
  // 都算好了：播放時不用再算
  assert.equal(ctx.buffersMade, made);
});

test('和弦聲還沒準備好：先只有節拍器，不在播放中同步算音', async () => {
  const { e, ctx, step } = setup({ chordSound: true, bpm: 120 });
  e.prime();
  e.setStrumSong(song());
  await e.play(0, 0);
  step(0.025);
  assert.equal(ctx.started.filter((s) => s.kind === 'buffer').length, 0);
  assert.ok(ctx.started.some((s) => s.kind === 'osc'));
  assert.ok(ctx.buffersMade <= 1);
});

test('離開頁面：停下來、拔掉輸出，不碰共用的 AudioContext', async () => {
  const { e, ctx, step } = setup();
  await e.play(0, 0);
  step(0.5);
  e.dispose();
  assert.equal(e.playing, false);
  assert.equal(ctx.state, 'running');
});

test('算音很慢時：算完一個音先休息一樣久，觸控與畫面才有機會跑（不一個接一個算到全部算完）', () => {
  const { e, ctx, step, block } = setup({ chordSound: true });
  slowRender(ctx, block, 0.3);
  e.prime();
  e.setStrumSong(song());
  step(0.03);
  assert.equal(ctx.buffersMade, 1);
  // 上一個音花了 0.3 秒：接下來 0.3 秒內不再算
  for (let i = 0; i < 9; i++) step(0.03);
  assert.equal(ctx.buffersMade, 1);
  step(0.03);
  step(0.03);
  assert.equal(ctx.buffersMade, 2);
});

test('播放中背景算音卡住 JS：節拍器先排好那段時間，嘀嗒不會晚到', async () => {
  const { e, ctx, step, block } = setup({ chordSound: true, bpm: 120 });
  slowRender(ctx, block, 0.3);
  e.prime();
  e.setStrumSong(song());
  step(0.03);
  await e.play(0, 0);
  for (let i = 0; i < 120; i++) step(0.03);
  assert.ok(e.warming > 0, '還在算');
  const ticks = clicks(ctx).map((c) => c.when);
  assert.ok(ticks.length >= 6, `clicks ${ticks.length}`);
  // 120 BPM：每一下剛好隔 0.5 秒（晚排的嘀嗒會被往後推，間隔就不對）
  for (let i = 1; i < ticks.length; i++) assert.ok(Math.abs(ticks[i] - ticks[i - 1] - 0.5) < 1e-6, `click ${i}: ${ticks[i] - ticks[i - 1]}`);
});
