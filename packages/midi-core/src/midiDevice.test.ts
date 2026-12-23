import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  INPUT_KEY,
  KeyState,
  liveTransitions,
  MidiHub,
  OUTPUT_KEY,
  panicMessages,
  parseMidiMessage,
  type AccessLike,
  type InputLike,
  type OutputLike,
  type StorageLike,
} from './midiDevice.ts';
import { Recorder } from './recording.ts';

describe('parseMidiMessage', () => {
  test('note on / off，velocity 換成 0–1', () => {
    assert.deepEqual(parseMidiMessage([0x90, 60, 127]), { type: 'noteon', pitch: 60, velocity: 1, channel: 0 });
    assert.deepEqual(parseMidiMessage([0x83, 61, 40]), { type: 'noteoff', pitch: 61, channel: 3 });
  });

  test('velocity 0 的 note on 視為 note off', () => {
    assert.deepEqual(parseMidiMessage([0x91, 64, 0]), { type: 'noteoff', pitch: 64, channel: 1 });
  });

  test('CC64 延音踏板：≥ 64 踩下', () => {
    assert.deepEqual(parseMidiMessage([0xb0, 64, 127]), { type: 'sustain', down: true, value: 127, channel: 0 });
    assert.deepEqual(parseMidiMessage([0xb0, 64, 63]), { type: 'sustain', down: false, value: 63, channel: 0 });
    assert.deepEqual(parseMidiMessage([0xb0, 123, 0]), { type: 'cc', controller: 123, value: 0, channel: 0 });
  });

  test('時鐘、active sensing、sysex、pitch bend、太短的訊息都略過', () => {
    assert.equal(parseMidiMessage([0xf8]), null);
    assert.equal(parseMidiMessage([0xfe]), null);
    assert.equal(parseMidiMessage([0xf0, 1, 2, 0xf7]), null);
    assert.equal(parseMidiMessage([0xe0, 0, 64]), null);
    assert.equal(parseMidiMessage([0x90, 60]), null);
    assert.equal(parseMidiMessage(null), null);
    assert.equal(parseMidiMessage(new Uint8Array([0x90, 60, 100]))?.type, 'noteon');
  });
});

describe('KeyState', () => {
  const on = (pitch: number) => parseMidiMessage([0x90, pitch, 100])!;
  const off = (pitch: number) => parseMidiMessage([0x80, pitch, 0])!;
  const pedal = (down: boolean) => parseMidiMessage([0xb0, 64, down ? 127 : 0])!;

  test('按下、放開', () => {
    const k = new KeyState();
    k.apply(on(60));
    k.apply(on(64));
    assert.deepEqual([...k.sounding()].sort(), [60, 64]);
    k.apply(off(60));
    assert.deepEqual([...k.sounding()], [64]);
    assert.equal(k.apply(off(60)), false, '沒按著的鍵放開不算變化');
  });

  test('踩著踏板放開的鍵繼續響，放開踏板才停', () => {
    const k = new KeyState();
    k.apply(pedal(true));
    k.apply(on(60));
    k.apply(off(60));
    assert.deepEqual([...k.sounding()], [60]);
    assert.deepEqual([...k.held.keys()], []);
    k.apply(on(67));
    k.apply(pedal(false));
    assert.deepEqual([...k.sounding()], [67], '還按著的鍵不受影響');
    assert.equal(k.apply(pedal(false)), false, '重複的踏板狀態不算變化');
  });

  test('延住的鍵再按一次：回到按著', () => {
    const k = new KeyState();
    k.apply(pedal(true));
    k.apply(on(60));
    k.apply(off(60));
    k.apply(on(60));
    k.apply(pedal(false));
    assert.deepEqual([...k.sounding()], [60]);
  });

  test('CC123 與 reset 清空', () => {
    const k = new KeyState();
    k.apply(on(60));
    k.apply(pedal(true));
    assert.equal(k.apply(parseMidiMessage([0xb0, 123, 0])!), true);
    assert.equal(k.sounding().size, 0);
    assert.equal(k.pedal, false);
    assert.equal(k.reset(), false);
  });
});

test('liveTransitions：內建音色什麼時候發聲、什麼時候停', () => {
  const k = new KeyState();
  const t = (d: number[]) => liveTransitions(k, parseMidiMessage(d)!);
  assert.deepEqual(t([0x90, 60, 127]), { on: { pitch: 60, velocity: 1 }, off: [] });
  assert.deepEqual(t([0xb0, 64, 127]), { on: null, off: [] });
  assert.deepEqual(t([0x80, 60, 0]), { on: null, off: [] }, '踩著踏板放開：繼續響');
  assert.deepEqual(t([0x90, 64, 127]), { on: { pitch: 64, velocity: 1 }, off: [] });
  assert.deepEqual(t([0xb0, 64, 0]), { on: null, off: [60] }, '放開踏板：只停已經放開的鍵');
  assert.deepEqual(t([0x90, 64, 0]), { on: null, off: [64] });
});

