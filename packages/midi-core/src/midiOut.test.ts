import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Note } from './note.ts';
import { MidiOutScheduler, type MidiSink } from './midiOut.ts';

const n = (pitch: number, start: number, duration: number, velocity = 0.5): Note => ({ pitch, start, duration, velocity });

function sink(withClear = false) {
  const sent: { data: number[]; ts?: number }[] = [];
  const s: MidiSink & { sent: typeof sent; cleared: number } = {
    sent,
    cleared: 0,
    send: (data, ts) => void sent.push(ts === undefined ? { data } : { data, ts }),
  };
  if (withClear) s.clear = () => void s.cleared++;
  return s;
}

/** 歌曲第 t 秒 = 1000 + t × 1000 ms */
const stamp = (t: number) => 1000 + t * 1000;

describe('MidiOutScheduler', () => {
  test('只送 horizon 內的事件，帶 timestamp', () => {
    const s = sink();
    const m = new MidiOutScheduler(s);
    m.start([n(60, 0, 0.5, 1), n(64, 0.2, 1)], 0);
    m.pump(0.1, stamp);
    assert.deepEqual(s.sent, [{ data: [0x90, 60, 127], ts: 1000 }]);
    m.pump(0.6, stamp);
    assert.deepEqual(
      s.sent.slice(1),
      [
        { data: [0x90, 64, 64], ts: 1200 },
        { data: [0x80, 60, 0], ts: 1500 },
      ],
    );
    assert.equal(m.pending, true);
    m.pump(10, stamp);
    assert.deepEqual(s.sent.at(-1), { data: [0x80, 64, 0], ts: 2200 });
    assert.equal(m.pending, false);
  });

  test('同一時間先放開再按下（同音連彈會重新起音）', () => {
    const s = sink();
    const m = new MidiOutScheduler(s);
    m.start([n(60, 0, 0.5), n(60, 0.5, 0.5)], 0);
    m.pump(0.6, stamp);
    assert.deepEqual(
      s.sent.map((x) => x.data[0]),
      [0x90, 0x80, 0x90],
    );
  });

  test('從音符中間開始播：已經開始的音不送（也不送它的 note off）', () => {
    const s = sink();
    const m = new MidiOutScheduler(s);
    m.start([n(48, 0, 4), n(60, 1, 0.5)], 0.5);
    m.pump(10, stamp);
    assert.deepEqual(
      s.sent.map((x) => x.data[1]),
      [60, 60],
    );
  });

  test('panic：還按著的音逐一 note off，再放開踏板與 all notes off，之後不再送', () => {
    const s = sink();
    const m = new MidiOutScheduler(s);
    m.start([n(60, 0, 2), n(64, 0, 2), n(67, 0.3, 1)], 0);
    m.pump(0.1, stamp); // 60、64 已送 note on（ts 1000）
    s.sent.length = 0;
    m.panic(1100);
    assert.deepEqual(s.sent, [{ data: [0x80, 60, 0] }, { data: [0x80, 64, 0] }, { data: [0xb0, 64, 0] }, { data: [0xb0, 123, 0] }]);
    s.sent.length = 0;
    m.pump(10, stamp);
    assert.deepEqual(s.sent, [], 'panic 之後剩下的事件都丟掉');
  });

  test('panic：note on 排在未來的音，note off 排在它之後，才不會被晚到的 note on 卡住', () => {
    const s = sink();
    const m = new MidiOutScheduler(s);
    m.start([n(72, 0.08, 1)], 0);
    m.pump(0.1, stamp); // note on 排在 1080 ms
    s.sent.length = 0;
    m.panic(1020);
    assert.deepEqual(s.sent[0], { data: [0x80, 72, 0], ts: 1081 });
    assert.deepEqual(s.sent[1], { data: [0x80, 72, 0] });
  });

  test('panic：支援 clear() 的裝置先清掉還沒送出的訊息', () => {
    const s = sink(true);
    const m = new MidiOutScheduler(s);
    m.start([n(60, 0, 1)], 0);
    m.pump(0.1, stamp);
    m.panic(1000);
    assert.equal(s.cleared, 1);
  });

  test('速度 0.5：以 start 的時間為準，timestamp 的間隔變兩倍', () => {
    const s = sink();
    const m = new MidiOutScheduler(s);
    m.start([n(60, 1, 0.5, 1), n(64, 2, 0.5)], 1);
    m.pump(1.2, stamp, 0.5);
    // 歌曲 1 秒 = stamp(1) = 2000。note off 在歌曲 1.5，離起點 0.5 秒，牆鐘 1 秒 → 3000
    assert.deepEqual(s.sent, [{ data: [0x90, 60, 127], ts: 2000 }]);
    m.pump(1.6, stamp, 0.5);
    assert.deepEqual(s.sent[1], { data: [0x80, 60, 0], ts: 3000 });
    assert.equal(s.sent.length, 2, '歌曲 2 秒離起點 1 秒，牆鐘要 2 秒，until 1.6 還沒到');
    m.pump(2.1, stamp, 0.5);
    assert.deepEqual(s.sent[2], { data: [0x90, 64, 64], ts: 4000 });
  });

  test('不是檔位裡的速度當原速，不會除以 0', () => {
    const s = sink();
    const m = new MidiOutScheduler(s);
    m.start([n(60, 0, 0.5, 1)], 0);
    m.pump(0.1, stamp, 0);
    assert.deepEqual(s.sent, [{ data: [0x90, 60, 127], ts: 1000 }]);
  });

  test('裝置拔掉時 send 丟錯不會中斷', () => {
    const m = new MidiOutScheduler({
      send() {
        throw new Error('InvalidStateError');
      },
    });
    m.start([n(60, 0, 1)], 0);
    assert.doesNotThrow(() => {
      m.pump(10, stamp);
      m.panic(0);
    });
  });
});
