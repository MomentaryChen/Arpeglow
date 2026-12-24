import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkTune, testTarget } from '../prepare/prepareState.ts';
import { pitchHz, probeFromMicPitch } from './pitchProbe.ts';

const base = { status: 'off', error: null, errorKind: null, pitch: null, cents: 0, rms: 0, onsets: 0 } as const;

test('pitchHz：半音 + 音分換回頻率', () => {
  assert.equal(pitchHz(null, 0), null);
  assert.ok(Math.abs((pitchHz(69, 0) ?? 0) - 440) < 1e-9);
  // 高 1200 音分 = 高八度
  assert.ok(Math.abs((pitchHz(69, 1200) ?? 0) - 880) < 1e-9);
  // E2（40）低 20 音分
  const hz = pitchHz(40, -20) ?? 0;
  assert.ok(hz < 82.41 && hz > 81.4);
});

test('probeFromMicPitch：狀態對照（requesting → starting，denied / unsupported → off）', () => {
  assert.equal(probeFromMicPitch({ ...base, status: 'on' }).status, 'on');
  assert.equal(probeFromMicPitch({ ...base, status: 'requesting' }).status, 'starting');
  assert.equal(probeFromMicPitch({ ...base, status: 'off' }).status, 'off');
  assert.equal(probeFromMicPitch({ ...base, status: 'denied', error: 'x', errorKind: 'denied' }).status, 'off');
  assert.equal(probeFromMicPitch({ ...base, status: 'unsupported', error: 'x', errorKind: 'unsupported' }).status, 'off');
});

test('probeFromMicPitch：錯誤與原因照 micPitch；沒給原因時算 other；開著時不帶錯誤', () => {
  const denied = probeFromMicPitch({ ...base, status: 'denied', error: 'x', errorKind: 'denied' });
  assert.equal(denied.error, '沒有麥克風權限。請在瀏覽器的網站設定允許麥克風，再按一次。');
  assert.equal(denied.errorKind, 'denied');
  assert.equal(probeFromMicPitch({ ...base, status: 'denied', error: 'https', errorKind: 'insecure' }).errorKind, 'insecure');
  assert.equal(probeFromMicPitch({ ...base, status: 'off', error: '找不到', errorKind: 'notFound' }).errorKind, 'notFound');
  assert.equal(probeFromMicPitch({ ...base, status: 'off', error: '無法', errorKind: null }).errorKind, 'other');
  const ok = probeFromMicPitch({ ...base, status: 'off' });
  assert.equal(ok.error, null);
  assert.equal(ok.errorKind, null);
  const on = probeFromMicPitch({ ...base, status: 'on', error: 'stale', errorKind: 'other' });
  assert.equal(on.error, null);
  assert.equal(on.errorKind, null);
});

test('probeFromMicPitch：heard 是 note on 的次數、level 是 rms、hz 只在開著時給', () => {
  const on = probeFromMicPitch({ ...base, status: 'on', pitch: 40, cents: 0, rms: 0.08, onsets: 3 });
  assert.equal(on.heard, 3);
  assert.equal(on.level, 0.08);
  assert.ok(Math.abs((on.hz ?? 0) - 82.4069) < 1e-3);
  const quiet = probeFromMicPitch({ ...base, status: 'on', pitch: null, rms: 0.001, onsets: 3 });
  assert.equal(quiet.hz, null);
  const off = probeFromMicPitch({ ...base, status: 'off', pitch: 40, rms: 0.2, onsets: 3 });
  assert.equal(off.hz, null);
  assert.equal(off.level, 0);
});

test('接到準備卡的音準檢查：吉他 6 弦 E2 準、偏低；烏克麗麗 1 弦 A4', () => {
  const guitar = testTarget('guitar');
  const inTune = probeFromMicPitch({ ...base, status: 'on', pitch: 40, cents: 4, rms: 0.1, onsets: 1 });
  assert.equal(checkTune(inTune.hz ?? 0, guitar.midi).verdict, 'in');
  const flat = probeFromMicPitch({ ...base, status: 'on', pitch: 40, cents: -40, rms: 0.1, onsets: 1 });
  assert.equal(checkTune(flat.hz ?? 0, guitar.midi).verdict, 'low');
  const uke = testTarget('ukulele');
  const a4 = probeFromMicPitch({ ...base, status: 'on', pitch: 69, cents: 0, rms: 0.1, onsets: 1 });
  assert.equal(checkTune(a4.hz ?? 0, uke.midi).verdict, 'in');
});
