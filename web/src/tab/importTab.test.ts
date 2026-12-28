import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as at from '@coderline/alphatab/core';
import { GUITAR, UKULELE } from '@arpeglow/midi-core/instrument';
import { defaultTrack, fileFingeringProblem, isMidiBytes, isMusicXml, parseTab } from './importTab';
import { fingeringProblemText, tabMessages } from './messages';
import { fileFingering } from './tabFingering';

const enc = (s: string) => new TextEncoder().encode(s);
const guitarXml = readFileSync(new URL('./fixtures/guitar-tab.musicxml', import.meta.url));

/** 小小的 MusicXML：一軌，可以給定弦、音色、反覆，notes 是 <note> 的內容 */
function xml(opts: { tuning: [string, number][]; program?: number; measures: string[]; staves?: number }) {
  const lines = opts.tuning
    .map(([step, oct], i) => `<staff-tuning line="${i + 1}"><tuning-step>${step}</tuning-step><tuning-octave>${oct}</tuning-octave></staff-tuning>`)
    .join('');
  const program = opts.program ? `<midi-instrument id="P1-I1"><midi-program>${opts.program}</midi-program></midi-instrument>` : '';
  const attrs = `<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>${opts.tuning.length}</staff-lines>${lines}</staff-details></attributes><direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>60</per-minute></metronome></direction-type><sound tempo="60"/></direction>`;
  const body = opts.measures.map((m, i) => `<measure number="${i + 1}">${i === 0 ? attrs : ''}${m}</measure>`).join('');
  return enc(
    `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Uke</part-name>${program}</score-part></part-list><part id="P1">${body}</part></score-partwise>`,
  );
}

const note = (step: string, oct: number, string: number, fret: number, extra = '', dur = 1) =>
  `<note>${extra}<pitch><step>${step}</step><octave>${oct}</octave></pitch><duration>${dur}</duration><type>quarter</type><notations><technical><string>${string}</string><fret>${fret}</fret></technical></notations></note>`;

const STANDARD: [string, number][] = [
  ['E', 2],
  ['A', 2],
  ['D', 3],
  ['G', 3],
  ['B', 3],
  ['E', 4],
];

test('MusicXML TAB: strings, frets, fingers and seconds come from the file', () => {
  const tab = parseTab(at, new Uint8Array(guitarXml));
  assert.equal(tab.title, '測試指彈');
  assert.equal(tab.tracks.length, 1);
  const t = tab.tracks[0];
  assert.deepEqual(t.tuning?.open, [...GUITAR.open]);
  assert.equal(t.tuning?.kind, 'guitar');
  assert.equal(t.tuning?.standard, true);
  assert.equal(t.hasFrets, true);
  assert.equal(t.hasFingers, true);
  // 60 BPM：一拍一秒。C3 在 5 弦（index 1）3 品，無名指
  const first = t.notes[0];
  assert.deepEqual({ pitch: first.pitch, start: first.start, string: first.string, fret: first.fret, finger: first.finger }, { pitch: 48, start: 0, string: 1, fret: 3, finger: 3 });
  assert.equal(t.notes[1].finger, 2);
  // C4 寫在 3 弦 5 品（程式自己會找 2 弦 1 品），要照檔案
  const c4 = t.notes.find((n) => n.pitch === 60)!;
  assert.deepEqual([c4.string, c4.fret, c4.start], [3, 5, 3]);
  for (const n of t.notes) assert.equal(GUITAR.open[n.string!] + n.fret!, n.pitch);
  // 第二小節的和弦：兩個音同時開始，二分音符 = 2 秒
  const chord = t.notes.filter((n) => n.start === 4);
  assert.deepEqual(chord.map((n) => n.pitch).sort(), [48, 64]);
  assert.ok(chord.every((n) => Math.abs(n.duration - 2) < 1e-9));
  assert.equal(tab.duration, 8);
  assert.deepEqual(tab.timing.tempos, [{ beat: 0, sec: 0, bpm: 60 }]);
  assert.deepEqual(tab.timing.meters, [{ beat: 0, num: 4, den: 4 }]);
  assert.equal(tab.timing.assumed, false);
  assert.equal(fileFingeringProblem(t, 'guitar'), null);
  assert.ok(fileFingering(t.notes, 'guitar'));
});

test('MusicXML fingering numbers are guitar numbers whether or not the part names a guitar sound', () => {
  for (const program of [undefined, 26]) {
    const bytes = xml({ tuning: STANDARD, program, measures: [`<note><pitch><step>C</step><octave>3</octave></pitch><duration>4</duration><type>whole</type><notations><technical><string>5</string><fret>3</fret><fingering>3</fingering></technical></notations></note>`] });
    const t = parseTab(at, bytes).tracks[0];
    assert.equal(t.notes[0].finger, 3, `program ${program}`);
  }
});

test('ukulele TAB maps string 4 (high G) to index 0', () => {
  const bytes = xml({
    tuning: [
      ['G', 4],
      ['C', 4],
      ['E', 4],
      ['A', 4],
    ],
    measures: [note('G', 4, 4, 0) + note('C', 4, 3, 0) + note('E', 4, 2, 0) + note('C', 5, 1, 3)],
  });
  const t = parseTab(at, bytes).tracks[0];
  assert.deepEqual(t.tuning?.open, [...UKULELE.open]);
  assert.equal(t.tuning?.kind, 'ukulele');
  assert.equal(t.tuning?.standard, true);
  assert.deepEqual(
    t.notes.map((n) => [n.pitch, n.string, n.fret]),
    [
      [67, 0, 0],
      [60, 1, 0],
      [64, 2, 0],
      [72, 3, 3],
    ],
  );
  assert.equal(defaultTrack([t], 'ukulele'), 0);
  const problem = fileFingeringProblem(t, 'guitar')!;
  assert.deepEqual(problem, { kind: 'otherInstrument', params: { track: 'ukulele', instrument: 'guitar' } });
  assert.equal(fingeringProblemText(problem, tabMessages.source), '這一軌是烏克麗麗譜，你目前選的是吉他。');
});

