import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';
import type { Midi as MidiType } from '@tonejs/midi';
import { encodeMidi, planMidi } from './midiExport.ts';
import { parseMidiBytes } from './midiFile.ts';
import type { Note } from './note.ts';
import { pianoFingering } from './pianoFingering.ts';
import { transposeNotes } from './playback.ts';
import { buildSteps, Practice } from './practice.ts';
import { encodeRecording } from './recording.ts';
import { buildScore, leftHandNotes, splitHands } from './score.ts';
import { notesSongKey } from './songKey.ts';
import { songKey } from './songLibrary.ts';
import { handsFromTracks } from './trackHands.ts';

const { Midi } = createRequire(import.meta.url)('@tonejs/midi') as { Midi: typeof MidiType };

type Ev = [pitch: number, start: number];
interface TrackSpec {
  name?: string;
  channel?: number;
  program?: number;
  notes: Ev[];
  cc?: [time: number, value: number][];
}

function midiBytes(tracks: TrackSpec[]): Uint8Array {
  const midi = new Midi();
  midi.header.setTempo(120);
  for (const spec of tracks) {
    const t = midi.addTrack();
    t.name = spec.name ?? '';
    t.channel = spec.channel ?? 0;
    t.instrument.number = spec.program ?? 0;
    for (const [pitch, time] of spec.notes) t.addNote({ midi: pitch, time, duration: 0.4, velocity: 0.8 });
    for (const [time, value] of spec.cc ?? []) t.addCC({ number: 64, time, value });
  }
  return new Uint8Array(midi.toArray());
}

/** 寫檔時一個字元寫一個 byte：UTF-8 的軌名要先拆成 byte */
const utf8 = (s: string) => String.fromCharCode(...new TextEncoder().encode(s));

/** 左手第 7 拍單獨跨到 G4（中央 C 上面）；右手那一拍休息。舊的猜法會把它給右手 */
const RIGHT: Ev[] = [[76, 0], [77, 0.5], [79, 1], [81, 1.5], [79, 2], [77, 2.5], [76, 3.5], [72, 4]];
const LEFT: Ev[] = [[48, 0], [55, 0.5], [52, 1], [55, 1.5], [48, 2], [55, 2.5], [67, 3], [55, 3.5]];
const CROSS = 67;

const pitches = (notes: Note[]) => notes.map((n) => n.pitch).sort((a, b) => a - b);
const sorted = (evs: Ev[]) => evs.map(([p]) => p).sort((a, b) => a - b);
const untagged = (notes: Note[]): Note[] => notes.map(({ pitch, start, duration, velocity }) => ({ pitch, start, duration, velocity }));

function expectHands(notes: Note[], right: Ev[], left: Ev[]) {
  const { treble, bass } = splitHands(notes);
  assert.deepEqual(pitches(treble), sorted(right));
  assert.deepEqual(pitches(bass), sorted(left));
}
const expectGuess = (tracks: TrackSpec[]) => assert.ok(parseMidiBytes(midiBytes(tracks)).notes.every((n) => !('hand' in n)));

