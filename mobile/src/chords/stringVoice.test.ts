import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AudioNodeLike, BufferContextLike } from '../audio/types';
import { chordShape } from '@arpeglow/midi-core/chordShapes';
import {
  activeStringVoices,
  cachedStringBuffers,
  MAX_CACHED_BUFFERS,
  MAX_VOICES,
  playChuck,
  playString,
  playStrum,
  soundingStringVoices,
  stopAllStringVoices,
  warmStringVoice,
} from './stringVoice.ts';

/** 最小的假 AudioContext：只記錄排程，不出聲 */
class FakeParam {
  value = 1;
  events: [string, number, number][] = [];
  setValueAtTime(v: number, t: number) {
    this.events.push(['set', v, t]);
  }
  linearRampToValueAtTime(v: number, t: number) {
    this.events.push(['ramp', v, t]);
  }
  setTargetAtTime(v: number, t: number) {
    this.events.push(['target', v, t]);
  }
  cancelScheduledValues(t: number) {
    this.events.push(['cancel', 0, t]);
  }
}
class FakeNode {
  connected: unknown[] = [];
  connect(n: unknown) {
    this.connected.push(n);
    return n;
  }
  disconnect() {
    this.connected = [];
  }
}
class FakeSource extends FakeNode {
  buffer: { duration: number } | null = null;
  startAt: number | null = null;
  stopAt: number | null = null;
  onended: (() => void) | null = null;
  start(t: number) {
    this.startAt = t;
  }
  stop(t: number) {
    this.stopAt = t;
  }
}
class FakeCtx {
  currentTime = 10;
  sampleRate = 16000;
  sources: FakeSource[] = [];
  gains: (FakeNode & { gain: FakeParam })[] = [];
  buffersMade = 0;
  createBuffer(_ch: number, length: number, rate: number) {
    this.buffersMade++;
    return { duration: length / rate, copyToChannel() {} };
  }
  createBufferSource() {
    const s = new FakeSource();
    this.sources.push(s);
    return s;
  }
  createGain() {
    const g = Object.assign(new FakeNode(), { gain: new FakeParam() });
    this.gains.push(g);
    return g;
  }
  /** 模擬某個聲部播完 */
  end(s: FakeSource) {
    s.onended?.();
  }
}

const mk = () => {
  const ctx = new FakeCtx();
  return { ctx, c: ctx as unknown as BufferContextLike, dest: new FakeNode() as unknown as AudioNodeLike };
};

test('下刷 C：五根弦照順序排在 when 之後，間隔平均，x 的弦不彈', () => {
  const { ctx, c, dest } = mk();
  const shape = chordShape('C', 'guitar')!;
  const voices = playStrum(c, dest, { shape, direction: 'down', when: 11, strumMs: 40, velocity: 0.9 });
  assert.equal(voices.length, 5);
  assert.deepEqual(
    voices.map((v) => v.string),
    [1, 2, 3, 4, 5],
  );
  assert.deepEqual(
    ctx.sources.map((s) => +s.startAt!.toFixed(4)),
    [11, 11.01, 11.02, 11.03, 11.04],
  );
  // 每個聲部：source → gain → destination
  for (const g of ctx.gains) assert.deepEqual(g.connected, [dest]);
});

test('上刷由 1 弦往回；過去的時間會被拉到現在', () => {
  const { ctx, c, dest } = mk();
  const shape = chordShape('C', 'ukulele')!;
  const voices = playStrum(c, dest, { shape, direction: 'up', when: 3 });
  assert.deepEqual(
    voices.map((v) => v.string),
    [3, 2, 1, 0],
  );
  assert.equal(ctx.sources[0].startAt, 10);
});

test('同一根弦再撥：前一個音在新音開始時悶掉', () => {
  const { ctx, c, dest } = mk();
  playString(c, dest, { instrument: 'guitar', pitch: 40, string: 0, when: 10 });
  playString(c, dest, { instrument: 'guitar', pitch: 42, string: 0, when: 10.5 });
  const firstGain = ctx.gains[0].gain.events;
  assert.ok(firstGain.some(([k, v, t]) => k === 'target' && v === 0 && t === 10.5), JSON.stringify(firstGain));
  assert.ok(ctx.sources[0].stopAt! > 10.5 && ctx.sources[0].stopAt! < 10.6);
  assert.equal(soundingStringVoices(c), 1);
  // 不同弦不互相影響
  playString(c, dest, { instrument: 'guitar', pitch: 45, string: 1, when: 10.5 });
  assert.equal(soundingStringVoices(c), 2);
});

