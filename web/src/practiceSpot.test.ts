import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeFromSearch, spotFromSearch, spotSearch } from './practiceSpot.ts';

test('段落的網址來回一樣；看不懂的當沒有', () => {
  const s = { section: 2, part: 'right', mode: 'rhythm' } as const;
  assert.equal(spotSearch(s), 'section=3&part=right&mode=rhythm');
  assert.deepEqual(spotFromSearch(`?song=x&${spotSearch(s)}`), s);
  assert.deepEqual(spotFromSearch('?section=1&part=foot&mode=x'), { section: 0 });
  for (const bad of ['', '?section=0', '?section=-1', '?section=a', '?part=right']) assert.equal(spotFromSearch(bad), null);
});

test('換和弦的網址', () => {
  assert.equal(changeFromSearch('?id=a&change=4'), 3);
  assert.equal(changeFromSearch('?id=a&change=x'), null);
  assert.equal(changeFromSearch('?id=a'), null);
});
