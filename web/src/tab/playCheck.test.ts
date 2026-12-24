import { test } from 'node:test';
import assert from 'node:assert/strict';
import ToneMidi from '@tonejs/midi';
import { parseMidiBytes } from '@arpeglow/midi-core/midiFile';
import { demoMidiBytes } from '@arpeglow/midi-core/demoSong';
import { PLAYBACK_RATES } from '@arpeglow/midi-core/playback';
import { UKULELE_LOW_G_OPEN, UKULELE_OPEN } from '@arpeglow/midi-core/openStrings';
import type { Note } from '../transcribe/engine';
import { fingerSong, stageNotesFor } from '../transcribe/instrumentNotes';
import { findingText, placeEditorMessages } from './placeEditor.messages';
import { checkFingering, groupFindings, handSpanTooWide, jumpSeconds } from './playCheck';
import { fileFingering, type TabNote } from './tabFingering';

const zh = placeEditorMessages.source;
const at = (string: number, fret: number, start: number, open = [40, 45, 50, 55, 59, 64]): TabNote => ({ string, fret, pitch: open[string] + fret, start, duration: 0.4, velocity: 0.8 });
const check = (notes: TabNote[], opts: { rate?: number; capo?: number } = {}) => checkFingering(notes as Note[], fileFingering(notes, 'guitar')!, { instrument: 'guitar', ...opts });

test('示範曲：兩把琴、每種練法、每種速度都沒有問題', () => {
  const { notes } = parseMidiBytes(demoMidiBytes(ToneMidi.Midi));
  for (const [inst, open] of [['guitar', undefined], ['ukulele', UKULELE_OPEN], ['ukulele', UKULELE_LOW_G_OPEN]] as const)
    for (const method of ['melody', 'chords', 'original'] as const) {
      const stage = stageNotesFor(notes, inst, method, open);
      for (const rate of PLAYBACK_RATES) assert.deepEqual(checkFingering(stage, fingerSong(stage, inst, open), { instrument: inst, rate }), [], `${inst} ${method} ×${rate}`);
    }
});

test('沒有弦可以放的音：說出是哪個音', () => {
  // E2 F2 都只能在 6 弦
  const notes: Note[] = [40, 41].map((pitch) => ({ pitch, start: 0, duration: 1, velocity: 0.8 }));
  const f = checkFingering(notes, fingerSong(notes, 'guitar'), { instrument: 'guitar' });
  assert.equal(f.length, 1);
  assert.ok(f[0].issue.kind === 'unplaced' && f[0].issue.params.crowded);
  assert.match(findingText(f[0], zh), /^[EF]2 跟同時的音一起按不到/);
});

test('同一刻同一根弦兩個音才算；先後彈的、同音重複的不算', () => {
  const clash = check([at(1, 0, 0), at(1, 3, 0)]);
  assert.deepEqual(clash.map((f) => [f.issue.kind, findingText(f, zh)]), [['clash', '5 弦同時要彈空弦和 3 格，一根弦一次只能一個音']]);
  assert.deepEqual(check([at(1, 1, 0), at(1, 3, 0.04)]), []);
  assert.deepEqual(check([at(1, 3, 0), at(1, 3, 0)]), []);
});

test('手張不開：看實際距離，空弦不算', () => {
  const kinds = (a: number, b: number) => check([at(0, a, 0), at(3, b, 0)]).map((f) => f.issue.kind);
  assert.deepEqual(kinds(1, 5), []); // 程式自己也會編出差 4 格的按法
  assert.deepEqual(kinds(1, 6), ['stretch']);
  assert.deepEqual(kinds(7, 13), []); // 高把位的格子窄
  assert.deepEqual(kinds(0, 12), []);
  assert.equal(handSpanTooWide([{ fret: 1 }, { fret: 6 }], 'ukulele'), false);
  assert.equal(handSpanTooWide([{ fret: 1 }, { fret: 7 }], 'ukulele'), true);
  // 夾第 2 格：2 格是空弦，不用按
  assert.deepEqual(check([at(0, 2, 0), at(3, 8, 0)], { capo: 2 }), []);
  assert.equal(check([at(0, 2, 0), at(3, 8, 0)]).length, 1);
});

test('來不及換把位：看距離和目前的速度；中間是空弦時手可以先移', () => {
  // 第 1 格到第 12 格，隔 0.2 秒：小指按 12 格，食指只要到第 9 把位
  const far = [at(5, 1, 0), at(5, 12, 0.2)];
  const f = check(far);
  assert.deepEqual(f.map((x) => [x.issue.kind, x.group]), [['jump', 1]]);
  assert.match(findingText(f[0], zh), /^0\.20 秒內要從第 1 把位移到第 9 把位/);
  assert.deepEqual(check(far, { rate: 0.5 }), []);
  assert.equal(check(far, { rate: 1 }).length, 1);
  // 中間彈空弦：從上一個按弦的音開始算
  assert.deepEqual(check([at(5, 1, 0), at(5, 0, 0.2), at(5, 12, 0.4)]), []);
  // 3 格以內不算跳
  assert.deepEqual(check([at(5, 1, 0), at(5, 7, 0.1)]), []);
  assert.ok(jumpSeconds(12) > jumpSeconds(4));
});

test('很多處時照種類、說明收在一起，總數不變', () => {
  const notes = Array.from({ length: 10 }, (_, i) => [at(0, 1, i * 2), at(3, 9, i * 2)]).flat();
  const all = check(notes);
  const g = groupFindings(all);
  assert.equal(all.length, 10);
  assert.deepEqual(g.map((x) => [x.kind, x.count, x.items.length, x.items[0].at.length]), [['stretch', 10, 1, 10]]);
});
