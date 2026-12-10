import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createRequire } from 'node:module';
import type { Midi as MidiType } from '@tonejs/midi';
import { guessSourceInstrument, parseMidiBytes } from './midiFile.ts';
import { encodeRecording, type Recording } from './recording.ts';

// @tonejs/midi 的 main 是 UMD bundle，ESM 的具名 import 在 Node 拿不到，改用 require
const { Midi } = createRequire(import.meta.url)('@tonejs/midi') as { Midi: typeof MidiType };

const close = (a: number, b: number) => Math.abs(a - b) < 0.01;

function midiBytes(build: (midi: MidiType) => void): Uint8Array {
  const midi = new Midi();
  midi.header.setTempo(120);
  build(midi);
  return new Uint8Array(midi.toArray());
}

describe('parseMidiBytes sustain pedal', () => {
  test('CC64 踩著跨過放開點時，預覽把音延長到放開踏板', () => {
    const bytes = midiBytes((midi) => {
      const t = midi.addTrack();
      t.addNote({ midi: 60, time: 0, duration: 0.5, velocity: 0.8 });
      t.addNote({ midi: 64, time: 0, duration: 0.2, velocity: 0.8 }); // 踏板踩下前就放開
      t.addCC({ number: 64, time: 0.25, value: 1 });
      t.addCC({ number: 64, time: 1.5, value: 0 });
    });
    const original = bytes.slice();
    const parsed = parseMidiBytes(bytes);
    assert.deepEqual(bytes, original, '解析不改原始位元組');

    const held = parsed.notes.find((n) => n.pitch === 60)!;
    const early = parsed.notes.find((n) => n.pitch === 64)!;
    assert.ok(held.duration > 0.5);
    assert.ok(close(held.duration, 1.5));
    assert.ok(close(early.duration, 0.2));
    assert.ok(close(parsed.duration, 2.5), '時間軸要蓋過延長後的音，再留餘韻');
    assert.deepEqual(
      parsed.pedal.map((p) => ({ down: p.down, value: p.value })),
      [
        { down: true, value: 127 },
        { down: false, value: 0 },
      ],
    );
    assert.ok(close(parsed.pedal[0].time, 0.25));
    assert.ok(close(parsed.pedal[1].time, 1.5));
  });

  test('沒有 CC64：音長與原本一樣，pedal 是空的', () => {
    const parsed = parseMidiBytes(
      midiBytes((midi) => {
        const t = midi.addTrack();
        t.addNote({ midi: 60, time: 0, duration: 0.5, velocity: 0.8 });
      }),
    );
    assert.equal(parsed.notes.length, 1);
    assert.ok(close(parsed.notes[0].duration, 0.5));
    assert.ok(close(parsed.duration, 1.5));
    assert.deepEqual(parsed.pedal, []);
  });

  test('鼓軌的 CC64 略過，鋼琴音長不變', () => {
    const parsed = parseMidiBytes(
      midiBytes((midi) => {
        const piano = midi.addTrack();
        piano.addNote({ midi: 60, time: 0, duration: 0.5, velocity: 0.8 });
        const drum = midi.addTrack();
        drum.channel = 9;
        drum.addNote({ midi: 36, time: 0, duration: 0.25, velocity: 1 });
        drum.addCC({ number: 64, time: 0, value: 1 });
        drum.addCC({ number: 64, time: 2, value: 0 });
      }),
    );
    assert.equal(parsed.drumNotes, 1);
    assert.equal(parsed.notes.length, 1);
    assert.equal(parsed.notes[0].pitch, 60);
    assert.ok(close(parsed.notes[0].duration, 0.5));
    assert.deepEqual(parsed.pedal, []);
  });

  test('其他非鼓軌的踏板依時間合併，也會延長音符', () => {
    const parsed = parseMidiBytes(
      midiBytes((midi) => {
        const notes = midi.addTrack();
        notes.addNote({ midi: 60, time: 0, duration: 0.5, velocity: 0.8 });
        const pedal = midi.addTrack();
        pedal.addCC({ number: 64, time: 1.25, value: 0 });
        pedal.addCC({ number: 64, time: 0.1, value: 1 });
      }),
    );
    assert.ok(close(parsed.notes[0].duration, 1.25));
    assert.equal(parsed.pedal.length, 2);
    assert.ok(parsed.pedal[0].time <= parsed.pedal[1].time);
    assert.equal(parsed.pedal[0].down, true);
    assert.equal(parsed.pedal[1].down, false);
    assert.ok(close(parsed.pedal[0].time, 0.1));
    assert.ok(close(parsed.pedal[1].time, 1.25));
  });

  test('CC 值 63 不算踩下，64 才算', () => {
    const withValue = (unit: number) =>
      parseMidiBytes(
        midiBytes((midi) => {
          const t = midi.addTrack();
          t.addNote({ midi: 60, time: 0, duration: 0.5, velocity: 0.8 });
          t.addCC({ number: 64, time: 0.1, value: unit });
          t.addCC({ number: 64, time: 1.5, value: 0 });
        }),
      );
    const below = withValue(63 / 127);
    const at = withValue(64 / 127);
    assert.equal(below.pedal[0].value, 63);
    assert.equal(below.pedal[0].down, false);
    assert.ok(close(below.notes[0].duration, 0.5));
    assert.equal(at.pedal[0].value, 64);
    assert.equal(at.pedal[0].down, true);
    assert.ok(close(at.notes[0].duration, 1.5));
  });

  test('兩軌寫入同一組踏板時只延長到放開踏板，不會再延一次', () => {
    const rec: Recording = {
      notes: [{ pitch: 60, start: 0, duration: 0.5, velocity: 0.8 }],
      pedal: [
        { time: 0.25, down: true, value: 127 },
        { time: 1.5, down: false, value: 0 },
      ],
      duration: 2.5,
    };
    const parsed = parseMidiBytes(encodeRecording(rec, 'rec', 120, Midi));
    assert.ok(close(parsed.notes[0].duration, 1.5));
    assert.ok(parsed.pedal.length >= 2);
    assert.ok(parsed.pedal.some((p) => p.down && close(p.time, 0.25)));
    assert.ok(parsed.pedal.some((p) => !p.down && close(p.time, 1.5)));
  });
});

