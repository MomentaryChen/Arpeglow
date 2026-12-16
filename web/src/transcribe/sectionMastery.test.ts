import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addMastery,
  loadMastery,
  MASTERY_RECENT,
  masteryColor,
  masteryKey,
  masteryLevel,
  MAX_MASTERY_SONGS,
  saveMastery,
  SECTION_MASTERY_KEY,
} from './sectionMastery.ts';

function mem() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

test('每一段留最近 3 次，存起來讀得回來；不同手、不同模式分開', () => {
  const s = mem();
  const key = masteryKey('song', 'right', 'wait');
  let list = loadMastery(key, 'sig', 3, s);
  assert.deepEqual(list, [null, null, null]);
  for (const x of [0.5, 0.6, 0.7, 0.8]) list = addMastery(list, [{ index: 1, score: x, steps: 4 }]);
  assert.deepEqual(list[1], [0.6, 0.7, 0.8]);
  assert.equal(list[1]!.length, MASTERY_RECENT);
  saveMastery(key, 'sig', list, s);
  assert.deepEqual(loadMastery(key, 'sig', 3, s), [null, [0.6, 0.7, 0.8], null]);
  assert.deepEqual(loadMastery(masteryKey('song', 'left', 'wait'), 'sig', 3, s), [null, null, null]);
  assert.deepEqual(loadMastery(masteryKey('song', 'right', 'rhythm'), 'sig', 3, s), [null, null, null]);
});

test('段落變了（簽名或段數對不上）就當沒練過', () => {
  const s = mem();
  saveMastery('k', 'a', [[1], null], s);
  assert.deepEqual(loadMastery('k', 'b', 2, s), [null, null]);
  assert.deepEqual(loadMastery('k', 'a', 3, s), [null, null, null]);
});

test('成績四捨五入到兩位、限制在 0–1；超出段數的不管', () => {
  const list = addMastery([null, null], [
    { index: 0, score: 0.8333, steps: 3 },
    { index: 1, score: 1.4, steps: 1 },
    { index: 5, score: 1, steps: 1 },
  ]);
  assert.deepEqual(list, [[0.83], [1]]);
});

test('壞掉的資料當沒有；最多記 60 首，最久沒練的先刪', () => {
  const s = mem();
  s.setItem(SECTION_MASTERY_KEY, '{"x":{"sig":1}}');
  assert.deepEqual(loadMastery('x', '1', 1, s), [null]);
  s.setItem(SECTION_MASTERY_KEY, 'not json');
  assert.deepEqual(loadMastery('x', '1', 1, s), [null]);
  for (let i = 0; i < MAX_MASTERY_SONGS + 5; i++) saveMastery(`k${i}`, 'sig', [[0.5]], s, 1000 + i);
  const stored = JSON.parse(s.getItem(SECTION_MASTERY_KEY)!);
  assert.equal(Object.keys(stored).length, MAX_MASTERY_SONGS);
  assert.equal(stored.k0, undefined);
  assert.ok(stored[`k${MAX_MASTERY_SONGS + 4}`]);
});

test('熟練度是最近幾次的平均；顏色紅到綠', () => {
  assert.equal(masteryLevel(null), null);
  assert.equal(masteryLevel([0.5, 1]), 0.75);
  assert.equal(masteryColor(0), 'hsl(0 70% 45%)');
  assert.equal(masteryColor(1), 'hsl(120 70% 45%)');
});
