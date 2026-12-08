import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashBytes, notesSongKey } from './songKey';

test('hashBytes：32 位十六進位、相同內容相同結果、差一個 byte 就不同', () => {
  const a = hashBytes(new Uint8Array([1, 2, 3]));
  assert.match(a, /^[0-9a-f]{32}$/);
  assert.equal(hashBytes(new Uint8Array([1, 2, 3])), a);
  assert.notEqual(hashBytes(new Uint8Array([1, 2, 4])), a);
  assert.notEqual(hashBytes(new Uint8Array([1, 2, 3, 0])), a);
  assert.match(hashBytes(new Uint8Array()), /^[0-9a-f]{32}$/);
});

test('notesSongKey：音高或時間不同就不同', () => {
  const n = [{ pitch: 60, start: 0, duration: 0.5, velocity: 0.8 }];
  const k = notesSongKey(n as never);
  assert.equal(notesSongKey(n as never), k);
  assert.notEqual(notesSongKey([{ ...n[0], pitch: 61 }] as never), k);
  assert.notEqual(notesSongKey([{ ...n[0], start: 0.1 }] as never), k);
});
