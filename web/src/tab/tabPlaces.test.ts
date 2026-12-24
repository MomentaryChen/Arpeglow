import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { transposeNotes } from '@arpeglow/midi-core/playback';
import { UKULELE_LOW_G_OPEN, UKULELE_OPEN } from '@arpeglow/midi-core/openStrings';
import type { Note } from '../transcribe/engine';
import { fingerSong, stageNotesFor } from '../transcribe/instrumentNotes';
import { fileFingering, type TabNote } from './tabFingering';
import {
  applyPlaces, loadPlaces, MAX_PLACE_SONGS, MAX_SONG_PLACES, noteKey, placeOptions, resetPlacesMemory, savePlaces, setKey, songPlacesKey, TAB_PLACES_KEY, withChoice, withoutNote, type Places,
} from './tabPlaces';

const n = (pitch: number, start: number): Note => ({ pitch, start, duration: 0.4, velocity: 0.8 });
const melody = [n(64, 0), n(65, 0.5), n(67, 1), n(64, 1.5)];
const pins = (...list: [Note, number, number][]): Places => new Map(list.map(([x, string, fret]) => [noteKey(x), { string, fret }]));
const kv = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
beforeEach(() => resetPlacesMemory());

test('換位置：只動那個音，手指與把位重算，標成改過；原本的指法沒被改到', () => {
  const base = fingerSong(melody, 'guitar');
  const before = JSON.stringify(base.groups);
  const f = applyPlaces(base, melody, pins([melody[2], 4, 8]), 'guitar');
  const spot = f.spots.get(melody[2])!;
  assert.deepEqual([spot.string, spot.fret, spot.pitch], [4, 8, 67]);
  assert.ok(spot.finger >= 1 && spot.position >= 4);
  assert.deepEqual([...f.edited!], [melody[2]]);
  for (const i of [0, 1, 3]) assert.deepEqual([f.spots.get(melody[i])!.string, f.spots.get(melody[i])!.fret], [base.spots.get(melody[i])!.string, base.spots.get(melody[i])!.fret]);
  assert.equal(f.groups[2].spots[0], spot);
  assert.equal(JSON.stringify(base.groups), before);
});

test('對不上的不套，全部都沒套就是原本那一份', () => {
  const base = fingerSong(melody, 'guitar');
  for (const bad of [pins([melody[0], 4, 6]), pins([melody[0], 9, 0]), pins([melody[0], 0, 24]), new Map([['99:64', { string: 4, fret: 5 }]]), new Map()]) assert.equal(applyPlaces(base, melody, bad, 'guitar'), base);
  // 跟同時的音搶同一根弦：整組不套
  const chord = [n(60, 0), n(64, 0)];
  const b = fingerSong(chord, 'guitar');
  const taken = b.spots.get(chord[0])!.string;
  assert.equal(applyPlaces(b, chord, pins([chord[1], taken, 64 - [40, 45, 50, 55, 59, 64][taken]]), 'guitar'), b);
});

test('檔案的指法：沒改的組留著檔案寫的手指，改過的組重算', () => {
  const file: TabNote[] = [
    { ...n(60, 0), string: 3, fret: 5, finger: 2 },
    { ...n(62, 1), string: 3, fret: 7, finger: 4 },
  ];
  const base = fileFingering(file, 'guitar')!;
  const f = applyPlaces(base, file, pins([file[1], 4, 3]), 'guitar');
  assert.deepEqual([f.spots.get(file[0])!.finger, f.spots.get(file[0])!.fromFile], [2, true]);
  assert.equal(f.spots.get(file[1])!.fromFile, undefined);
  assert.equal(f.fileFingers, true);
  assert.equal(f.unplaced.size, 0);
});

test('可以換的位置：音高都一樣、每根弦最多一個、按得到的在前', () => {
  const base = fingerSong(melody, 'guitar');
  const list = placeOptions({ notes: melody, base, fingering: base, places: new Map(), instrument: 'guitar' }, melody[0]);
  const open = [40, 45, 50, 55, 59, 64];
  assert.ok(list.length >= 4);
  assert.ok(list.every((o) => open[o.string] + o.fret === 64 && o.fret <= 15));
  assert.equal(new Set(list.map((o) => o.string)).size, list.length);
  assert.equal(list.filter((o) => o.current && o.original).length, 1);
  const hard = list.map((o) => !!o.problem);
  assert.deepEqual(hard, [...hard].sort((a, b) => Number(a) - Number(b)));
});

