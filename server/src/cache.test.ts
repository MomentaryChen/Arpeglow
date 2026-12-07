import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';
import { TtlCache } from './cache.js';

describe('TtlCache', () => {
  beforeEach(() => mock.timers.enable({ apis: ['Date'], now: 1_000_000 }));
  afterEach(() => mock.timers.reset());

  test('超過 TTL 後讀不到', () => {
    const c = new TtlCache<string>(1000);
    c.set('a', 'A');
    mock.timers.tick(999);
    assert.equal(c.get('a'), 'A');
    mock.timers.tick(2);
    assert.equal(c.get('a'), undefined);
  });

  test('set 指定的 ttl 只能比預設短', () => {
    const c = new TtlCache<string>(1000);
    c.set('short', 'S', 100);
    c.set('long', 'L', 5000);
    mock.timers.tick(101);
    assert.equal(c.get('short'), undefined);
    assert.equal(c.get('long'), 'L');
    mock.timers.tick(900);
    assert.equal(c.get('long'), undefined);
  });

  test('ttl ≤ 0 不寫入', () => {
    const c = new TtlCache<string>(0);
    c.set('a', 'A');
    assert.equal(c.get('a'), undefined);
  });

  test('LRU：命中的 key 移到最新，淘汰最久沒用的', () => {
    const c = new TtlCache<string>(60_000, 3);
    c.set('a', 'A');
    c.set('b', 'B');
    c.set('c', 'C');
    assert.equal(c.get('a'), 'A'); // a 變成最新
    c.set('d', 'D'); // 應淘汰 b，而不是 a
    assert.equal(c.get('b'), undefined);
    assert.equal(c.get('a'), 'A');
    assert.equal(c.get('c'), 'C');
    assert.equal(c.get('d'), 'D');
  });

  test('重複 set 同一個 key 不會擠掉別人', () => {
    const c = new TtlCache<string>(60_000, 2);
    c.set('a', 'A');
    c.set('b', 'B');
    c.set('b', 'B2');
    assert.equal(c.get('a'), 'A');
    assert.equal(c.get('b'), 'B2');
  });

  test('deleteWhere 回傳刪除數量', () => {
    const c = new TtlCache<string>(60_000);
    c.set('x:1', '1');
    c.set('x:2', '2');
    c.set('y:1', '3');
    assert.equal(c.deleteWhere((k) => k.startsWith('x:')), 2);
    assert.equal(c.get('y:1'), '3');
  });
});
