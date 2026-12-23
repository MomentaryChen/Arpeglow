import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MidiHub, type MidiEvent } from '@arpeglow/midi-core/midiDevice';
import { MIDIAccess, type NativeMessagesEvent, type NativeMidiBridge, type NativePortInfo } from './access';

const OFFSET = 1000; // JS clock = native clock + 1000 ms

class FakeNative implements NativeMidiBridge {
  t = 50; // native ms
  ports: NativePortInfo[] = [];
  calls: string[] = [];
  sent: { id: string; data: number[]; timestamp: number }[] = [];
  openOutputResolvers: (() => void)[] = [];
  autoOpenOutput = true;
  private listeners = new Map<string, Set<(e: any) => void>>();

  nowMs = () => this.t;
  getPorts = () => this.ports.map((p) => ({ ...p }));
  openInput = async (id: string) => void this.calls.push(`openInput ${id}`);
  closeInput = async (id: string) => void this.calls.push(`closeInput ${id}`);
  openOutput = (id: string) => {
    this.calls.push(`openOutput ${id}`);
    if (this.autoOpenOutput) return Promise.resolve();
    return new Promise<void>((r) => this.openOutputResolvers.push(r));
  };
  closeOutput = async (id: string) => void this.calls.push(`closeOutput ${id}`);
  send = (id: string, data: number[], timestamp: number) => void this.sent.push({ id, data, timestamp });
  flush = (id: string) => void this.calls.push(`flush ${id}`);
  addListener(event: string, fn: (e: any) => void) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(fn);
    return { remove: () => this.listeners.get(event)!.delete(fn) };
  }
  emit(event: 'onMidiMessages', e: NativeMessagesEvent): void;
  emit(event: 'onPortsChanged'): void;
  emit(event: string, e: unknown = {}) {
    for (const fn of this.listeners.get(event) ?? []) fn(e);
  }
  listenerCount() {
    let n = 0;
    for (const s of this.listeners.values()) n += s.size;
    return n;
  }
}

const piano: NativePortInfo = { id: 'in-1', name: 'Digital Piano', manufacturer: 'Yamaha', type: 'input' };
const pianoOut: NativePortInfo = { id: 'out-1', name: 'Digital Piano', manufacturer: 'Yamaha', type: 'output' };

function setup(ports: NativePortInfo[] = [piano, pianoOut]) {
  const native = new FakeNative();
  native.ports = ports;
  const now = () => native.t + OFFSET;
  const warnings: string[] = [];
  const access = new MIDIAccess(native, { now, warn: (m) => warnings.push(m) });
  return { native, access, warnings };
}

const flush = () => new Promise((r) => setImmediate(r));

test('lists ports with Web MIDI fields', () => {
  const { access } = setup();
  const [i] = access.inputs.values();
  const [o] = access.outputs.values();
  assert.deepEqual(
    { id: i.id, name: i.name, manufacturer: i.manufacturer, state: i.state, type: i.type, connection: i.connection },
    { id: 'in-1', name: 'Digital Piano', manufacturer: 'Yamaha', state: 'connected', type: 'input', connection: 'closed' },
  );
  assert.equal(o.type, 'output');
  assert.equal(access.sysexEnabled, false);
});

test('setting onmidimessage opens the input; messages are parsed and timestamps converted', async () => {
  const { native, access } = setup();
  const input = access.inputs.get('in-1')!;
  const got: { data: number[]; timeStamp: number }[] = [];
  input.onmidimessage = (e) => got.push({ data: [...e.data!], timeStamp: e.timeStamp });
  await flush();
  assert.deepEqual(native.calls, ['openInput in-1']);
  native.emit('onMidiMessages', {
    id: 'in-1',
    packets: [
      { timestamp: 40, data: [0x90, 60, 100, 64, 90] }, // running status
      { timestamp: 45, data: [0xf8, 0x80, 60, 0] },
    ],
  });
  assert.deepEqual(got, [
    { data: [0x90, 60, 100], timeStamp: 1040 },
    { data: [0x90, 64, 90], timeStamp: 1040 },
    { data: [0x80, 60, 0], timeStamp: 1045 },
  ]);
  // messages for other ports or after closing are ignored
  native.emit('onMidiMessages', { id: 'nope', packets: [{ timestamp: 1, data: [0x90, 1, 1] }] });
  input.onmidimessage = null;
  await flush();
  assert.deepEqual(native.calls, ['openInput in-1', 'closeInput in-1']);
  native.emit('onMidiMessages', { id: 'in-1', packets: [{ timestamp: 1, data: [0x90, 1, 1] }] });
  assert.equal(got.length, 3);
});