describe('MIDI 的分軌 → 左右手', () => {
  test('前提：不看分軌時，這首的 G4 會被猜成右手', () => {
    const { notes } = parseMidiBytes(midiBytes([{ name: 'Piano\0', notes: RIGHT }, { name: 'Piano\0', notes: LEFT }]));
    assert.ok(splitHands(untagged(notes)).treble.some((n) => n.pitch === CROSS));
  });

  test('軌名寫明左右手、不同聲道（本站匯出的檔）', () => {
    const p = parseMidiBytes(midiBytes([
      { name: 'Piano (right hand)', channel: 0, notes: RIGHT },
      { name: 'Piano (left hand)', channel: 1, notes: LEFT },
    ]));
    expectHands(p.notes, RIGHT, LEFT);
  });

  test('兩軌同名（結尾有 NUL）、同聲道：平均音高較高的是右手，和軌的順序無關', () => {
    const r = { name: 'Piano\0', notes: RIGHT };
    const l = { name: 'Piano\0', notes: LEFT };
    expectHands(parseMidiBytes(midiBytes([r, l])).notes, RIGHT, LEFT);
    expectHands(parseMidiBytes(midiBytes([l, r])).notes, RIGHT, LEFT);
  });

  test('一軌放兩隻手：沒有資訊，照舊用猜的', () => {
    expectGuess([{ name: 'Piano', notes: [...RIGHT, ...LEFT] }]);
    expectGuess([{ name: 'Right Here With You', notes: [...RIGHT, ...LEFT] }]);
  });

  test('各種寫法的軌名；名稱優先於音高', () => {
    for (const [r, l] of [['RH', 'LH'], ['R.H.', 'L.H.'], ['Right', 'Left'], ['Piano_RH1', 'Piano_LH1'], ['Main droite', 'Main gauche'], [utf8('鋼琴（右手）'), utf8('鋼琴（左手）')], ['右手', '左手']]) {
      const hands = handsFromTracks([
        { name: r, program: 0, notes: [{ pitch: 50, start: 0 }] },
        { name: l, program: 0, notes: [{ pitch: 70, start: 0 }] },
      ]);
      assert.deepEqual(hands, ['right', 'left'], r);
    }
  });

  test('三軌以上：名稱寫明的照名稱，沒寫明的那一軌用猜的；都沒寫明就全部用猜的', () => {
    const pad: Ev[] = [[36, 0], [36, 2]];
    const p = parseMidiBytes(midiBytes([
      { name: 'Right Hand', notes: RIGHT },
      { name: 'Left Hand', notes: LEFT },
      { name: 'Strings', channel: 2, program: 48, notes: pad },
    ]));
    assert.equal(p.notes.filter((n) => !n.hand).length, 2);
    expectHands(p.notes, RIGHT, [...LEFT, ...pad]);
    expectGuess([{ notes: RIGHT }, { notes: LEFT }, { notes: pad }]);
  });

  test('兩軌但不是左右手：寧可用猜的', () => {
    const at = (ps: number[]): Ev[] => ps.map((p, i) => [p, i * 0.5]);
    // 音域差不多
    expectGuess([{ notes: at([60, 64, 67, 72, 67, 64, 60, 64]) }, { notes: at([57, 60, 64, 69, 64, 60, 57, 60]) }]);
    // 其中一軌幾乎是空的
    expectGuess([{ notes: RIGHT }, { notes: [[36, 0], [36, 2]] }]);
    // 不是鋼琴音色
    expectGuess([{ program: 40, notes: RIGHT }, { program: 42, notes: LEFT }]);
    expectGuess([{ program: 73, notes: RIGHT }, { program: 0, notes: LEFT }]);
    // 吉他的左右聲道
    expectGuess([{ name: 'Right', program: 25, notes: RIGHT }, { name: 'Left', program: 25, notes: LEFT }]);
    // 名稱是別的聲部
    expectGuess([{ name: 'Melody', notes: RIGHT }, { name: 'Piano', notes: LEFT }]);
    // 旋律 + 雙手都有的鋼琴：伴奏那一軌同時按的音一隻手彈不到
    expectGuess([{ notes: RIGHT }, { notes: at([36, 43, 36, 43, 36, 43, 36, 43]).flatMap(([p, t]): Ev[] => [[p, t], [p + 24, t]]) }]);
    // 名稱和音高矛盾
    expectGuess([{ name: 'Left Hand', notes: RIGHT }, { name: 'Piano', notes: LEFT }]);
  });
});

