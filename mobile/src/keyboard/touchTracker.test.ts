import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TouchTracker } from './touchTracker';

function setup() {
  const log: string[] = [];
  const t = new TouchTracker({ press: (p) => log.push(`+${p}`), release: (p) => log.push(`-${p}`) });
  return { t, log };
}

test('each finger presses and releases its own key (chords)', () => {
  const { t, log } = setup();
  t.down(1, 60);
  t.down(2, 64);
  t.down(3, 67);
  assert.deepEqual(t.held(), [60, 64, 67]);
  t.up(2);
  t.up(1);
  t.up(3);
  assert.deepEqual(log, ['+60', '+64', '+67', '-64', '-60', '-67']);
  assert.deepEqual(t.held(), []);
});

test('sliding a finger releases the old key and presses the new one; same key is a no-op', () => {
  const { t, log } = setup();
  t.down('a', 60);
  t.move('a', 60);
  t.move('a', 62);
  t.move('a', null); // slid off the keyboard
  t.move('a', 64);
  t.up('a');
  assert.deepEqual(log, ['+60', '-60', '+62', '-62', '+64', '-64']);
});

test('two fingers on one key: one note on, note off when the last lifts', () => {
  const { t, log } = setup();
  t.down(1, 60);
  t.down(2, 60);
  t.up(1);
  assert.deepEqual(log, ['+60']);
  t.up(2);
  assert.deepEqual(log, ['+60', '-60']);
});

test('up of an unknown touch is ignored; releaseAll and sync lift stuck fingers', () => {
  const { t, log } = setup();
  t.up(9);
  t.down(1, 60);
  t.down(2, 62);
  t.down(3, 64);
  t.sync([2]);
  assert.deepEqual(t.held(), [62]);
  t.releaseAll();
  assert.deepEqual(t.held(), []);
  assert.deepEqual(log.sort(), ['+60', '+62', '+64', '-60', '-62', '-64'].sort());
});
