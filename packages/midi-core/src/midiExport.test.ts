import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createRequire } from 'node:module';
import type { Midi as MidiType } from '@tonejs/midi';
import type { Note } from './note.ts';
import { encodeMidi, planMidi, type MidiExportOptions } from './midiExport.ts';
import { splitHands } from './score.ts';

// @tonejs/midi 的 main 是 UMD bundle，ESM 的具名 import 在 Node 拿不到，改用 require
const { Midi } = createRequire(import.meta.url)('@tonejs/midi') as { Midi: typeof MidiType };

/** 與 engine.ts 的 toMidiFile 相同，只是不經過 Blob */
const toMidiFile = (notes: Note[], name: string, opts?: MidiExportOptions) => encodeMidi(planMidi(notes, opts), name, Midi);

const n = (pitch: number, start: number, duration: number, velocity = 0.6): Note => ({ pitch, start, duration, velocity });

async function readBack(bytes: Uint8Array) {
  return new Midi(bytes);
}

describe('toMidiFile', () => {
  const notes = [n(48, 0.31, 0.5), n(64, 0.33, 0.24), n(59, 0.82, 0.3), n(60, 0.97, 0.41), n(72, 1.29, 0.2)];

  test('寫入速度與 4/4 拍號', async () => {
    const midi = await readBack(toMidiFile(notes, 'x', { bpm: 96.5 }));
    assert.equal(midi.header.tempos.length, 1);
    assert.ok(Math.abs(midi.header.tempos[0].bpm - 96.5) < 0.01);
    assert.deepEqual(midi.header.timeSignatures[0].timeSignature, [4, 4]);
  });

  test('分左右手兩軌，和樂譜的高低音譜表分法相同（splitHands）', async () => {
    const midi = await readBack(toMidiFile(notes, 'x', { bpm: 120 }));
    assert.equal(midi.tracks.length, 2);
    const [right, left] = midi.tracks;
    // 64 → 59 → 60 → 72 是一條旋律，59 雖然低於中央 C 仍是右手；48 是左手
    assert.deepEqual(right.notes.map((x) => x.midi), [64, 59, 60, 72]);
    assert.deepEqual(left.notes.map((x) => x.midi), [48]);
    const hands = splitHands(notes);
    assert.deepEqual(right.notes.map((x) => x.midi), hands.treble.map((x) => x.pitch));
    assert.notEqual(right.channel, left.channel);
  });

  test('未量化：讀回的秒數與原本相差不到一個 tick', async () => {
    for (const bpm of [120, 87.3]) {
      const midi = await readBack(toMidiFile(notes, 'x', { bpm }));
      const tick = 60 / bpm / midi.header.ppq;
      const back = midi.tracks.flatMap((t) => t.notes).sort((a, b) => a.time - b.time || a.midi - b.midi);
      const src = [...notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch);
      assert.equal(back.length, src.length);
      back.forEach((b, i) => {
        assert.equal(b.midi, src[i].pitch);
        assert.ok(Math.abs(b.time - src[i].start) <= tick, `${bpm} start ${b.time} vs ${src[i].start}`);
        assert.ok(Math.abs(b.duration - src[i].duration) <= 2 * tick, `${bpm} dur ${b.duration} vs ${src[i].duration}`);
      });
    }
  });

  test('量化：開始與結束都在十六分音符格線上，格線從相位開始', async () => {
    const bpm = 120; // 一拍 0.5 秒、十六分音符 0.125 秒
    const phase = 0.3; // 拍點在 0.3、0.8、1.3 …
    const midi = await readBack(toMidiFile(notes, 'x', { bpm, phase, quantize: true }));
    const sixteenth = midi.header.ppq / 4;
    const all = midi.tracks.flatMap((t) => t.notes);
    for (const x of all) {
      assert.equal(x.ticks % sixteenth, 0, `start ${x.ticks}`);
      assert.equal(x.durationTicks % sixteenth, 0, `dur ${x.durationTicks}`);
      assert.ok(x.durationTicks >= sixteenth);
    }
    // tick 0 = 相位之前的拍點（0.3 − 0.5 = −0.2 秒）；0.31 秒的音 → 0.51 秒後 ≈ 第 4 個十六分音符
    const c3 = all.find((x) => x.midi === 48)!;
    assert.equal(c3.ticks, 4 * sixteenth);
    // 1.29 秒 → 1.49 秒 ≈ 第 12 個十六分音符
    assert.equal(all.find((x) => x.midi === 72)!.ticks, 12 * sixteenth);
  });

  test('所有音都在同一手（另一軌是空的）也能匯出並讀回', async () => {
    for (const quantize of [false, true]) {
      const midi = await readBack(toMidiFile([n(72, 0.5, 0.3), n(76, 1, 0.3)], 'x', { bpm: 100, quantize }));
      assert.equal(midi.tracks.length, 2);
      assert.equal(midi.tracks[0].notes.length, 2);
      assert.equal(midi.tracks[1].notes.length, 0);
    }
  });

  test('沒有給選項時仍可匯出（預設 120 BPM、未量化）', async () => {
    const midi = await readBack(toMidiFile(notes, 'x'));
    assert.ok(Math.abs(midi.header.tempos[0].bpm - 120) < 0.01);
    assert.equal(midi.tracks.flatMap((t) => t.notes).length, notes.length);
  });
});