test('弦被同時的音佔住：兩個音一起換，不會有兩個音在同一根弦', () => {
  // C4 在 2 弦 1 格、E4 在 1 弦空弦；E4 換到 2 弦 5 格時，C4 要讓開
  const chord = [n(60, 0), n(64, 0)];
  const base = fingerSong(chord, 'guitar');
  const ctx = { notes: chord, base, fingering: base, places: new Map() as Places, instrument: 'guitar' as const };
  const o = placeOptions(ctx, chord[1]).find((x) => x.string === base.spots.get(chord[0])!.string)!;
  assert.equal(o.swap?.note, chord[0]);
  const places = withChoice(new Map(), base, chord[1], o);
  const f = applyPlaces(base, chord, places, 'guitar');
  assert.equal(f.edited?.size, 2);
  assert.notEqual(f.spots.get(chord[0])!.string, f.spots.get(chord[1])!.string);
  // 每一個列出來的選擇都不會撞弦，而且真的套得上
  for (const note of chord)
    for (const x of placeOptions(ctx, note)) {
      const g = applyPlaces(base, chord, withChoice(new Map(), base, note, x), 'guitar');
      assert.deepEqual([g.spots.get(note)!.string, g.spots.get(note)!.fret], [x.string, x.fret]);
      assert.equal(new Set(g.groups[0].spots.map((s) => s.string)).size, 2);
    }
  // 還原其中一個：搶到同一根弦的另一個也還原
  assert.equal(applyPlaces(base, chord, withoutNote(places, base, chord, chord[0]), 'guitar'), base);
});

test('沒有位置的音：讓別的音換弦就放得下', () => {
  const chord = [n(64, 0), n(65, 0)];
  const base = fingerSong(chord, 'guitar');
  assert.equal(base.unplaced.size, 0);
  const forced = { ...base, spots: new Map([[chord[0], base.spots.get(chord[0])!]]), unplaced: new Set([chord[1]]), groups: [{ start: 0, spots: [base.spots.get(chord[0])!] }] };
  const list = placeOptions({ notes: chord, base: forced, fingering: forced, places: new Map(), instrument: 'guitar' }, chord[1]);
  assert.ok(list.length > 0 && list.every((o) => !o.current));
  const f = applyPlaces(forced, chord, withChoice(new Map(), forced, chord[1], list[0]), 'guitar');
  assert.equal(f.unplaced.size, 0);
  assert.equal(f.groups[0].spots.length, 2);
});

test('移調夾後面的格子不列出來', () => {
  const file: TabNote[] = [{ ...n(64, 0), string: 4, fret: 5 }];
  const base = fileFingering(file, 'guitar')!;
  const list = placeOptions({ notes: file, base, fingering: base, places: new Map(), instrument: 'guitar', capo: 3 }, file[0]);
  assert.ok(list.every((o) => o.fret >= 3));
  assert.ok(!list.some((o) => o.string === 5));
});

test('換練法、移調、換定弦各記一份：不會接到別的音，切回來還在', () => {
  const s = kv();
  const song = [n(60, 0), n(64, 0), n(65, 1)];
  const key = songPlacesKey('abc', 'guitar');
  const stage = stageNotesFor(song, 'guitar', 'melody');
  savePlaces(key, setKey('melody', 0), pins([stage[0], 4, 5]), s);
  const apply = (method: 'melody' | 'chords', semi: number) => {
    const notes = stageNotesFor(transposeNotes(song, semi), 'guitar', method);
    return applyPlaces(fingerSong(notes, 'guitar'), notes, loadPlaces(key, setKey(method, semi), s).places, 'guitar').edited?.size ?? 0;
  };
  assert.equal(apply('melody', 0), 1);
  // 移調 +4 之後同一個時間的 E4 是原本的 C4：不能接上去
  assert.equal(apply('chords', 4), 0);
  assert.equal(apply('melody', 1), 0);
  assert.equal(apply('chords', 0), 0);
  assert.equal(apply('melody', 0), 1);
  assert.equal(loadPlaces(key, setKey('chords', 0), s).others, 1);
  const uke = [UKULELE_OPEN, UKULELE_LOW_G_OPEN].map((o) => songPlacesKey('abc', 'ukulele', o));
  assert.equal(new Set([key, ...uke]).size, 3);
});

test('儲存：壞掉的資料當成沒有；有上限；存不進去時這次開頁還在', () => {
  const s = kv();
  const set = setKey('melody', 0);
  s.setItem(TAB_PLACES_KEY, '{"x":{"at":1,"sets":{"melody:0":{"0:64":[1,"2"],"1:64":[4,5]}}},"y":3}');
  assert.deepEqual([...loadPlaces('x', set, s).places], [['1:64', { string: 4, fret: 5 }]]);
  s.setItem(TAB_PLACES_KEY, '{oops');
  assert.equal(loadPlaces('x', set, s).places.size, 0);

  const one = pins([melody[0], 4, 5]);
  for (let i = 0; i <= MAX_PLACE_SONGS; i++) assert.equal(savePlaces(`s${i}`, set, one, s, i), 'saved');
  assert.equal(loadPlaces('s0', set, s).places.size, 0);
  assert.equal(loadPlaces(`s${MAX_PLACE_SONGS}`, set, s).places.size, 1);
  const many: Places = new Map(Array.from({ length: MAX_SONG_PLACES + 1 }, (_, i) => [`${i}:64`, { string: 4, fret: 5 }]));
  assert.equal(savePlaces('s5', set, many, s, 99), 'full');
  assert.equal(loadPlaces('s5', set, s).places.size, 1);
  savePlaces('s5', set, new Map(), s, 100);
  assert.ok(!s.getItem(TAB_PLACES_KEY)!.includes('"s5"'));

  const blocked = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
  assert.equal(savePlaces('b', set, one, blocked), 'memory');
  assert.equal(loadPlaces('b', set, blocked).places.size, 1);
  assert.equal(savePlaces('b', set, one, null), 'memory');
});
