import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadRate, loadTranspose, loadVolume } from './transportPrefs.ts';

test('沒記過速度、音量、移調時用原速、原音量、原調', () => {
  assert.equal(loadRate(), 1);
  assert.equal(loadVolume(), 1);
  assert.equal(loadTranspose(), 0);
});
