import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { HISTORY_MAX, MAX_TITLE, VIDEO_TTL_MS, cleanTitle, isExpired, overCap, planApply, planRecord, sortNewest, toHistoryData, type HistoryEntry } from './history';

const e = (id: string, ref: string, openedAt: number, kind: HistoryEntry['kind'] = 'demo'): HistoryEntry => ({ id, kind, ref, title: ref, openedAt });

describe('history', () => {
  test('新增：同一個 kind + ref 的舊紀錄刪掉，不同 kind 的不算重複', () => {
    const list = [e('a', 'twinkle', 1), e('b', 'twinkle', 2, 'chordSheet'), e('c', 'other', 3)];
    assert.deepEqual(planRecord(list, e('n', 'twinkle', 10)), { remove: ['a'], evict: [] });
  });

  test('新增：超過 500 筆時丟掉最舊的', () => {
    const list = Array.from({ length: HISTORY_MAX }, (_, i) => e(`id${i}`, `r${i}`, 100 + i));
    const plan = planRecord(list, e('n', 'new', 9999));
    assert.deepEqual(plan.remove, []);
    assert.deepEqual(plan.evict, ['id0']);
    // 重開已有的：刪掉舊的那筆，總數不變，不用丟
    assert.deepEqual(planRecord(list, e('n', 'r5', 9999)), { remove: ['id5'], evict: [] });
  });

  test('套用雲端的：本機比較新就不存，並刪掉雲端那筆；本機比較舊就刪本機的', () => {
    const list = [e('local', 'twinkle', 5)];
    assert.deepEqual(planApply(list, e('remote', 'twinkle', 3)), { keep: false, remove: ['remote'], evict: [] });
    assert.deepEqual(planApply(list, e('remote', 'twinkle', 8)), { keep: true, remove: ['local'], evict: [] });
    assert.deepEqual(planApply(list, e('remote', 'other', 1)), { keep: true, remove: [], evict: [] });
  });

  test('openedAt 一樣時用 id 決定，兩台的結論一樣', () => {
    const a = e('aaa', 'x', 5);
    const b = e('bbb', 'x', 5);
    assert.deepEqual(planApply([a], b), { keep: true, remove: ['aaa'], evict: [] });
    assert.deepEqual(planApply([b], a), { keep: false, remove: ['aaa'], evict: [] });
  });

  test('排序、上限、過期', () => {
    assert.deepEqual(sortNewest([e('a', 'a', 1), e('b', 'b', 3), e('c', 'c', 2)]).map((x) => x.id), ['b', 'c', 'a']);
    assert.deepEqual(overCap([e('a', 'a', 1), e('b', 'b', 3), e('c', 'c', 2)], 2), ['a']);
    const now = 10 * VIDEO_TTL_MS;
    assert.equal(isExpired(e('v', 'vid', now - VIDEO_TTL_MS - 1, 'video'), now), true);
    assert.equal(isExpired(e('v', 'vid', now - VIDEO_TTL_MS + 1000, 'video'), now), false);
    assert.equal(isExpired(e('s', 'song', 0, 'song'), now), false);
  });

  test('驗證雲端的資料，標題截短', () => {
    assert.equal(toHistoryData(null), null);
    assert.equal(toHistoryData({ kind: 'audio', ref: 'x', title: 't', openedAt: 1 }), null);
    assert.equal(toHistoryData({ kind: 'video', ref: '', title: 't', openedAt: 1 }), null);
    assert.equal(toHistoryData({ kind: 'video', ref: 'x', title: 't', openedAt: 'now' }), null);
    assert.deepEqual(toHistoryData({ kind: 'song', ref: 'k', title: '  a   b ', openedAt: 1, extra: 1 }), { kind: 'song', ref: 'k', title: 'a b', openedAt: 1 });
    // 依字元截，不切斷 emoji
    const emoji = cleanTitle('🎹'.repeat(300));
    assert.equal(Array.from(emoji).length, MAX_TITLE);
    assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(emoji));
    const long = cleanTitle('字'.repeat(1000));
    assert.equal(long.length, MAX_TITLE);
    assert.ok(new TextEncoder().encode(JSON.stringify({ kind: 'video', ref: 'r'.repeat(200), title: long, openedAt: Date.now() })).length < 2048);
  });
});
