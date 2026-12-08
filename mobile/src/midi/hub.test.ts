import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MidiHub, type MidiEvent } from '@arpeglow/midi-core/midiDevice';
import { createFakeMidiAccess, FAKE_INPUT_ID, FAKE_OUTPUT_ID } from './fakeAccess';
import { connectMidi, MemoryStorage } from './hub';

test('the fake access attaches to MidiHub: one input is picked automatically, notes arrive as device input', async () => {
  const hub = new MidiHub(new MemoryStorage(), 'idle');
  const fake = createFakeMidiAccess(() => 123);
  await connectMidi(hub, () => Promise.resolve(fake));
  const snap = hub.getSnapshot();
  assert.equal(snap.status, 'ready');
  assert.equal(snap.inputId, FAKE_INPUT_ID);
  assert.deepEqual(snap.outputs.map((o) => o.id), [FAKE_OUTPUT_ID]);

  const got: [MidiEvent, number, string][] = [];
  hub.onInput((e, t, s) => got.push([e, t, s]));
  fake.noteOn(60, 100);
  assert.deepEqual([...hub.getSnapshot().sounding], [60]);
  fake.noteOff(60);
  assert.equal(got.length, 2);
  assert.equal(got[0][0].type, 'noteon');
  assert.equal(got[0][1], 123);
  assert.equal(got[0][2], 'device');
  assert.equal(hub.getSnapshot().sounding.size, 0);
});

test('unplug / plug: the input is dropped and re-bound', async () => {
  const hub = new MidiHub(new MemoryStorage(), 'idle');
  const fake = createFakeMidiAccess();
  await connectMidi(hub, () => Promise.resolve(fake));
  fake.noteOn(64);
  fake.unplug();
  assert.equal(hub.getSnapshot().inputId, null);
  assert.equal(hub.getSnapshot().sounding.size, 0); // keys reset with the device
  fake.noteOn(65); // nothing: unplugged
  assert.equal(hub.getSnapshot().sounding.size, 0);
  fake.plug();
  assert.equal(hub.getSnapshot().inputId, FAKE_INPUT_ID);
});

test('the selected output receives what is sent', async () => {
  const hub = new MidiHub(new MemoryStorage(), 'idle');
  const fake = createFakeMidiAccess();
  await connectMidi(hub, () => Promise.resolve(fake));
  hub.selectOutput(FAKE_OUTPUT_ID);
  hub.getOutput()!.send([0x90, 60, 64], 5);
  assert.deepEqual(fake.sent, [{ data: [0x90, 60, 64], timestamp: 5 }]);
});

test('a failing provider sets status denied; connect is idempotent once ready', async () => {
  const hub = new MidiHub(null, 'idle');
  await connectMidi(hub, () => Promise.reject(new Error('no')));
  assert.equal(hub.getSnapshot().status, 'denied');
  assert.match(hub.getSnapshot().error ?? '', /no/);
  const hub2 = new MidiHub(null, 'idle');
  let calls = 0;
  const p = () => (calls++, Promise.resolve(createFakeMidiAccess()));
  await connectMidi(hub2, p);
  await connectMidi(hub2, p);
  assert.equal(calls, 1);
});
