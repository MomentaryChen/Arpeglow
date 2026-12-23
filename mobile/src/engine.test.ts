import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import type { Midi as MidiType } from '@tonejs/midi';
import { MidiHub } from '@arpeglow/midi-core/midiDevice';
import type { Note } from '@arpeglow/midi-core/note';
import { assumedTiming } from '@arpeglow/midi-core/timing';
import { demoMidiBytes, demoNotes, demoSong, DEMO_NAME } from './demoSong';
import { Engine, type Song } from './engine';
import { createFakeMidiAccess } from './midi/fakeAccess';
import { connectMidi, MemoryStorage } from './midi/hub';
import { songInfo } from './songInfo';
import { FakeContext, FakeTimers } from './testing/fakeAudio';

const { Midi } = createRequire(import.meta.url)('@tonejs/midi') as { Midi: typeof MidiType };

const n = (pitch: number, start: number, duration = 0.4): Note => ({ pitch, start, duration, velocity: 0.8 });

function song(notes: Note[], duration = 5): Song {
  return { name: 't', parsed: { notes, duration, tracks: 1, drumNotes: 0, timing: assumedTiming(), pedal: [] } };
}

async function setup(notes: Note[], duration = 5) {
  const ctx = new FakeContext();
  const hub = new MidiHub(new MemoryStorage(), 'idle');
  const fake = createFakeMidiAccess();
  await connectMidi(hub, () => Promise.resolve(fake));
  let now = 1000;
  const e = new Engine(song(notes, duration), { ctx, hub, now: () => now, timers: new FakeTimers(), fake: () => fake });
  return { e, ctx, hub, fake, setNow: (t: number) => (now = t) };
}

test('listen mode: play / pause follow the audio clock; seek moves the position', async () => {
  const { e, ctx } = await setup([n(60, 0), n(62, 1)]);
  await e.toggle();
  assert.equal(e.getSnapshot().running, true);
  ctx.currentTime = 1.05;
  assert.ok(Math.abs(e.position - 1) < 1e-9);
  await e.toggle();
  assert.equal(e.getSnapshot().running, false);
  e.seek(3);
  assert.equal(e.position, 3);
  e.setSpeed(0.5);
  assert.equal(e.getSnapshot().speed, 0.5);
});

test('practice: the clock stops at the next step and continues once it is played on the screen keyboard', async () => {
  const { e } = await setup([n(60, 0.5), n(64, 0.5), n(67, 1.5)]);
  e.startPractice('both');
  assert.equal(e.getSnapshot().mode, 'practice');
  let t = 0;
  for (let i = 0; i < 120; i++) e.frame((t += 16));
  assert.ok(Math.abs(e.position - 0.5) < 1e-9, String(e.position)); // waiting at the first chord
  assert.equal(e.waiting, true);

  e.pressScreenKey(61); // wrong
  assert.deepEqual([...e.currentPractice!.wrong], [61]);
  e.releaseScreenKey(61);
  assert.equal(e.currentPractice!.wrong.size, 0);
  e.pressScreenKey(60);
  e.pressScreenKey(64); // chord complete
  assert.equal(e.currentPractice!.idx, 1);
  e.releaseScreenKey(60);
  e.releaseScreenKey(64);
  for (let i = 0; i < 30; i++) e.frame((t += 16));
  assert.ok(e.position > 0.5 && e.position <= 1.5);
  const stats = e.getSnapshot().stats!;
  assert.equal(stats.correct, 2);
  assert.equal(stats.wrong, 1);
});

test('practice: a microphone note is judged and the engine does not sound it again', async () => {
  const { e, ctx, hub } = await setup([n(60, 0)]);
  e.startPractice();
  hub.handle([0x90, 60, 80], 0, 'mic');
  assert.equal(e.currentPractice!.idx, 1);
  assert.equal(ctx.started.length, 0);
  hub.handle([0x80, 60, 0], 0, 'mic');
  assert.equal(ctx.started.length, 0);
  e.dispose();
});

test('practice: a MIDI device (the fake access) is judged the same way and is sounded by the player', async () => {
  const { e, fake, ctx } = await setup([n(60, 0.2), n(62, 0.4)]);
  e.startPractice('both');
  fake.noteOn(60);
  assert.equal(ctx.started.length, 1); // built-in piano sound for the device
  fake.noteOff(60);
  assert.equal(e.currentPractice!.idx, 1);
  assert.ok(e.position >= 0.2); // played ahead of the line: jumped to the step
  fake.noteOn(62);
  assert.equal(e.getSnapshot().finished, true);
});

