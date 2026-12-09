import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clampStageZoom, loadRate, loadStageZoom, loadTranspose, loadVolume } from './transportPrefs.ts';

test('沒記過速度、音量、移調時用原速、原音量、原調', () => {
  assert.equal(loadRate(), 1);
  assert.equal(loadVolume(), 1);
  assert.equal(loadTranspose(), 0);
  assert.equal(loadStageZoom(), 1);
});

test('縮放只落在 1、1.25、1.5、2', () => {
  assert.equal(clampStageZoom(1.3), 1.25);
  assert.equal(clampStageZoom(9), 2);
  assert.equal(clampStageZoom(Number.NaN), 1);
});