describe('parseMidiBytes 原曲樂器', () => {
  const addNotes = (t: MidiType['tracks'][number], count: number, pitch = 60) => {
    for (let i = 0; i < count; i++) t.addNote({ midi: pitch, time: i * 0.25, duration: 0.2, velocity: 0.8 });
  };

  test('吉他音色（GM 25 鋼弦吉他）的軌：猜成吉他，給出音色', () => {
    const parsed = parseMidiBytes(
      midiBytes((midi) => {
        const t = midi.addTrack();
        t.instrument.number = 25;
        addNotes(t, 8);
      }),
    );
    assert.equal(parsed.program, 25);
    assert.equal(parsed.sourceInstrument, 'guitar');
  });

  test('鋼琴音色（沒寫 program change）不是吉他譜', () => {
    const parsed = parseMidiBytes(
      midiBytes((midi) => {
        addNotes(midi.addTrack(), 4);
      }),
    );
    assert.equal(parsed.program, 0);
    assert.equal(parsed.sourceInstrument, null);
  });

  test('吉他軌加鼓軌：鼓不算，還是吉他譜', () => {
    const parsed = parseMidiBytes(
      midiBytes((midi) => {
        const g = midi.addTrack();
        g.instrument.number = 29;
        addNotes(g, 4);
        const d = midi.addTrack();
        d.channel = 9;
        addNotes(d, 40, 36);
      }),
    );
    assert.equal(parsed.sourceInstrument, 'guitar');
    assert.equal(parsed.drumNotes, 40);
  });

  test('吉他只佔少數音符的合奏不算吉他譜', () => {
    const parsed = parseMidiBytes(
      midiBytes((midi) => {
        const g = midi.addTrack();
        g.instrument.number = 24;
        addNotes(g, 3);
        addNotes(midi.addTrack(), 9, 72);
      }),
    );
    assert.equal(parsed.program, 0);
    assert.equal(parsed.sourceInstrument, null);
  });

  test('依音符數判斷：吉他音色過半才算', () => {
    assert.deepEqual(guessSourceInstrument(new Map([[26, 5], [0, 5]])), { program: 0, sourceInstrument: null });
    assert.deepEqual(guessSourceInstrument(new Map([[26, 6], [0, 5]])), { program: 26, sourceInstrument: 'guitar' });
    assert.deepEqual(guessSourceInstrument(new Map()), { program: 0, sourceInstrument: null });
  });
});
