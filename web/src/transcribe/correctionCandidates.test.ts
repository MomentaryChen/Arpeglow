import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findCandidates, onsetStrength } from './correctionCandidates';
import { toNotes, type Activations } from './postprocess';
import { DEFAULT_PARAMS } from './sourcePresets';

/** 每個音：起始 frame、音高、起音強度、持續能量，都響 40 frame */
function activations(notes: [number, number, number, number][], nFrames = 400): Activations {
  const a = { frames: new Float32Array(nFrames * 88), onsets: new Float32Array(nFrames * 88), nFrames };
  for (const [t, pitch, onset, energy] of notes) {
    a.onsets[t * 88 + pitch - 21] = onset;
    for (let i = t; i < t + 40; i++) a.frames[i * 88 + pitch - 21] = energy;
  }
  return a;
}
const RAW = activations([[20, 60, 0.9, 0.8], [100, 64, 0.9, 0.8], [180, 67, 0.6, 0.4], [260, 71, 0.4, 0.35]]);

test('候選音：沒過門檻但夠明顯的音，不含已經有的與太弱的', () => {
  const base = toNotes(RAW, DEFAULT_PARAMS);
  assert.deepEqual(base.map((n) => n.pitch), [60, 64]);
  const c = findCandidates(RAW, base, DEFAULT_PARAMS);
  assert.deepEqual(c.map((n) => n.pitch), [67]);
  assert.ok(Math.abs(c[0].onset - 0.6) < 1e-6);
});

test('起音強度從音的起始時間找回來；超出 88 鍵是 0', () => {
  for (const n of toNotes(RAW, DEFAULT_PARAMS)) assert.ok(Math.abs(onsetStrength(RAW, n) - 0.9) < 1e-6);
  assert.equal(onsetStrength(RAW, { pitch: 10, start: 0, duration: 1, velocity: 1 }), 0);
});
