import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Note } from './engine.ts';
import { splitHands } from '@arpeglow/midi-core/score'; // pragma: allowlist secret
import { notesForHand } from './listenHand.ts';

const note = (pitch: number, start: number, duration = 0.5): Note => ({ pitch, start, duration, velocity: 0.8 });

test('雙手沿用原陣列；單手和 splitHands 是同一批音符', () => {
  const notes: Note[] = [];
  for (let bar = 0; bar < 8; bar++) {
    const t = bar * 1.5;
    notes.push(note(43, t), note(79, t));
    for (const k of [0.5, 1]) notes.push(note(59, t + k), note(62, t + k), note(76 + (k === 1 ? 2 : 0), t + k));
  }
  assert.equal(notesForHand(notes, 'both'), notes);
  const { treble, bass } = splitHands(notes);
  assert.deepEqual(notesForHand(notes, 'right'), notes.filter((n) => treble.includes(n)));
  assert.deepEqual(notesForHand(notes, 'left'), notes.filter((n) => bass.includes(n)));
  assert.ok(bass.some((n) => n.pitch === 62));
  assert.ok(!notesForHand(notes, 'right').some((n) => n.pitch === 62), 'D4 在低音譜，不是用中央 C 切給右手');
});

test('音符有 hand（檔案的分軌）時照它，左手的 G4 不會跑到右手', () => {
  const notes: Note[] = [{ ...note(76, 0), hand: 'right' }, { ...note(48, 0), hand: 'left' }, { ...note(67, 1), hand: 'left' }];
  assert.deepEqual(notesForHand(notes, 'right').map((n) => n.pitch), [76]);
  assert.deepEqual(notesForHand(notes, 'left').map((n) => n.pitch), [48, 67]);
});
