import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transposeNotes } from '@arpeglow/midi-core/playback';
import type { Note } from './engine';
import type { InstrumentId, PracticeMethod } from '@arpeglow/midi-core/instrument';
import type { ListenHand } from './transportPrefs';
import { fingerNotes, fingerSong, fretSpotsFor, initialStringMethod, loadShowFingers, nextGroupSpots, nextPitches, saveShowFingers, soundingGroupPitches, soundingNotesFor, stageNotesFor } from './instrumentNotes';
import { pitchAt, placeOnFretboard } from '@arpeglow/midi-core/instrument';

function instrumentNotes(heard: Note[], instrument: InstrumentId, method: PracticeMethod, listenHand: ListenHand) {
  const stage = stageNotesFor(heard, instrument, method);
  return { stage, sounding: soundingNotesFor(stage, instrument, listenHand) };
}

const n = (pitch: number, start: number, duration = 0.5): Note => ({ pitch, start, duration, velocity: 0.8 });

// C 大三和弦（低音 C3 + 右手 C4 E4 G4），再一個 D5
const song = [n(48, 0), n(60, 0), n(64, 0), n(67, 0), n(74, 1)];

test('piano keeps the transposed notes and lets preview mute one hand', () => {
  const both = instrumentNotes(song, 'piano', 'both', 'both');
  assert.equal(both.stage, song);
  assert.equal(both.sounding, song);
  const right = instrumentNotes(song, 'piano', 'right', 'right');
  assert.equal(right.stage, song);
  assert.ok(right.sounding.every((x) => x.pitch >= 60));
});

test('guitar melody is shown and heard even before play-along, ignoring the listen hand', () => {
  const g = instrumentNotes(song, 'guitar', 'melody', 'left');
  assert.equal(g.stage, g.sounding);
  assert.deepEqual(
    g.stage.map((x) => [x.pitch, x.start]),
    [
      [67, 0],
      [74, 1],
    ],
  );
});

test('ukulele chords stay inside the ukulele range', () => {
  const u = instrumentNotes(song, 'ukulele', 'chords', 'both');
  assert.ok(u.stage.length >= 2);
  for (const x of u.stage) assert.ok(x.pitch >= 60 && x.pitch <= 81, `pitch ${x.pitch}`);
});

test('transpose is applied before the notes are arranged', () => {
  const up = instrumentNotes(transposeNotes(song, 2), 'guitar', 'melody', 'both');
  assert.deepEqual(
    up.stage.map((x) => x.pitch),
    [69, 76],
  );
});

test('nextPitches returns the next group after the position', () => {
  assert.deepEqual(nextPitches(song, -1), [48, 60, 64, 67]);
  assert.deepEqual(nextPitches(song, 0), [74]);
  assert.deepEqual(nextPitches(song, 1), []);
});

test('fingerNotes puts every playable note on a string and fret that sounds its pitch', () => {
  const chord = [n(48, 0), n(52, 0.01), n(55, 0.02), n(60, 1)];
  const spots = fingerNotes(chord, 'guitar');
  assert.equal(spots.size, 4);
  for (const note of chord) {
    const s = spots.get(note)!;
    assert.equal(pitchAt('guitar', s.string, s.fret), note.pitch);
  }
  // 同一組跟指板一樣：一起找指法
  const together = placeOnFretboard([48, 52, 55], 'guitar');
  for (const note of chord.slice(0, 3)) {
    const { string, fret, pitch } = spots.get(note)!;
    assert.deepEqual({ string, fret, pitch }, together.find((t) => t.pitch === note.pitch));
  }
});

test('fingerNotes leaves out notes the instrument cannot reach', () => {
  const spots = fingerNotes([n(30, 0), n(64, 1)], 'guitar');
  assert.equal(spots.size, 1);
});

