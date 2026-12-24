import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { carryOn, carryQueue, daysAgo, familiarity, groupShelf, splitTitle, titleEm, type PracticeTrace, type ShelfItem } from './songShelf.ts';

const t = (x: Partial<PracticeTrace<string>>): PracticeTrace<string> => ({ way: 'both', at: 1, ...x });
const change = { from: 'Em', to: 'C', index: 3, bad: 4, total: 5 };
const item = (id: string, x: Partial<ShelfItem> = {}): ShelfItem => ({ id, status: 'new', source: 'file', last: null, pinnedAt: null, ...x });
const ids = (list: readonly ShelfItem[]) => list.map((x) => x.id);

describe('熟悉度', () => {
  test('沒有紀錄是還沒練，有紀錄但沒判定是練習中', () => {
    assert.equal(familiarity([]), 'new');
    assert.equal(familiarity([t({})]), 'learning');
    assert.equal(familiarity([t({ full: null })]), 'learning');
  });
  test('整首 85% 以上是熟了，差一點就不是', () => {
    assert.equal(familiarity([t({ full: 0.85 })]), 'known');
    assert.equal(familiarity([t({ full: 0.84 })]), 'learning');
  });
  test('每一段都 85% 以上也算熟；有一段沒練過就還不算', () => {
    assert.equal(familiarity([t({ sections: [0.9, 0.85] })]), 'known');
    assert.equal(familiarity([t({ sections: [0.9, null] })]), 'learning');
    assert.equal(familiarity([t({ sections: [] })]), 'learning');
  });
  test('整首夠好，但有弱的段落或換和弦：還在練', () => {
    assert.equal(familiarity([t({ full: 0.95, sections: [1, 0.6, null] })]), 'learning');
    assert.equal(familiarity([t({ full: 0.95, change })]), 'learning');
    assert.equal(familiarity([t({ full: 0.95, sections: [1, null] })]), 'known');
  });
  test('只練一隻手再好也不算熟；另一種練法熟了就算', () => {
    const right = t({ full: 1, partial: true });
    assert.equal(familiarity([right]), 'learning');
    assert.equal(familiarity([right, t({ full: 0.9 })]), 'known');
  });
});

describe('從哪裡接著練', () => {
  test('最近那種練法的弱點先，再來還沒練到的段落', () => {
    assert.deepEqual(carryOn([t({ way: 'old', at: 1, sections: [0.2] }), t({ way: 'new', at: 2, sections: [0.9, 0.7, 0.5, null] })]), { kind: 'weak', way: 'new', section: 2 });
    assert.deepEqual(carryOn([t({ sections: [0.9, null, null] })]), { kind: 'next', way: 'both', section: 1 });
    assert.deepEqual(carryOn([t({ change })]), { kind: 'change', way: 'both', change });
  });
  test('沒有位置、沒練過、已經熟了：不猜', () => {
    assert.equal(carryOn([]), null);
    assert.equal(carryOn([t({ full: 0.5 })]), null);
    assert.equal(carryOn([t({ sections: [null, null] })]), null);
    assert.equal(carryOn([t({ full: 0.9 }), t({ sections: [0.3] })]), null);
  });
});

describe('分組', () => {
  const list = [
    item('lesson1', { source: 'lesson', kind: 'chords' }),
    item('lesson2', { source: 'lesson', kind: 'tab' }),
    item('old', { status: 'learning', last: 1, kind: 'tab' }),
    item('recent', { status: 'learning', last: 5, kind: 'tab' }),
    item('pin1', { status: 'learning', last: 0, pinnedAt: 1, kind: 'tab' }),
    item('pin2', { status: 'learning', pinnedAt: 2, kind: 'chords' }),
    item('sheet', { status: 'learning', last: 1, kind: 'chords' }),
  ];
  test('一首都不少，空的組不列；釘選、最近、原來的順序', () => {
    const g = groupShelf(list, 'status');
    assert.deepEqual(g.map((x) => x.key), ['new', 'learning']);
    assert.deepEqual(ids(g[0].items), ['lesson1', 'lesson2']);
    assert.deepEqual(ids(g[1].items), ['pin2', 'pin1', 'recent', 'old', 'sheet']);
    assert.deepEqual(groupShelf(list, 'source').map((x) => [x.key, x.items.length]), [['file', 5], ['lesson', 2]]);
    assert.deepEqual(groupShelf(list, 'kind').map((x) => x.key), ['chords', 'tab']);
  });
  test('烏克麗麗：組裡面和弦譜在 TAB 前面，釘選的還是最前', () => {
    assert.deepEqual(ids(groupShelf(list, 'status', true)[1].items), ['pin2', 'pin1', 'sheet', 'recent', 'old']);
  });
});