describe('note.hand 一路帶到每個用到左右手的地方', () => {
  const parsed = () => parseMidiBytes(midiBytes([{ name: 'Piano\0', notes: RIGHT }, { name: 'Piano\0', notes: LEFT }])).notes;

  test('練習：要彈的組、變淡、另一隻手的音不算錯', () => {
    const notes = parsed();
    const steps = buildSteps(notes, 'right');
    assert.deepEqual(steps.map((s) => s.pitches), RIGHT.map(([p]) => [p]));
    assert.equal(buildSteps(untagged(notes), 'right').length, RIGHT.length + 1, '用猜的會多要求一個左手的音');
    const p = new Practice(steps, 'right', notes);
    assert.equal(p.press(CROSS, 0), 'ignored');
    assert.equal(p.plays(notes.find((n) => n.pitch === CROSS)!), false);
    const left = new Practice(buildSteps(notes, 'left'), 'left', notes);
    left.seek(3);
    assert.equal(left.press(CROSS, 0), 'step');
  });

  test('樂譜、顏色、指法', () => {
    const notes = parsed();
    const cross = notes.find((n) => n.pitch === CROSS)!;
    assert.ok(leftHandNotes(notes).has(cross));
    const timing = parseMidiBytes(midiBytes([{ notes: RIGHT }, { notes: LEFT }])).timing;
    const staff = (key: 'treble' | 'bass', ns: Note[]) => buildScore(ns, timing).flatMap((m) => m[key]).flatMap((e) => e.pitches);
    assert.ok(staff('bass', notes).includes(CROSS));
    assert.ok(!staff('treble', notes).includes(CROSS));
    assert.ok(staff('treble', untagged(notes)).includes(CROSS));
    // 左手的指法跟只有左手這一份算出來的一樣
    const leftOnly = notes.filter((n) => n.hand === 'left');
    const all = pianoFingering(notes);
    assert.deepEqual(notes.flatMap((n, i) => (n.hand === 'left' ? [all[i]] : [])), [...pianoFingering(leftOnly)]);
  });

  test('延音踏板、移調會複製音符，左右手不變', () => {
    const { notes } = parseMidiBytes(midiBytes([
      { name: 'Piano\0', notes: RIGHT, cc: [[0.1, 1], [4.2, 0]] },
      { name: 'Piano\0', notes: LEFT },
    ]));
    assert.ok(notes.some((n) => n.duration > 1), '踏板有延長');
    expectHands(notes, RIGHT, LEFT);
    for (const semi of [-5, 7]) {
      const shift = (evs: Ev[]) => evs.map(([p, t]): Ev => [p + semi, t]);
      expectHands(transposeNotes(notes, semi), shift(RIGHT), shift(LEFT));
    }
  });

  test('匯出再開啟，左右手相同（含量化、移調、錄音的編碼、只有一隻手）', () => {
    const notes = parsed();
    const again = (ns: Note[], quantize = false) => parseMidiBytes(encodeMidi(planMidi(ns, { bpm: 120, quantize }), 'x', Midi)).notes;
    expectHands(again(notes), RIGHT, LEFT);
    expectHands(again(notes, true), RIGHT, LEFT);
    expectHands(again(again(notes)), RIGHT, LEFT);
    const up = transposeNotes(notes, 3);
    assert.deepEqual(pitches(splitHands(again(up)).bass), pitches(splitHands(up).bass));
    expectHands(parseMidiBytes(encodeRecording({ notes, pedal: [], duration: 6 }, 'x', 120, Midi)).notes, RIGHT, LEFT);
    expectHands(again(notes.filter((n) => n.hand === 'left')), [], LEFT);
  });

  test('曲子的識別碼不看左右手：練習紀錄還對得上', () => {
    const notes = parsed();
    assert.ok(notes.every((n) => n.hand));
    assert.equal(notesSongKey(notes), notesSongKey(untagged(notes)));
    // 固定值：算法改了，以前的紀錄就對不上了
    assert.equal(notesSongKey([{ pitch: 60, start: 0, duration: 0.5, velocity: 0.8, hand: 'left' }]), '1ac42e5d94e8dbc4ee3912a452513e7e');
    assert.equal(songKey(new Uint8Array([1, 2, 3])), '56cf37ab847497e1-3');
  });
});

describe('splitHands：只有一部分音有 hand', () => {
  const n = (pitch: number, start: number, hand?: 'left' | 'right'): Note => ({ pitch, start, duration: 0.4, velocity: 0.8, ...(hand && { hand }) });

  test('有 hand 的照它；沒有的用猜的，而且會參考有 hand 的音在哪裡', () => {
    // 兩手都在高音域：左手 64 附近、右手 84 附近
    const tagged = Array.from({ length: 8 }, (_, i) => [n(64, i, 'left'), n(84, i, 'right')]).flat();
    const added = [n(68, 3.5), n(80, 4.5)];
    const { treble, bass } = splitHands([...tagged, ...added]);
    assert.ok(tagged.every((x) => (x.hand === 'left' ? bass : treble).includes(x)));
    assert.ok(bass.includes(added[0]), '68 靠近左手');
    assert.ok(treble.includes(added[1]));
  });
});
