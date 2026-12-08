import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Note } from '@arpeglow/midi-core/note';
import { Player } from './player';
import { findOnset, nearestSample, sampleList, type PianoSamples } from './samples';
import { FakeContext, FakeTimers, fakeBuffer, type FakeBufferSource } from '../testing/fakeAudio';

const n = (pitch: number, start: number, duration = 0.5): Note => ({ pitch, start, duration, velocity: 0.5 });

function setup(piano = false) {
  const ctx = new FakeContext();
  const timers = new FakeTimers();
  const p = new Player(ctx, timers);
  if (piano) p.setPiano({ samples: sampleList().map((s) => ({ pitch: s.pitch, buffer: fakeBuffer(), offset: 0.01 })) });
  return { ctx, timers, p };
}

test('sample list: 30 files from A0 to C8 every minor third', () => {
  const list = sampleList();
  assert.equal(list.length, 30);
  assert.deepEqual(list[0], { pitch: 21, file: 'A0.mp3' });
  assert.deepEqual(list.at(-1), { pitch: 108, file: 'C8.mp3' });
  assert.ok(list.some((s) => s.file === 'C4.mp3' && s.pitch === 60));
  assert.ok(list.some((s) => s.file === 'Fs4.mp3' && s.pitch === 66));
});

test('nearestSample and findOnset', () => {
  const piano: PianoSamples = { samples: sampleList().map((s) => ({ pitch: s.pitch, buffer: fakeBuffer(), offset: 0 })) };
  assert.equal(nearestSample(piano, 61).pitch, 60);
  assert.equal(nearestSample(piano, 62).pitch, 63);
  assert.equal(nearestSample(piano, 108).pitch, 108);
  const onset = findOnset(fakeBuffer(5, 1000, 0.25));
  assert.ok(onset > 0.24 && onset < 0.26, String(onset));
});

test('schedules only the look-ahead window, then more on each tick', async () => {
  const { ctx, timers, p } = setup(true);
  const notes = [n(60, 0), n(62, 0.3), n(64, 1), n(65, 2)];
  await p.play(notes, 3, 0);
  assert.equal(ctx.started.length, 2); // 0 and 0.3 are within 0.4 s
  assert.ok(Math.abs(ctx.started[0].when - 0.05) < 1e-9);
  ctx.currentTime = 0.75;
  timers.tick();
  assert.equal(ctx.started.length, 3);
  assert.ok(Math.abs(ctx.started[2].when - 1.05) < 1e-9);
  assert.ok(Math.abs(p.position - 0.7) < 1e-9);
});

test('speed: song time runs faster, notes are scheduled closer together and held shorter', async () => {
  const { ctx, p } = setup(true);
  p.setSpeed(2);
  await p.play([n(60, 0, 1), n(62, 0.6, 1)], 5, 0);
  // look-ahead 0.4 audio s = 0.8 song s at 2×
  assert.equal(ctx.started.length, 2);
  assert.ok(Math.abs(ctx.started[1].when - (0.05 + 0.3)) < 1e-9);
  // held 1 s of song = 0.5 s of audio, plus the release tail
  const stopAt = (ctx.started[0] as FakeBufferSource).stopAt!;
  assert.ok(Math.abs(stopAt - (0.05 + 0.5 + 0.12 * 6)) < 1e-9, String(stopAt));
  ctx.currentTime = 1.05;
  assert.ok(Math.abs(p.position - 2) < 1e-9);
});

test('changing speed while playing continues from the same position', async () => {
  const { ctx, p } = setup(true);
  await p.play([n(60, 0), n(62, 4)], 10, 0);
  ctx.currentTime = 1.05; // 1 s in
  p.setSpeed(0.5);
  await Promise.resolve();
  assert.ok(Math.abs(p.position - 1) < 1e-9);
  ctx.currentTime += 0.05 + 2; // 2 audio s at half speed = 1 song s
  assert.ok(Math.abs(p.position - 2) < 1e-6, String(p.position));
});

test('starting mid-note continues the sample from the right offset; ended notes are not replayed', async () => {
  const { ctx, p } = setup(true);
  await p.play([n(60, 0, 0.5), n(62, 0.5, 2)], 5, 1);
  assert.equal(ctx.started.length, 1);
  const s = ctx.started[0] as FakeBufferSource;
  assert.ok(Math.abs((s.offset ?? 0) - (0.01 + 0.5 * 2 ** (-1 / 12))) < 1e-9); // 62 uses sample 63
});

test('stop() stops scheduled voices; play stops at the end and calls onEnded', async () => {
  const { ctx, timers, p } = setup();
  let ended = 0;
  p.onEnded = () => ended++;
  await p.play([n(60, 0), n(62, 0.1)], 1, 0);
  assert.equal(ctx.started[0].kind, 'osc'); // no samples: synth voice
  p.stop();
  assert.ok(ctx.started.every((s) => s.stoppedEarly));
  assert.equal(p.playing, false);
  await p.play([n(60, 0)], 1, 0);
  ctx.currentTime = 2;
  timers.tick();
  assert.equal(ended, 1);
  assert.equal(p.playing, false);
  assert.equal(p.position, 1);
});

test('liveOn / liveOff: a held key rings until released, a second press retriggers', () => {
  const { ctx, p } = setup(true);
  p.liveOn(60, 0.7);
  p.liveOn(60, 0.7);
  assert.equal(ctx.started.length, 2);
  ctx.currentTime = 1;
  p.liveOff(60);
  const last = ctx.started[1] as FakeBufferSource;
  assert.ok(Math.abs((last.stopAt ?? 0) - (1 + 0.72)) < 1e-9);
});