test('soundingGroupPitches keeps only the newest group that is still sounding', () => {
  const notes = [n(48, 0, 3), n(60, 1, 0.5), n(64, 1.02, 0.5)];
  assert.deepEqual(soundingGroupPitches(notes, 0.5), [48]);
  assert.deepEqual(soundingGroupPitches(notes, 1.2), [60, 64]); // 48 還在響，但不是最新的一組
  assert.deepEqual(soundingGroupPitches(notes, 2), []); // 最新那組已經放開
  assert.deepEqual(soundingGroupPitches(notes, -1), []);
});

test('guitar original keeps every note of a guitar part as written', () => {
  // 開放 G 和弦（G2 B2 D3 G3 B3 G4），再一段單音
  const part = [n(43, 0), n(47, 0.01), n(50, 0.02), n(55, 0.03), n(59, 0.04), n(67, 0.05), n(62, 1), n(64, 1.5)];
  const stage = stageNotesFor(part, 'guitar', 'original');
  assert.deepEqual(
    stage.map((x) => [x.pitch, x.start, x.duration]),
    part.map((x) => [x.pitch, x.start, x.duration]),
  );
  const f = fingerSong(stage, 'guitar');
  assert.equal(f.unplaced.size, 0);
  assert.equal(f.spots.size, part.length);
});

test('fingerSong flags notes that cannot be held together instead of dropping them', () => {
  // 兩個音都只能在 6 弦（E2、F2）：同一組按不下去
  const stage = stageNotesFor([n(40, 0), n(41, 0)], 'guitar', 'original');
  assert.equal(stage.length, 2);
  const f = fingerSong(stage, 'guitar');
  assert.equal(f.spots.size + f.unplaced.size, 2);
  assert.equal(f.unplaced.size, 1);
});

test('the fretboard and the TAB lane use the same fingering', () => {
  // 第五把位的下行音階：單獨找 G4 會跑回 1 弦 3 品，一起找會留在把位裡
  const run = [72, 71, 69, 67, 65, 62, 60].map((p, i) => n(p, i * 0.5, 0.4));
  const f = fingerSong(run, 'guitar');
  for (const note of run) {
    const tab = f.spots.get(note)!;
    assert.deepEqual(fretSpotsFor(f, note.start, [note.pitch], 'guitar'), [tab]);
    assert.ok(tab.fret >= 4, `${note.pitch} 在 ${tab.fret} 品`);
  }
  assert.deepEqual(fingerNotes(run, 'guitar'), f.spots);
  // 找不到那一組（沒給指法）才單獨找
  assert.deepEqual(fretSpotsFor(null, 1.5, [67], 'guitar'), placeOnFretboard([67], 'guitar'));
});

test('a guitar MIDI starts on the original arrangement unless the user already chose a method', () => {
  assert.equal(initialStringMethod(null, 'guitar', 'guitar'), 'original');
  // 鋼琴曲、示範曲：先練旋律
  assert.equal(initialStringMethod(null, 'guitar', null), 'melody');
  assert.equal(initialStringMethod(null, 'guitar', 'piano'), 'melody');
  // 吉他譜在烏克麗麗上：重新編，先練旋律
  assert.equal(initialStringMethod(null, 'ukulele', 'guitar'), 'melody');
  // 自己選過練法：照舊
  assert.equal(initialStringMethod('chords', 'guitar', 'guitar'), 'chords');
});

test('next group on the fretboard skips the rest of a strum the playhead is inside', () => {
  // 刷 C 和弦（音稍微錯開），之後一個 A4
  const strum = [n(48, 0), n(52, 0.01), n(55, 0.02), n(60, 0.03), n(64, 0.04)];
  const stage = stageNotesFor([...strum, n(69, 1)], 'guitar', 'original');
  const f = fingerSong(stage, 'guitar');
  assert.equal(f.groups.length, 2);
  // 播放線停在刷弦的第一和第二個音中間：下一組是 A4，不是刷弦的後半
  assert.deepEqual(nextGroupSpots(f, 0.005), f.groups[1].spots);
  assert.deepEqual(nextGroupSpots(f, -1), f.groups[0].spots);
  assert.deepEqual(nextGroupSpots(f, 2), []);
});

