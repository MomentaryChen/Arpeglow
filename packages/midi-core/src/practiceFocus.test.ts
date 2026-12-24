import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  changeSpots,
  MAX_WEAK_SONGS,
  parseWeakSpots,
  pickFocus,
  STALE_MS,
  weakestSection,
  weakestSpot,
  withChordRun,
  withTabRun,
  type FocusCandidate,
  type WeakSpots,
} from './practiceFocus.ts';

const empty: WeakSpots = { chords: {}, tabs: {} };
const CHORDS = ['C', 'G', 'C', 'G', 'Am', 'Am'];
const r = (index: number, verdict: string) => ({ index, verdict });

describe('換和弦', () => {
  test('照前後和弦合計，位置是第一個沒對上的；第一個和弦與相同和弦不算', () => {
    const spots = changeSpots(CHORDS, [r(0, 'late'), r(1, 'onTime'), r(2, 'onTime'), r(3, 'late'), r(4, 'missed'), r(5, 'late'), r(99, 'late')]);
    assert.deepEqual(spots, [
      { from: 'C', to: 'G', index: 3, bad: 1, total: 2 },
      { from: 'G', to: 'C', index: 2, bad: 0, total: 1 },
      { from: 'G', to: 'Am', index: 4, bad: 1, total: 1 },
    ]);
  });
  test('只循環一個轉換：其他弱點留著；譜改了就重來', () => {
    const a = withChordRun(empty, 'k', 's1', [{ from: 'C', to: 'G', index: 1, bad: 3, total: 4 }, { from: 'G', to: 'Am', index: 4, bad: 1, total: 2 }], 1);
    const b = withChordRun(a, 'k', 's1', [{ from: 'C', to: 'G', index: 1, bad: 0, total: 8 }], 2);
    assert.equal(weakestSpot(b.chords.k.changes)?.to, 'Am');
    assert.equal(withChordRun(b, 'k', 's2', [{ from: 'C', to: 'G', index: 1, bad: 0, total: 8 }], 3).chords.k.changes.length, 1);
    assert.equal(withChordRun(b, 'k', 's1', [], 9), b);
  });
  test('十次錯八次排在只判一次就錯的前面；都夠準是 null', () => {
    const many = { from: 'F', to: 'C', index: 7, bad: 8, total: 10 };
    assert.equal(weakestSpot([{ from: 'C', to: 'G', index: 1, bad: 1, total: 1 }, many]), many);
    assert.equal(weakestSpot([{ from: 'C', to: 'G', index: 1, bad: 1, total: 10 }]), null);
  });
});

describe('TAB 段落', () => {
  test('練到的段落換成新的成績，段落變了就重來', () => {
    const a = withTabRun(empty, 'k', 'x', 3, [{ index: 0, score: 0.9 }, { index: 1, score: 0.4 }, { index: 7, score: 0 }], 1);
    assert.deepEqual(a.tabs.k.s, [0.9, 0.4, null]);
    assert.deepEqual(weakestSection(a.tabs.k.s), { index: 1, level: 0.4 });
    const b = withTabRun(a, 'k', 'x', 3, [{ index: 1, score: 1 }], 2);
    assert.equal(weakestSection(b.tabs.k.s), null);
    assert.deepEqual(withTabRun(b, 'k', 'y', 2, [{ index: 1, score: 0.5 }], 3).tabs.k.s, [null, 0.5]);
  });
});

describe('存檔', () => {
  test('讀得回來，壞掉的略過', () => {
    const w = withTabRun(withChordRun(empty, 'c', 's', [{ from: 'C', to: 'G', index: 1, bad: 1, total: 2 }], 1), 't', 'x', 1, [{ index: 0, score: 0.5 }], 1);
    assert.deepEqual(parseWeakSpots(JSON.stringify(w)), w);
    assert.deepEqual(parseWeakSpots('{bad'), empty);
    assert.deepEqual(parseWeakSpots(JSON.stringify({ chords: { c: { sig: 's', at: 1, changes: [{}] } }, tabs: { t: { sig: 'x', at: 1, s: [2] } } })), empty);
  });
  test('超過上限刪最久沒練的', () => {
    let w = empty;
    for (let i = 0; i <= MAX_WEAK_SONGS; i++) w = withTabRun(w, `k${i}`, 'x', 1, [{ index: 0, score: 0.5 }], i);
    assert.equal(Object.keys(w.tabs).length, MAX_WEAK_SONGS);
    assert.equal(w.tabs.k0, undefined);
  });
});

describe('挑今天要練的', () => {
  const now = STALE_MS * 10;
  const c = (song: string, level: number, over: Partial<FocusCandidate> = {}): FocusCandidate => ({ song, level, at: now, kind: 'section', ...over });
  test('成績低的在前，每一首先挑一個，還有空位才挑同一首的第二個', () => {
    const list = [c('a', 0.2), c('a', 0.3), c('b', 0.6), c('ok', 0.9)];
    assert.deepEqual(pickFocus(list, now).map((x) => x.level), [0.2, 0.6, 0.3]);
    assert.deepEqual(pickFocus([...list, c('d', 0.7)], now).map((x) => x.song), ['a', 'b', 'd']);
  });
  test('很久沒練的排後面；prefer 的種類排前面', () => {
    assert.deepEqual(pickFocus([c('old', 0.1, { at: 0 }), c('new', 0.8)], now).map((x) => x.song), ['new', 'old']);
    assert.deepEqual(pickFocus([c('t', 0.1, { kind: 'tab' }), c('c', 0.7, { kind: 'chord' })], now, 'chord').map((x) => x.song), ['c', 't']);
  });
  test('沒有資料是空的', () => assert.deepEqual(pickFocus([], now), []));
});
