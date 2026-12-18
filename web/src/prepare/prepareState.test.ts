import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  checkTune,
  GUITAR_KIND_KEY,
  initiallyExpanded,
  loadGuitarKind,
  loadPrepare,
  needsTuneReminder,
  parsePrepare,
  PREPARE_KEY,
  prepareView,
  saveGuitarKind,
  savePrepare,
  statusText,
  testTarget,
} from './prepareState.ts';

function memory(): Pick<Storage, 'getItem' | 'setItem'> & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

const hzOf = (midi: number, cents = 0) => 440 * Math.pow(2, (midi - 69 + cents / 100) / 12);

test('test target: guitar string 6 E2, ukulele string 1 A4', () => {
  assert.deepEqual(
    { string: testTarget('guitar').string, midi: testTarget('guitar').midi, note: testTarget('guitar').note },
    { string: 6, midi: 40, note: 'E' },
  );
  assert.deepEqual(
    { string: testTarget('ukulele').string, midi: testTarget('ukulele').midi, note: testTarget('ukulele').note },
    { string: 1, midi: 69, note: 'A' },
  );
});

test('checkTune: in tune, low, high, other string, octave errors folded', () => {
  assert.equal(checkTune(hzOf(40), 40).verdict, 'in');
  assert.equal(checkTune(hzOf(40, 10), 40).verdict, 'in');
  assert.equal(checkTune(hzOf(40, -40), 40).verdict, 'low');
  assert.equal(checkTune(hzOf(40, 30), 40).verdict, 'high');
  // 半音低：還是同一根弦，只是不準
  const semitone = checkTune(hzOf(39), 40);
  assert.equal(semitone.verdict, 'low');
  assert.equal(semitone.cents, -100);
  // 撥了 5 弦 A2：不是這根弦
  assert.equal(checkTune(hzOf(45), 40).verdict, 'other');
  // 八度誤判（E3）算準
  assert.equal(checkTune(hzOf(52), 40).verdict, 'in');
  assert.equal(checkTune(hzOf(64, -30), 40).verdict, 'low');
  assert.equal(checkTune(hzOf(69), 69).verdict, 'in');
});

test('prepare records: parse, save per instrument, ignore junk', () => {
  assert.deepEqual(parsePrepare(null), {});
  assert.deepEqual(parsePrepare('not json'), {});
  assert.deepEqual(parsePrepare('{"guitar":{"passedAt":"x"}}'), {});
  assert.deepEqual(parsePrepare('{"ukulele":{"passedAt":5,"tune":"weird"}}'), { ukulele: { passedAt: 5, tune: 'unknown' } });

  const s = memory();
  assert.equal(loadPrepare('guitar', s), null);
  savePrepare('guitar', { passedAt: 1, tune: 'out' }, s);
  savePrepare('ukulele', { passedAt: 2, tune: 'in' }, s);
  assert.deepEqual(loadPrepare('guitar', s), { passedAt: 1, tune: 'out' });
  assert.deepEqual(loadPrepare('ukulele', s), { passedAt: 2, tune: 'in' });
  assert.deepEqual(JSON.parse(s.data.get(PREPARE_KEY)!), { guitar: { passedAt: 1, tune: 'out' }, ukulele: { passedAt: 2, tune: 'in' } });
});

test('guitar kind is remembered', () => {
  const s = memory();
  assert.equal(loadGuitarKind(s), null);
  saveGuitarKind('electric', s);
  assert.equal(s.data.get(GUITAR_KIND_KEY), 'electric');
  assert.equal(loadGuitarKind(s), 'electric');
  s.setItem(GUITAR_KIND_KEY, 'bass');
  assert.equal(loadGuitarKind(s), null);
});

test('full card the first time, one line after passing; always one line while playing', () => {
  assert.equal(initiallyExpanded(null), true);
  assert.equal(initiallyExpanded({ passedAt: 1, tune: 'in' }), false);
  assert.equal(prepareView({ playing: false, expanded: true }), 'full');
  assert.equal(prepareView({ playing: false, expanded: false }), 'compact');
  assert.equal(prepareView({ playing: true, expanded: true }), 'compact');
});

test('tune reminder: ukulele every visit until in tune; guitar only when heard out of tune', () => {
  const inTune = { passedAt: 1, tune: 'in' as const };
  const outTune = { passedAt: 1, tune: 'out' as const };
  assert.equal(needsTuneReminder('ukulele', inTune, 'unchecked'), true);
  assert.equal(needsTuneReminder('ukulele', inTune, 'unknown'), true);
  assert.equal(needsTuneReminder('ukulele', inTune, 'out'), true);
  assert.equal(needsTuneReminder('ukulele', inTune, 'in'), false);

  assert.equal(needsTuneReminder('guitar', null, 'unchecked'), false);
  assert.equal(needsTuneReminder('guitar', inTune, 'unchecked'), false);
  assert.equal(needsTuneReminder('guitar', outTune, 'unchecked'), true);
  assert.equal(needsTuneReminder('guitar', outTune, 'in'), false);
  assert.equal(needsTuneReminder('guitar', inTune, 'out'), true);
  assert.equal(needsTuneReminder('guitar', inTune, 'unknown'), false);
});

test('status line text', () => {
  assert.equal(statusText('on', 'in', true), '🎤 聽得到 · 已調音');
  assert.equal(statusText('on', 'out', true), '🎤 聽得到 · 音不準');
  assert.equal(statusText('on', 'unchecked', false), '🎤 在聽');
  assert.equal(statusText('off', 'unchecked', false), '🎤 麥克風關著');
  assert.equal(statusText('watchOnly', 'unchecked', false), '只看不判定');
  assert.match(statusText('error', 'unchecked', false), /只看不判定/);
});