test('repeats play the bar twice and ties lengthen the first note', () => {
  const bytes = xml({
    tuning: STANDARD,
    measures: [
      `<barline location="left"><repeat direction="forward"/></barline>` +
        note('E', 4, 1, 0, '', 2).replace('<notations>', '<tie type="start"/><notations><tied type="start"/>') +
        note('E', 4, 1, 0, '', 2).replace('<notations>', '<tie type="stop"/><notations><tied type="stop"/>') +
        `<barline location="right"><repeat direction="backward"/></barline>`,
      note('B', 3, 2, 0, '', 4),
    ],
  });
  const t = parseTab(at, bytes).tracks[0];
  assert.deepEqual(
    t.notes.map((n) => [n.pitch, n.start, n.duration]),
    [
      [64, 0, 4],
      [64, 4, 4],
      [59, 8, 4],
    ],
  );
});

test('frets past the drawn fretboard fall back with a reason', () => {
  const t = parseTab(at, xml({ tuning: STANDARD, measures: [note('A', 5, 1, 17, '', 4)] })).tracks[0];
  assert.equal(t.notes[0].fret, 17);
  assert.equal(fingeringProblemText(fileFingeringProblem(t, 'guitar')!, tabMessages.source), '這一軌有音按在第 17 品，網站的吉他指板只畫到第 15 品。');
});

test('non-standard tuning is detected and explained', () => {
  const dropD: [string, number][] = [['D', 2], ...STANDARD.slice(1)];
  const t = parseTab(at, xml({ tuning: dropD, measures: [note('D', 2, 6, 0, '', 4)] })).tracks[0];
  assert.equal(t.tuning?.kind, 'guitar');
  assert.equal(t.tuning?.standard, false);
  assert.equal(t.notes[0].pitch, 38);
  assert.deepEqual(fileFingeringProblem(t, 'guitar'), { kind: 'tuning', params: { tuning: 'D2 A2 D3 G3 B3 E4', instrument: 'guitar' } });
});

test('Guitar Pro 7 file written by alphaTab: capo is added to the frets', () => {
  const score = at.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(guitarXml), new at.Settings());
  score.tracks[0].staves[0].capo = 2;
  score.tracks[0].playbackInfo.program = 25;
  // Guitar Pro 存的是手指本身（3 = 無名指），不經過 MusicXML 的編號
  score.tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0].leftHandFinger = 3;
  const gp = new at.exporter.Gp7Exporter().export(score, new at.Settings());
  assert.equal(isMusicXml(gp), false);
  const tab = parseTab(at, gp);
  const t = tab.tracks[0];
  assert.equal(t.capo, 2);
  const first = t.notes[0];
  // 夾 2：5 弦 3 品聽起來是 D3，從琴頭算是 5 品
  assert.deepEqual([first.pitch, first.string, first.fret], [50, 1, 5]);
  for (const n of t.notes) assert.equal(GUITAR.open[n.string!] + n.fret!, n.pitch);
  assert.equal(first.finger, 3);
});

test('track picking prefers the current instrument and skips drums', () => {
  const tab = parseTab(at, new Uint8Array(guitarXml));
  const g = tab.tracks[0];
  const uke = { ...g, index: 1, tuning: { kind: 'ukulele' as const, standard: true, label: '', open: [...UKULELE.open] } };
  const drums = { ...g, index: 2, percussion: true };
  assert.equal(defaultTrack([drums, g, uke], 'ukulele'), 2);
  assert.equal(defaultTrack([drums, g, uke], 'guitar'), 1);
  assert.equal(defaultTrack([drums], 'guitar'), -1);
});

test('file type sniffing', () => {
  assert.equal(isMidiBytes(enc('MThd\0\0\0\x06')), true);
  assert.equal(isMidiBytes(guitarXml), false);
  assert.equal(isMusicXml(new Uint8Array(guitarXml)), true);
  assert.equal(isMusicXml(enc('﻿  <score-partwise/>')), true);
  assert.throws(() => parseTab(at, enc('not a score')), { code: 'unreadable' });
});

test('a part with notation and TAB staves is read once, from the TAB staff', () => {
  const tuning = STANDARD.map(([s, o], i) => `<staff-tuning line="${i + 1}"><tuning-step>${s}</tuning-step><tuning-octave>${o}</tuning-octave></staff-tuning>`).join('');
  const pn = (staff: number, technical: string) =>
    `<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><type>whole</type><staff>${staff}</staff>${technical}</note>`;
  const bytes = enc(
    `<?xml version="1.0"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1"><measure number="1">` +
      `<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef><clef number="2"><sign>TAB</sign><line>5</line></clef><staff-details number="2"><staff-lines>6</staff-lines>${tuning}</staff-details></attributes>` +
      pn(1, '') +
      `<backup><duration>4</duration></backup>` +
      pn(2, '<notations><technical><string>3</string><fret>5</fret></technical></notations>') +
      `</measure></part></score-partwise>`,
  );
  const t = parseTab(at, bytes).tracks;
  assert.equal(t.length, 1);
  assert.deepEqual(
    t[0].notes.map((n) => [n.pitch, n.string, n.fret]),
    [[60, 3, 5]],
  );
});