test('hot-plug: statechange, stable port objects, reopen on reconnect', async () => {
  const { native, access } = setup([pianoOut]);
  const events: string[] = [];
  access.onstatechange = (e) => events.push(`${e.port.id} ${e.port.state}`);
  native.ports = [piano, pianoOut];
  native.emit('onPortsChanged');
  assert.deepEqual(events, ['in-1 connected']);
  const input = access.inputs.get('in-1')!;
  input.onmidimessage = () => {};
  await flush();

  native.ports = [pianoOut];
  native.emit('onPortsChanged');
  assert.deepEqual(events, ['in-1 connected', 'in-1 disconnected']);
  assert.equal(access.inputs.get('in-1'), input, 'same object stays in the map');
  assert.equal(input.state, 'disconnected');
  assert.equal(input.connection, 'pending');

  native.ports = [{ ...piano, name: 'Digital Piano 2' }, pianoOut];
  native.emit('onPortsChanged');
  await flush();
  assert.equal(access.inputs.get('in-1'), input);
  assert.equal(input.state, 'connected');
  assert.equal(input.name, 'Digital Piano 2');
  assert.equal(input.connection, 'open');
  assert.deepEqual(native.calls, ['openInput in-1', 'openInput in-1']);
  // unchanged list: no events
  native.emit('onPortsChanged');
  assert.equal(events.length, 3);
});

test('a replug JS never saw (unchanged port list) re-opens open ports natively', async () => {
  const { native, access } = setup();
  access.inputs.get('in-1')!.onmidimessage = () => {};
  access.outputs.get('out-1')!.send([0x90, 60, 1]);
  await flush();
  native.calls = [];
  native.emit('onPortsChanged'); // same list: removed and re-added before JS ran
  await flush();
  assert.deepEqual(native.calls.sort(), ['openInput in-1', 'openOutput out-1']);
  // closed ports are left alone
  access.inputs.get('in-1')!.onmidimessage = null;
  await flush();
  native.calls = [];
  native.emit('onPortsChanged');
  await flush();
  assert.deepEqual(native.calls, ['openOutput out-1']);
});

test('native may report a port as disconnected explicitly', () => {
  const { native, access } = setup();
  native.ports = [{ ...piano, state: 'disconnected' }, pianoOut];
  native.emit('onPortsChanged');
  assert.equal(access.inputs.get('in-1')!.state, 'disconnected');
});

test('output: queued until open, then sent in order; timestamps converted; past = now', async () => {
  const { native, access } = setup();
  native.autoOpenOutput = false;
  const out = access.outputs.get('out-1')!;
  out.send([0x90, 60, 100]);
  out.send(new Uint8Array([0x80, 60, 0]), 1000 + 80); // native 80 (future)
  assert.equal(out.connection, 'pending');
  assert.deepEqual(native.sent, []);
  assert.deepEqual(native.calls, ['openOutput out-1']);
  native.openOutputResolvers[0]();
  await flush();
  assert.equal(out.connection, 'open');
  out.send([0xb0, 64, 0, 0xf8], 1000 + 10); // in the past → now
  assert.deepEqual(native.sent, [
    { id: 'out-1', data: [0x90, 60, 100], timestamp: 0 },
    { id: 'out-1', data: [0x80, 60, 0], timestamp: 80 },
    { id: 'out-1', data: [0xb0, 64, 0], timestamp: 0 },
  ]);
  assert.deepEqual(native.calls, ['openOutput out-1']);
});

