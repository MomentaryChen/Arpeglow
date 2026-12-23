import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseMidiMonitor } from './midiMonitor.ts';

test('電腦發聲：沒設定過是開著，只有存成 0 才關', () => {
  assert.equal(parseMidiMonitor(null), true);
  assert.equal(parseMidiMonitor(undefined), true);
  assert.equal(parseMidiMonitor('1'), true);
  assert.equal(parseMidiMonitor('0'), false);
});
