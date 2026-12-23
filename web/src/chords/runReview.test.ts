import assert from 'node:assert/strict';
import test from 'node:test';
import { chordTimeline, parseChordSheet } from '@arpeglow/midi-core/chordSheet';
import type { ChangeResult, TimingVerdict } from './listenTiming';
import { verdictByEvent, weakestChange } from './runReview';
import { parseWebSettings } from './stageView';

const events = chordTimeline(parseChordSheet('[C]一[G]二[C]三[G]四[Am]五[Am]六[G]七')).events;
const r = (index: number, verdict: TimingVerdict): ChangeResult => ({ index, verdict, deltaMs: verdict === 'missed' ? null : 0, time: index });

test('最弱的轉換：沒對上最多次的那一組，圈的就是沒對上的那幾個', () => {
  const w = weakestChange(events, [r(0, 'late'), r(1, 'late'), r(2, 'onTime'), r(3, 'missed'), r(4, 'early'), r(5, 'late'), r(6, 'onTime')]);
  assert.deepEqual(w, { from: 'C', to: 'G', events: [1, 3], total: 2, bad: 2, early: 0, late: 1, missed: 1 });
});

test('一樣多時看比例；全部都準、只有第一個和弦沒對上、同一個和弦再刷一次都不圈', () => {
  const w = weakestChange(events, [r(1, 'late'), r(3, 'onTime'), r(4, 'late')]);
  assert.equal(w?.to, 'Am');
  assert.equal(weakestChange(events, [r(1, 'onTime'), r(2, 'onTime')]), null);
  assert.equal(weakestChange(events, [r(0, 'late'), r(5, 'missed')]), null);
  assert.equal(weakestChange(events, []), null);
});

test('同一個和弦彈過好幾次：標最常出現的，一樣多標比較差的', () => {
  const m = verdictByEvent([r(1, 'late'), r(1, 'late'), r(1, 'onTime'), r(2, 'onTime'), r(2, 'early')]);
  assert.equal(m.get(1), 'late');
  assert.equal(m.get(2), 'early');
});

test('大字 / 整頁譜：每把琴各記一個，壞掉的資料用大字，其他設定不受影響', () => {
  assert.deepEqual(parseWebSettings(null).stageView, { guitar: 'big', ukulele: 'big' });
  assert.deepEqual(parseWebSettings('{bad').stageView, { guitar: 'big', ukulele: 'big' });
  const s = parseWebSettings(JSON.stringify({ metronome: false, stageView: { ukulele: 'full', guitar: 3 } }));
  assert.deepEqual(s.stageView, { guitar: 'big', ukulele: 'full' });
  assert.equal(s.metronome, false);
});