describe('接著練', () => {
  const a = item('a', { last: 9, kind: 'chords' });
  const b = item('b', { last: 8, kind: 'chords' });
  const c = item('c', { last: 7, kind: 'tab' });
  const d = item('d', { last: 6, kind: 'chords' });
  const e = item('e', { last: 5, kind: 'chords' });
  const next = item('next', { source: 'lesson', kind: 'chords' });
  const rest = item('rest');
  test('最近的在最上面，下一課在第三張，最多五張', () => {
    assert.deepEqual(ids(carryQueue([e, d, c, b, a, next, rest], { next: 'next' })), ['a', 'b', 'next', 'c', 'd']);
    assert.deepEqual(ids(carryQueue([a, next, rest], { next: 'next' })), ['a', 'next']);
  });
  test('下一課自己就在最近練的裡面：不重複', () => {
    const n = { ...next, last: 10 };
    assert.deepEqual(ids(carryQueue([a, n], { next: 'next' })), ['next', 'a']);
    assert.deepEqual(ids(carryQueue([a, b, c, { ...next, last: 1 }], { next: 'next' })), ['a', 'b', 'next', 'c']);
  });
  test('吉他：第二張是另一種；剛開著的一定在最上面', () => {
    assert.deepEqual(ids(carryQueue([a, b, c, d], { alternate: true })), ['a', 'c', 'b', 'd']);
    assert.deepEqual(ids(carryQueue([a, b, rest], { first: 'rest' })), ['rest', 'a', 'b']);
  });
  test('什麼都沒練過', () => {
    assert.deepEqual(ids(carryQueue([rest, next], { next: 'next' })), ['next']);
    assert.deepEqual(ids(carryQueue([rest])), ['rest']);
    assert.deepEqual(carryQueue([]), []);
  });
});

test('日曆天：昨天晚上到今天早上是一天', () => {
  const now = new Date(2026, 11, 24, 8).getTime();
  assert.equal(daysAgo(new Date(2026, 11, 23, 23, 50).getTime(), now), 1);
  assert.equal(daysAgo(new Date(2026, 11, 24, 0, 1).getTime(), now), 0);
  assert.equal(daysAgo(now + 86_400_000 * 2, now), 0);
});

test('曲名拆兩行，字不少', () => {
  assert.deepEqual(splitTitle('小星星 Twinkle Twinkle Little Star'), { main: '小星星', tail: 'Twinkle Twinkle Little Star' });
  assert.deepEqual(splitTitle('歡樂頌 Ode to Joy（示範）'), { main: '歡樂頌', tail: 'Ode to Joy（示範）' });
  assert.deepEqual(splitTitle('晴天（現場版）'), { main: '晴天', tail: '（現場版）' });
  assert.deepEqual(splitTitle('Für Elise'), { main: 'Für Elise', tail: '' });
  assert.deepEqual(splitTitle('（示範）'), { main: '（示範）', tail: '' });
});

test('字寬估計：中文一個字 1em，英文看最長的字', () => {
  assert.deepEqual(titleEm('小星星'), { line: 3, word: 1 });
  const en = titleEm('two hands');
  assert.ok(en.word > 2 && en.word < en.line);
});