test('fingerSong adds a finger to every spot: open strings 0, fretted 1–4 inside the position', () => {
  // 第五把位的下行音階
  const run = [72, 71, 69, 67, 65, 62, 60].map((p, i) => n(p, i * 0.5, 0.4));
  const f = fingerSong(run, 'guitar');
  for (const note of run) {
    const s = f.spots.get(note)!;
    if (s.fret === 0) assert.equal(s.finger, 0);
    else {
      assert.ok(s.finger >= 1 && s.finger <= 4, `${note.pitch}: finger ${s.finger}`);
      assert.ok(s.fret >= s.position && s.fret <= s.position + 4);
    }
  }
  // 指板拿到的那一組也帶手指
  const [spot] = fretSpotsFor(f, run[0].start, [run[0].pitch], 'guitar');
  assert.equal(spot.finger, f.spots.get(run[0])!.finger);
  // 第一個按弦的音標出要把手放到哪個把位
  assert.equal(f.groups[0].spots[0].shiftTo, f.groups[0].spots[0].position);
});

test('fingerSong gives an open C chord the chord-library fingers', () => {
  // 照原譜：C3 E3 G3 C4 E4（x32010）
  const strum = [48, 52, 55, 60, 64].map((p, i) => n(p, i * 0.01));
  const f = fingerSong(stageNotesFor(strum, 'guitar', 'original'), 'guitar');
  const fingers = f.groups[0].spots.map((s) => `${s.string}:${s.fret}:${s.finger}`);
  assert.deepEqual(fingers, ['1:3:3', '2:2:2', '3:0:0', '4:1:1', '5:0:0']);
});

test('fingerSong does not change the cached spots of fingerSequence', () => {
  // 同樣的音出現兩次（不同把位前後文），每組的物件各自一份
  const notes = [n(64, 0), n(76, 1), n(64, 2)];
  const f = fingerSong(notes, 'guitar');
  assert.notEqual(f.groups[0].spots[0], f.groups[2].spots[0]);
});

test('showing fingers on the TAB lane: on for melody by default, then the user choice is kept', () => {
  const store = new Map<string, string>();
  const prev = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => void store.set(k, v),
    },
  });
  try {
    assert.equal(loadShowFingers('melody'), true);
    assert.equal(loadShowFingers('chords'), false);
    assert.equal(loadShowFingers('original'), false);
    saveShowFingers(true);
    assert.equal(store.get('yt2midi.tabFingers'), '1');
    assert.equal(loadShowFingers('chords'), true);
    saveShowFingers(false);
    assert.equal(loadShowFingers('melody'), false);
  } finally {
    if (prev === undefined) Reflect.deleteProperty(globalThis, 'localStorage');
    else Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prev });
  }
});

test('low-G ukulele: stage notes and fingering keep G3 on string 4', () => {
  const lowG = [55, 60, 64, 69];
  const heard = [
    { pitch: 55, start: 0, duration: 0.4, velocity: 0.8 },
    { pitch: 57, start: 0.5, duration: 0.4, velocity: 0.8 },
  ];
  assert.deepEqual(stageNotesFor(heard, 'ukulele', 'melody').map((n) => n.pitch), [67, 69]);
  const stage = stageNotesFor(heard, 'ukulele', 'melody', lowG);
  assert.deepEqual(stage.map((n) => n.pitch), [55, 57]);
  const f = fingerSong(stage, 'ukulele', lowG);
  assert.deepEqual(f.groups.map((g) => g.spots.map((s) => [s.string, s.fret])), [[[0, 0]], [[0, 2]]]);
  assert.deepEqual(fretSpotsFor(null, null, [55], 'ukulele', lowG), [{ string: 0, fret: 0, pitch: 55 }]);
});