test('panicMessages：逐音 note off，再放開踏板、all notes off', () => {
  assert.deepEqual(panicMessages([60, 72], 2), [
    [0x82, 60, 0],
    [0x82, 72, 0],
    [0xb2, 64, 0],
    [0xb2, 123, 0],
  ]);
});

// ---------- 假的 MIDIAccess ----------

function memStorage(init: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...init };
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => void (data[k] = v) };
}

function fakeInput(id: string, name = id): InputLike {
  return { id, name, state: 'connected', type: 'input', onmidimessage: null };
}

function fakeOutput(id: string, name = id): OutputLike & { sent: number[][] } {
  const sent: number[][] = [];
  return { id, name, state: 'connected', type: 'output', sent, send: (d) => void sent.push([...d]) };
}

function fakeAccess(inputs: InputLike[], outputs: OutputLike[]) {
  const ins = new Map(inputs.map((p) => [p.id, p]));
  const outs = new Map(outputs.map((p) => [p.id, p]));
  const access: AccessLike & { plug(p: InputLike | OutputLike): void; unplug(id: string): void } = {
    inputs: ins,
    outputs: outs,
    onstatechange: null,
    plug(p) {
      p.state = 'connected';
      if (p.type === 'input') ins.set(p.id, p as InputLike);
      else outs.set(p.id, p as OutputLike);
      access.onstatechange?.({ port: p });
    },
    unplug(id) {
      const p = ins.get(id) ?? outs.get(id);
      if (!p) return;
      p.state = 'disconnected';
      access.onstatechange?.({ port: p });
    },
  };
  return access;
}

describe('MidiHub', () => {
  test('只有一個輸入裝置時自動選它，輸出預設不選', () => {
    const hub = new MidiHub(memStorage(), 'idle');
    hub.attach(fakeAccess([fakeInput('a', 'Piano A')], [fakeOutput('o')]));
    const s = hub.getSnapshot();
    assert.equal(s.status, 'ready');
    assert.deepEqual(s.inputs, [{ id: 'a', name: 'Piano A' }]);
    assert.equal(s.inputId, 'a');
    assert.equal(s.outputId, null);
  });

  test('選擇記在 storage，下次連線自動接上', () => {
    const storage = memStorage();
    const a = fakeInput('a');
    const b = fakeInput('b');
    const o = fakeOutput('o');
    const hub = new MidiHub(storage, 'idle');
    hub.attach(fakeAccess([a, b], [o]));
    assert.equal(hub.getSnapshot().inputId, null, '兩個以上不自動選');
    hub.selectInput('b');
    hub.selectOutput('o');
    assert.equal(storage.data[INPUT_KEY], 'b');
    assert.equal(storage.data[OUTPUT_KEY], 'o');

    const hub2 = new MidiHub(storage, 'idle');
    hub2.attach(fakeAccess([fakeInput('a'), fakeInput('b')], [fakeOutput('o')]));
    assert.equal(hub2.getSnapshot().inputId, 'b');
    assert.equal(hub2.getSnapshot().outputId, 'o');
  });

  test('使用者選「不使用」後，不再自動選唯一的裝置', () => {
    const storage = memStorage();
    const hub = new MidiHub(storage, 'idle');
    hub.attach(fakeAccess([fakeInput('a')], []));
    hub.selectInput(null);
    const hub2 = new MidiHub(storage, 'idle');
    hub2.attach(fakeAccess([fakeInput('a')], []));
    assert.equal(hub2.getSnapshot().inputId, null);
  });

  test('輸入事件：解析、更新按鍵、通知；時鐘訊息不觸發更新', () => {
    const a = fakeInput('a');
    const hub = new MidiHub(memStorage(), 'idle');
    hub.attach(fakeAccess([a], []));
    let renders = 0;
    hub.subscribe(() => renders++);
    const got: string[] = [];
    hub.onInput((e, t) => got.push(`${e.type}@${t}`));
    a.onmidimessage!({ data: new Uint8Array([0x90, 60, 90]), timeStamp: 10 });
    a.onmidimessage!({ data: new Uint8Array([0xf8]), timeStamp: 11 });
    a.onmidimessage!({ data: new Uint8Array([0xfe]), timeStamp: 12 });
    assert.deepEqual(got, ['noteon@10']);
    assert.equal(renders, 1);
    assert.deepEqual([...hub.getSnapshot().sounding], [60]);
  });

  test('熱插拔：拔掉時清空按住的鍵並通知輸出消失，插回來自動接上', () => {
    const a = fakeInput('a');
    const o = fakeOutput('o');
    const access = fakeAccess([a], [o]);
    const hub = new MidiHub(memStorage(), 'idle');
    hub.attach(access);
    hub.selectOutput('o');
    let gone = 0;
    hub.onOutputGone(() => gone++);
    a.onmidimessage!({ data: new Uint8Array([0x90, 60, 90]), timeStamp: 1 });

    access.unplug('a');
    access.unplug('o');
    let s = hub.getSnapshot();
    assert.deepEqual(s.inputs, []);
    assert.equal(s.inputId, null);
    assert.equal(s.outputId, null);
    assert.equal(s.sounding.size, 0);
    assert.equal(a.onmidimessage, null, '舊裝置不再接收');
    assert.equal(gone, 1);

    access.plug(a);
    access.plug(o);
    s = hub.getSnapshot();
    assert.equal(s.inputId, 'a');
    assert.equal(s.outputId, 'o');
    assert.ok(a.onmidimessage);
  });

  test('新插入的第二個裝置不會搶走已選的輸入', () => {
    const access = fakeAccess([fakeInput('a')], []);
    const hub = new MidiHub(memStorage(), 'idle');
    hub.attach(access);
    access.plug(fakeInput('b'));
    assert.equal(hub.getSnapshot().inputId, 'a');
    assert.equal(hub.getSnapshot().inputs.length, 2);
  });
});

