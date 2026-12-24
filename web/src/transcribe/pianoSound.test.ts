import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onPianoSound, parsePianoSound, pianoSound, setPianoSound } from './pianoSound.ts';

test('沒記過：觸鍵音色開、殘響關；看不懂的值當沒記過', () => {
  assert.deepEqual(parsePianoSound(null, null), { touch: true, reverb: 'off' });
  assert.deepEqual(parsePianoSound('0', 'large'), { touch: false, reverb: 'large' });
  assert.deepEqual(parsePianoSound('x', 'cathedral'), { touch: true, reverb: 'off' });
});

test('改設定會通知；沒有 localStorage 也能用；退訂後不再通知', () => {
  let n = 0;
  const off = onPianoSound(() => n++);
  setPianoSound({ reverb: 'small' });
  assert.deepEqual(pianoSound(), { touch: true, reverb: 'small' });
  assert.equal(pianoSound(), pianoSound());
  off();
  setPianoSound({ reverb: 'off' });
  assert.equal(n, 1);
});
