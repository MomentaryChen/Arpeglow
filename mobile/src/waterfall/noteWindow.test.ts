import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Note } from '@arpeglow/midi-core/note';
import { indexNotes, lowerBound, visibleNotes } from './noteWindow';

const n = (pitch: number, start: number, duration: number): Note => ({ pitch, start, duration, velocity: 1 });

test('lowerBound', () => {
  const notes = [n(60, 0, 1), n(61, 1, 1), n(62, 1, 1), n(63, 2, 1)];
  assert.equal(lowerBound(notes, -1), 0);
  assert.equal(lowerBound(notes, 1), 1);
  assert.equal(lowerBound(notes, 1.5), 3);
  assert.equal(lowerBound(notes, 9), 4);
});

test('visibleNotes = brute force filter, including long notes that started long ago', () => {
  const notes: Note[] = [];
  // deterministic pseudo-random song
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 400; i++) notes.push(n(40 + Math.floor(rnd() * 40), rnd() * 120, 0.05 + rnd() * (i % 50 === 0 ? 20 : 1.5)));
  notes.sort((a, b) => a.start - b.start);
  const idx = indexNotes(notes);
  for (const pos of [0, 3.3, 10, 47.25, 80, 119, 130]) {
    const top = pos + 4;
    const brute = notes.filter((x) => x.start <= top && x.start + x.duration > pos);
    assert.deepEqual(visibleNotes(idx, pos, top), brute, `at ${pos}`);
  }
});

test('a note starting exactly at the top of the screen is included', () => {
  const idx = indexNotes([n(60, 0, 1), n(62, 4, 1), n(64, 4, 1), n(65, 5, 1)]);
  assert.deepEqual(visibleNotes(idx, 0.5, 4).map((x) => x.pitch), [60, 62, 64]);
});

test('indexNotes: left-hand notes follow the tracks, including one above middle C', () => {
  const left: Note = { ...n(67, 0, 1), hand: 'left' };
  const right: Note = { ...n(76, 0, 1), hand: 'right' };
  const idx = indexNotes([left, right]);
  assert.ok(idx.left.has(left));
  assert.ok(!idx.left.has(right));
  // the frame loop looks up the same objects
  assert.ok(visibleNotes(idx, 0.5, 4).some((x) => idx.left.has(x)));
});