describe('planMidi：樂器', () => {
  const notes = [n(40, 0, 0.5), n(52, 0, 0.5), n(64, 0.5, 0.3), n(67, 1, 0.3)];

  test('鋼琴（預設）：左右手兩軌、不寫 program、音色 0', async () => {
    for (const plan of [planMidi(notes, { bpm: 100 }), planMidi(notes, { bpm: 100, instrument: 'piano' })]) {
      assert.deepEqual(
        plan.tracks.map((t) => [t.name, t.channel, 'program' in t]),
        [
          ['Piano (right hand)', 0, false],
          ['Piano (left hand)', 1, false],
        ],
      );
    }
    const midi = await readBack(toMidiFile(notes, 'x', { bpm: 100 }));
    assert.deepEqual(
      midi.tracks.map((t) => t.instrument.number),
      [0, 0],
    );
  });

  test('鋼琴：明寫 instrument: piano 和不寫，檔案一模一樣', () => {
    for (const quantize of [false, true]) {
      const a = toMidiFile(notes, 'x', { bpm: 97, phase: 0.1, quantize });
      const b = toMidiFile(notes, 'x', { bpm: 97, phase: 0.1, quantize, instrument: 'piano' });
      assert.deepEqual(a, b);
    }
  });

  test('吉他：一軌 Guitar、GM 音色 25（steel），音一個都不少', async () => {
    const plan = planMidi(notes, { bpm: 100, instrument: 'guitar' });
    assert.equal(plan.tracks.length, 1);
    assert.equal(plan.tracks[0].name, 'Guitar');
    assert.equal(plan.tracks[0].program, 25);
    const midi = await readBack(encodeMidi(plan, 'x', Midi));
    assert.equal(midi.tracks.length, 1);
    assert.equal(midi.tracks[0].name, 'Guitar');
    assert.equal(midi.tracks[0].instrument.number, 25);
    assert.deepEqual(
      midi.tracks[0].notes.map((x) => x.midi),
      [40, 52, 64, 67],
    );
  });

  test('烏克麗麗：一軌 Ukulele、GM 音色 24（nylon，GM 沒有烏克麗麗）', async () => {
    const midi = await readBack(toMidiFile(notes, 'x', { bpm: 100, quantize: true, instrument: 'ukulele' }));
    assert.equal(midi.tracks.length, 1);
    assert.equal(midi.tracks[0].name, 'Ukulele');
    assert.equal(midi.tracks[0].instrument.number, 24);
    assert.equal(midi.tracks[0].notes.length, notes.length);
  });
});