test('output: clear() drops the local queue and flushes native', async () => {
  const { native, access } = setup();
  native.autoOpenOutput = false;
  const out = access.outputs.get('out-1')!;
  out.send([0x90, 60, 100], 2000);
  out.clear();
  native.openOutputResolvers[0]();
  await flush();
  assert.deepEqual(native.sent, []);
  out.clear();
  assert.deepEqual(native.calls, ['openOutput out-1', 'flush out-1']);
});

test('output: sending to a disconnected port throws; reconnect reopens on next send', async () => {
  const { native, access } = setup();
  const out = access.outputs.get('out-1')!;
  out.send([0x90, 60, 100]);
  await flush();
  native.ports = [piano];
  native.emit('onPortsChanged');
  assert.throws(() => out.send([0x80, 60, 0]));
  native.ports = [piano, pianoOut];
  native.emit('onPortsChanged');
  out.send([0x80, 60, 0]);
  await flush();
  assert.deepEqual(native.calls, ['openOutput out-1', 'openOutput out-1']);
  assert.equal(native.sent.length, 2);
});

test('output: a failed open warns and drops the queue', async () => {
  const { native, access, warnings } = setup();
  native.openOutput = () => Promise.reject(new Error('busy'));
  const out = access.outputs.get('out-1')!;
  out.send([0x90, 60, 100]);
  await flush();
  assert.equal(out.connection, 'closed');
  assert.equal(native.sent.length, 0);
  assert.equal(warnings.length, 1);
});

test('dispose removes native listeners and closes ports', async () => {
  const { native, access } = setup();
  access.inputs.get('in-1')!.onmidimessage = () => {};
  access.outputs.get('out-1')!.send([0x90, 60, 1]);
  await flush();
  access.dispose();
  await flush();
  assert.equal(native.listenerCount(), 0);
  assert.ok(native.calls.includes('closeInput in-1'));
  assert.ok(native.calls.includes('closeOutput out-1'));
});

test('works with midi-core MidiHub: auto-select, input events, output, hot-plug', async () => {
  const { native, access } = setup();
  const store = new Map<string, string>();
  const hub = new MidiHub({ getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) }, 'idle');
  const got: [MidiEvent, number][] = [];
  hub.onInput((e, ts) => got.push([e, ts]));
  hub.attach(access);
  await flush();
  let s = hub.getSnapshot();
  assert.equal(s.status, 'ready');
  assert.equal(s.inputId, 'in-1', 'the only input is picked automatically');
  assert.deepEqual(s.inputs, [{ id: 'in-1', name: 'Digital Piano' }]);

  native.emit('onMidiMessages', { id: 'in-1', packets: [{ timestamp: 70, data: [0x90, 60, 127, 0xb0, 64, 127] }] });
  assert.deepEqual(got[0], [{ type: 'noteon', pitch: 60, velocity: 1, channel: 0 }, 1070]);
  assert.deepEqual([...hub.getSnapshot().sounding], [60]);
  assert.equal(hub.getSnapshot().pedal, true);

  hub.selectOutput('out-1');
  hub.getOutput()!.send([0x90, 61, 64], 1100);
  await flush();
  assert.deepEqual(native.sent, [{ id: 'out-1', data: [0x90, 61, 64], timestamp: 100 }]);

  // unplug: input released and keys reset; plug back: re-attached by id
  native.ports = [pianoOut];
  native.emit('onPortsChanged');
  s = hub.getSnapshot();
  assert.equal(s.inputId, null);
  assert.deepEqual(s.inputs, []);
  // the key and pedal held at that moment are released for the listeners
  assert.deepEqual(got.slice(2).map(([e]) => e), [
    { type: 'sustain', down: false, value: 0, channel: 0 },
    { type: 'noteoff', pitch: 60, channel: 0 },
  ]);
  native.ports = [piano, pianoOut];
  native.emit('onPortsChanged');
  await flush();
  assert.equal(hub.getSnapshot().inputId, 'in-1');
  native.emit('onMidiMessages', { id: 'in-1', packets: [{ timestamp: 90, data: [0x90, 62, 127] }] });
  assert.equal(got.length, 5);
});