test('practice: the demo player plays each step through the fake device until the song ends', async () => {
  const { e } = await setup([n(60, 0.2), n(64, 0.5), n(67, 0.5), n(72, 1)], 2);
  e.startPractice('both');
  e.setDemoPlayer(true);
  let t = 0;
  for (let i = 0; i < 400 && e.getSnapshot().running; i++) e.frame((t += 16));
  const snap = e.getSnapshot();
  assert.equal(snap.finished, true);
  assert.equal(snap.stats!.correct, 4);
  assert.equal(snap.stats!.wrong, 0);
  assert.equal(e.position, 2);
  assert.equal(e.liveKeys.size, 0); // every demo key was released
});

test('practice: one hand only, seek resets the statistics, stop returns to listen mode', async () => {
  const { e } = await setup([n(48, 0.2), n(72, 0.2), n(50, 1), n(74, 1)]);
  e.startPractice('right');
  assert.deepEqual(e.currentPractice!.steps.map((s) => s.pitches), [[72], [74]]);
  e.pressScreenKey(48); // other hand: ignored
  assert.equal(e.getSnapshot().stats!.wrong, 0);
  e.pressScreenKey(72);
  assert.equal(e.currentPractice!.idx, 1);
  e.seek(0);
  assert.equal(e.currentPractice!.idx, 0);
  assert.equal(e.getSnapshot().stats!.correct, 0);
  e.chooseHand('left');
  assert.equal(e.getSnapshot().hand, 'left');
  e.stopPractice();
  assert.equal(e.getSnapshot().mode, 'listen');
  assert.equal(e.currentPractice, null);
});

test('practice: ukulele melody folds pitch 48 to 60, and pressing 60 completes the step', async () => {
  const { e } = await setup([n(48, 0.2)]);
  e.chooseInstrument('ukulele');
  e.chooseMethod('melody');
  e.startPractice();
  assert.equal(e.getSnapshot().instrument, 'ukulele');
  assert.equal(e.getSnapshot().method, 'melody');
  assert.deepEqual(e.currentPractice!.current?.pitches, [60]);
  e.pressScreenKey(60);
  assert.equal(e.currentPractice!.idx, 1);
  assert.equal(e.getSnapshot().finished, true);
});

test('screen keys feed the hub as source "screen" and are not sounded twice', async () => {
  const { e, hub, ctx } = await setup([n(60, 0)]);
  const sources: string[] = [];
  hub.onInput((_e, _t, s) => sources.push(s));
  e.pressScreenKey(60);
  e.pressScreenKey(60);
  assert.deepEqual([...e.liveKeys], [60]);
  e.releaseScreenKey(60);
  assert.deepEqual(sources, ['screen', 'screen']);
  assert.equal(ctx.started.length, 1);
  e.dispose();
});

test('unplugging the piano releases what was held: wrong key cleared, note stopped, pedal up', async () => {
  const { e, fake, hub, ctx } = await setup([n(60, 0)]);
  e.startPractice();
  fake.emit([0xb0, 64, 127]);
  fake.noteOn(61);
  assert.deepEqual([...e.currentPractice!.wrong], [61]);
  const before = e.getSnapshot().practiceVersion;
  fake.unplug();
  assert.deepEqual([...e.currentPractice!.wrong], []);
  assert.ok(e.getSnapshot().practiceVersion > before, 'the stage redraws without the red key');
  assert.ok(ctx.started[0].stopAt! < 2, `stopped at ${ctx.started[0].stopAt}`);
  assert.equal(hub.getSnapshot().pedal, false);
  e.dispose();
});

test('demo song round-trips through a MIDI file and parseMidiBytes', () => {
  const bytes = demoMidiBytes(Midi);
  assert.equal(bytes[0], 0x4d); // "MThd"
  const parsed = demoSong(Midi);
  const src = demoNotes();
  assert.equal(parsed.notes.length, src.length);
  assert.equal(parsed.tracks, 2);
  for (let i = 0; i < src.length; i++) {
    assert.equal(parsed.notes[i].pitch, src[i].pitch);
    assert.ok(Math.abs(parsed.notes[i].start - src[i].start) < 0.01);
  }
  assert.equal(Math.round(parsed.timing.tempos[0].bpm), 96);
  const info = songInfo(parsed);
  assert.ok(info.some((r) => r.label === '速度' && r.value.startsWith('96 BPM')));
  assert.ok(info.some((r) => r.label === '拍號' && r.value === '4/4'));
  assert.ok(info.some((r) => r.label === '音域' && r.value === 'G2–G4'));
  assert.ok(DEMO_NAME.length > 0);
});
