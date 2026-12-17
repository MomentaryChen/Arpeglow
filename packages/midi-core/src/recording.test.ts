import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createRequire } from 'node:module';
import type { Midi as MidiType } from '@tonejs/midi';
import type { Note } from './note.ts';
import { parseMidiMessage } from './midiDevice.ts';
import { applySustain, encodeRecording, pedalSpans, Recorder } from './recording.ts';

const { Midi } = createRequire(import.meta.url)('@tonejs/midi') as { Midi: typeof MidiType };

/** 依序餵 [毫秒, 訊息] */
function record(events: [number, number[]][], stopMs: number) {
  const r = new Recorder();
  for (const [t, d] of events) r.event(parseMidiMessage(d)!, t);
  return r.stop(stopMs);
}

const close = (a: number, b: number) => Math.abs(a - b) < 1e-9;

describe('Recorder', () => {
  test('第一個音是第 0 秒，記下力度與按住的時間', () => {
    const rec = record(
      [
        [5000, [0x90, 60, 127]],
        [5250, [0x90, 64, 64]],
        [5500, [0x80, 60, 0]],
        [6000, [0x90, 64, 0]], // velocity 0 = note off
      ],
      7000,
    );
    assert.equal(rec.notes.length, 2);
    assert.deepEqual(rec.notes[0], { pitch: 60, start: 0, duration: 0.5, velocity: 1 });
    assert.equal(rec.notes[1].pitch, 64);
    assert.ok(close(rec.notes[1].start, 0.25) && close(rec.notes[1].duration, 0.75));
    assert.ok(close(rec.notes[1].velocity, 64 / 127));
    assert.ok(close(rec.duration, 2), '最後一個音放開後留 1 秒');
  });

  test('開始前就按著的鍵、時鐘訊息不算；停止時把還按著的鍵和踏板收尾', () => {
    const r = new Recorder();
    r.event(parseMidiMessage([0x80, 50, 0])!, 0); // 開始前按著、錄音中才放開
    r.event(parseMidiMessage([0xb0, 64, 0])!, 0);
    r.event(parseMidiMessage([0x90, 60, 100])!, 1000);
    r.event(parseMidiMessage([0xb0, 64, 127])!, 1100);
    assert.equal(r.count, 1);
    const rec = r.stop(3000);
    assert.equal(rec.notes.length, 1);
    assert.ok(close(rec.notes[0].duration, 2));
    assert.deepEqual(rec.pedal, [
      { time: 0.1, down: true, value: 127 },
      { time: 2, down: false, value: 0 },
    ]);
  });

  test('同一個鍵沒放開又按一次：先收尾再開新的', () => {
    const rec = record(
      [
        [0, [0x90, 60, 100]],
        [400, [0x90, 60, 80]],
        [600, [0x80, 60, 0]],
      ],
      1000,
    );
    assert.equal(rec.notes.length, 2);
    assert.ok(close(rec.notes[0].duration, 0.4));
    assert.ok(close(rec.notes[1].start, 0.4) && close(rec.notes[1].duration, 0.2));
  });

  test('沒彈任何音：空的錄音', () => {
    const rec = new Recorder().stop(1000);
    assert.deepEqual(rec, { notes: [], pedal: [], duration: 0 });
  });
});

describe('pedalSpans', () => {
  const ev = (time: number, down: boolean) => ({ time, down, value: down ? 127 : 0 });

  test('踩下到放開是一段；重複踩下、重複放開只算第一次', () => {
    assert.deepEqual(pedalSpans([ev(0.2, true), ev(0.5, true), ev(1, false), ev(1.2, false), ev(2, true), ev(3, false)]), [
      { from: 0.2, to: 1 },
      { from: 2, to: 3 },
    ]);
  });

  test('最後沒放開：延到 end（沒給就是 Infinity）', () => {
    assert.deepEqual(pedalSpans([ev(1, true)], 5), [{ from: 1, to: 5 }]);
    assert.deepEqual(pedalSpans([ev(1, true)]), [{ from: 1, to: Infinity }]);
    assert.deepEqual(pedalSpans([ev(6, true)], 5), [], 'end 之後才踩下不算');
  });

  test('沒有踏板、長度 0、只有放開：沒有區間', () => {
    assert.deepEqual(pedalSpans([]), []);
    assert.deepEqual(pedalSpans([ev(1, true), ev(1, false)]), []);
    assert.deepEqual(pedalSpans([ev(1, false)]), []);
  });
});

describe('applySustain', () => {
  const n = (pitch: number, start: number, duration: number): Note => ({ pitch, start, duration, velocity: 0.7 });
  const pedal = [
    { time: 0.2, down: true, value: 127 },
    { time: 2, down: false, value: 0 },
  ];

  test('踏板踩著時放開的音延到放開踏板', () => {
    const out = applySustain([n(60, 0, 0.5), n(64, 2.5, 0.3), n(48, 0, 0.1)], pedal);
    assert.ok(close(out[0].duration, 2));
    assert.equal(out[1].duration, 0.3, '踏板放開後彈的音不受影響');
    assert.equal(out[2].duration, 0.1, '踩下之前就放開的音不受影響');
  });

  test('同一個鍵再按一次就停', () => {
    const out = applySustain([n(60, 0, 0.5), n(60, 1, 0.3)], pedal);
    assert.equal(out[0].duration, 1);
    assert.ok(close(out[1].duration, 1));
  });

  test('沒有踏板：原樣回傳', () => {
    const notes = [n(60, 0, 0.5)];
    assert.equal(applySustain(notes, []), notes);
  });
});

test('encodeRecording：讀回來音符、力度、CC64 都在，兩軌都有踏板', () => {
  const rec = record(
    [
      [0, [0x90, 72, 100]],
      [100, [0x90, 40, 50]],
      [250, [0xb0, 64, 127]],
      [500, [0x80, 72, 0]],
      [600, [0x80, 40, 0]],
      [1500, [0xb0, 64, 0]],
    ],
    2000,
  );
  const midi = new Midi(encodeRecording(rec, 'rec', 100, Midi));
  assert.ok(Math.abs(midi.header.tempos[0].bpm - 100) < 0.01);
  const notes = midi.tracks.flatMap((t) => t.notes).sort((a, b) => a.time - b.time);
  assert.deepEqual(
    notes.map((x) => x.midi),
    [72, 40],
  );
  assert.ok(Math.abs(notes[0].velocity - 100 / 127) < 0.01);
  assert.ok(Math.abs(notes[1].velocity - 50 / 127) < 0.01);
  assert.ok(Math.abs(notes[0].duration - 0.5) < 0.01);
  assert.ok(Math.abs(notes[1].time - 0.1) < 0.01);
  for (const t of midi.tracks) {
    const cc = t.controlChanges[64];
    assert.equal(cc.length, 2);
    assert.ok(Math.abs(cc[0].time - 0.25) < 0.01);
    assert.ok(Math.abs(cc[0].value - 1) < 0.01);
    assert.ok(Math.abs(cc[1].time - 1.5) < 0.01);
    assert.equal(cc[1].value, 0);
  }
});