test('播完就斷開節點，不留下聲部', () => {
  const { ctx, c, dest } = mk();
  playStrum(c, dest, { shape: chordShape('G', 'guitar')! });
  assert.equal(activeStringVoices(c), 6);
  for (const s of ctx.sources) ctx.end(s);
  assert.equal(activeStringVoices(c), 0);
  for (const s of ctx.sources) assert.deepEqual(s.connected, []);
  for (const g of ctx.gains) assert.deepEqual(g.connected, []);
});

test(`聲部上限 ${MAX_VOICES}：超過就悶掉最舊的`, () => {
  const { ctx, c, dest } = mk();
  for (let i = 0; i < MAX_VOICES + 6; i++) playString(c, dest, { instrument: 'guitar', pitch: 50, when: 10 + i * 0.01 });
  assert.equal(soundingStringVoices(c), MAX_VOICES);
  assert.ok(ctx.gains[0].gain.events.some(([k]) => k === 'target'));
  assert.ok(!ctx.gains[MAX_VOICES + 5].gain.events.some(([k]) => k === 'target'));
});

test('duration：時間到就淡出、提早停', () => {
  const { ctx, c, dest } = mk();
  const v = playString(c, dest, { instrument: 'ukulele', pitch: 69, when: 10, duration: 0.5 });
  assert.ok(Math.abs(v.end - 10.55) < 1e-9);
  assert.ok(Math.abs(ctx.sources[0].stopAt! - 10.55) < 1e-9);
});

test('波形快取：同一個音只算一次，有上限', () => {
  const { ctx, c, dest } = mk();
  playString(c, dest, { instrument: 'guitar', pitch: 40 });
  playString(c, dest, { instrument: 'guitar', pitch: 40 });
  assert.equal(ctx.buffersMade, 1);
  // 力度層不同、材質不同是不同的波形
  playString(c, dest, { instrument: 'guitar', pitch: 40, velocity: 0.2 });
  playString(c, dest, { instrument: 'guitar', pitch: 40, timbre: 'nylon' });
  assert.equal(ctx.buffersMade, 3);
  warmStringVoice(c, 'ukulele', Array.from({ length: 60 }, (_, i) => 40 + i));
  assert.equal(cachedStringBuffers(c), MAX_CACHED_BUFFERS);
});

test('悶音刷：把還在響的同一樂器的弦悶掉', () => {
  const { ctx, c, dest } = mk();
  playStrum(c, dest, { shape: chordShape('C', 'guitar')!, when: 10 });
  playString(c, dest, { instrument: 'ukulele', pitch: 60, when: 10 });
  playChuck(c, dest, { instrument: 'guitar', when: 10.5 });
  assert.equal(soundingStringVoices(c), 2); // 烏克麗麗的音 + chuck 本身
  stopAllStringVoices(c);
  assert.equal(soundingStringVoices(c), 0);
  assert.ok(ctx.sources.every((s) => s.stopAt != null));
});

test('換和弦：新按法不彈的弦（x），上一個和弦留下的音也悶掉', () => {
  const { ctx, c, dest } = mk();
  playStrum(c, dest, { shape: chordShape('G', 'guitar')!, when: 10 }); // 320003：六根都彈
  playStrum(c, dest, { shape: chordShape('C', 'guitar')!, when: 11 }); // x32010：6 弦不彈
  const low = ctx.gains[0].gain.events;
  assert.ok(low.some(([k, v, t]) => k === 'target' && v === 0 && t === 11), JSON.stringify(low));
  assert.equal(soundingStringVoices(c), 5);
});

test('增益的預設值就是聲部的音量（開始前被悶掉也不會跳到 1）', () => {
  const { ctx, c, dest } = mk();
  playString(c, dest, { instrument: 'guitar', pitch: 40, velocity: 0.8 });
  assert.ok(ctx.gains[0].gain.value < 0.5);
});
