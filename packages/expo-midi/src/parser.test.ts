import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MidiStreamParser, dataLength, normalizeOutgoing } from './parser';

function parse(...chunks: number[][]): number[][] {
  const p = new MidiStreamParser();
  const out: number[][] = [];
  for (const c of chunks) p.push(c, (m) => out.push([...m]));
  return out;
}

test('dataLength', () => {
  assert.equal(dataLength(0x90), 2);
  assert.equal(dataLength(0xc3), 1);
  assert.equal(dataLength(0xd0), 1);
  assert.equal(dataLength(0xe0), 2);
  assert.equal(dataLength(0xf2), 2);
  assert.equal(dataLength(0xf6), 0);
  assert.equal(dataLength(0xf0), -1);
  assert.equal(dataLength(0x40), -1);
});

test('several messages in one packet', () => {
  assert.deepEqual(parse([0x90, 60, 100, 0x80, 60, 0, 0xb0, 64, 127]), [
    [0x90, 60, 100],
    [0x80, 60, 0],
    [0xb0, 64, 127],
  ]);
});

test('running status, within and across packets', () => {
  assert.deepEqual(parse([0x90, 60, 100, 62, 90], [64, 80, 60, 0]), [
    [0x90, 60, 100],
    [0x90, 62, 90],
    [0x90, 64, 80],
    [0x90, 60, 0],
  ]);
});

test('a message split across packets is reassembled', () => {
  assert.deepEqual(parse([0x90], [60], [100]), [[0x90, 60, 100]]);
});

test('two-byte messages (program change, channel pressure) with running status', () => {
  assert.deepEqual(parse([0xc0, 5, 6, 0xd1, 40]), [
    [0xc0, 5],
    [0xc0, 6],
    [0xd1, 40],
  ]);
});

test('real-time bytes are skipped anywhere, even inside a message', () => {
  assert.deepEqual(parse([0xf8, 0x90, 0xfe, 60, 0xf8, 100, 0xfa, 0xff]), [[0x90, 60, 100]]);
  assert.deepEqual(parse([0xf8, 0xf8, 0xfe]), []);
});

test('SysEx is skipped, also when split across packets, and cancels running status', () => {
  assert.deepEqual(parse([0x90, 60, 100, 0xf0, 0x7e, 0x7f], [0x06, 0x01], [0xf7, 61, 100, 0x80, 60, 0]), [
    [0x90, 60, 100],
    [0x80, 60, 0],
  ]);
});

test('an unterminated SysEx ends at the next status byte', () => {
  assert.deepEqual(parse([0xf0, 1, 2, 0x90, 60, 1]), [[0x90, 60, 1]]);
});

test('system common is consumed with its data bytes and cancels running status', () => {
  assert.deepEqual(parse([0x90, 60, 100, 0xf2, 1, 2, 62, 100, 0xf3, 4, 0xf6, 0xb0, 7, 100]), [
    [0x90, 60, 100],
    [0xb0, 7, 100],
  ]);
});

test('orphan data bytes and interrupted messages are dropped', () => {
  assert.deepEqual(parse([60, 100, 0x90, 60, 0x80, 61, 0]), [[0x80, 61, 0]]);
});

test('reset forgets running status and partial messages', () => {
  const p = new MidiStreamParser();
  const out: number[][] = [];
  p.push([0x90, 60, 100, 61], (m) => out.push([...m]));
  p.reset();
  p.push([100, 62, 1], (m) => out.push([...m]));
  assert.deepEqual(out, [[0x90, 60, 100]]);
});

test('normalizeOutgoing expands running status and strips everything but channel voice', () => {
  assert.deepEqual(normalizeOutgoing([0x90, 60, 100, 62, 100, 0xf8]), [0x90, 60, 100, 0x90, 62, 100]);
  assert.deepEqual(normalizeOutgoing(new Uint8Array([0xf0, 1, 0xf7, 0xb0, 123, 0])), [0xb0, 123, 0]);
  assert.deepEqual(normalizeOutgoing([0x90, 60]), []);
});