describe('MidiHub 輸入來源', () => {
  test('螢幕鍵盤的事件標成 screen，實體琴預設是 device；兩者都更新按鍵狀態', () => {
    const hub = new MidiHub(memStorage(), 'idle');
    const got: string[] = [];
    hub.onInput((e, _t, source) => got.push(`${source}:${e.type}`));
    hub.handle([0x90, 60, 90], 0, 'screen');
    assert.deepEqual([...hub.getSnapshot().sounding], [60]);
    hub.handle([0x90, 64, 90], 1);
    hub.handle([0x80, 60, 0], 2, 'screen');
    assert.deepEqual([...hub.getSnapshot().sounding], [64]);
    assert.deepEqual(got, ['screen:noteon', 'device:noteon', 'screen:noteoff']);
  });
});

describe('MidiHub 通知次數（每次通知都可能重畫畫面）', () => {
  function setup() {
    const a = fakeInput('a');
    const access = fakeAccess([a], []);
    const hub = new MidiHub(memStorage(), 'idle');
    hub.attach(access);
    let renders = 0;
    hub.subscribe(() => renders++);
    const send = (...msgs: number[][]) => msgs.forEach((d) => a.onmidimessage!({ data: new Uint8Array(d), timeStamp: 0 }));
    return { hub, access, a, send, renders: () => renders };
  }

  test('彈琴時 getDevices 是同一個物件；插拔時換新的', () => {
    const { hub, access, send, renders } = setup();
    const before = hub.getDevices();
    send([0x90, 60, 90], [0x90, 64, 90], [0x90, 67, 90], [0x80, 60, 0], [0x80, 64, 0], [0x80, 67, 0], [0xb0, 64, 127], [0xb0, 64, 0]);
    assert.equal(renders(), 8);
    assert.equal(hub.getDevices(), before);
    access.plug(fakeInput('b'));
    assert.notEqual(hub.getDevices(), before);
    assert.equal(hub.getDevices().inputs.length, 2);
  });

  test('踩著踏板放開鍵、再按已經延住的鍵：響著的鍵沒變就不通知，事件照樣送出', () => {
    const { hub, send, renders } = setup();
    let events = 0;
    hub.onInput(() => events++);
    send([0xb0, 64, 127], [0x90, 60, 90]);
    const sounding = hub.getSnapshot().sounding;
    assert.equal(renders(), 2);
    send([0x80, 60, 0], [0x90, 60, 90], [0x90, 60, 0]);
    assert.equal(renders(), 2);
    assert.equal(hub.getSnapshot().sounding, sounding);
    assert.equal(events, 5);
    send([0xb0, 64, 0]);
    assert.equal(renders(), 3);
    assert.equal(hub.getSnapshot().sounding.size, 0);
  });

  test('半踏板連續送 CC64：只有跨過 64 才通知', () => {
    const { send, renders } = setup();
    for (let v = 0; v < 128; v++) send([0xb0, 64, v]);
    for (let v = 127; v >= 0; v--) send([0xb0, 64, v]);
    assert.equal(renders(), 2);
  });

  test('拔掉或換裝置時，替還按著的鍵與踏板送出放開；沒按著就不送', () => {
    const { hub, access, a, send } = setup();
    const got: string[] = [];
    hub.onInput((e) => got.push(e.type === 'noteoff' ? `off ${e.pitch}` : e.type === 'sustain' ? `pedal ${e.down}` : e.type));
    send([0x90, 60, 90], [0x90, 64, 90], [0x80, 60, 0], [0xb0, 64, 127]);
    got.length = 0;
    access.unplug('a');
    assert.deepEqual(got, ['pedal false', 'off 64']);
    assert.equal(hub.getSnapshot().pedal, false);
    access.plug(a);
    access.unplug('a');
    assert.equal(got.length, 2);
  });

  test('錄音中拔掉琴：按著的音在拔掉時結束，不會拖到停止錄音', () => {
    const { hub, access, a } = setup();
    const r = new Recorder();
    hub.onInput((e, t) => r.event(e, t));
    a.onmidimessage!({ data: new Uint8Array([0x90, 60, 90]), timeStamp: performance.now() });
    access.unplug('a');
    const { notes } = r.stop(performance.now() + 60_000);
    assert.equal(notes.length, 1);
    assert.ok(notes[0].duration < 30, `${notes[0].duration}`);
  });
});
