import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { COLLECTION_RULES, COLLECTIONS, emptyState, isAddedCollection, isCollection, isValidItemId } from './types';
import { MAX_SONGS } from '../songLibrary';

describe('sync collections', () => {
  test('封閉清單：只有 §7.1 的八個；第一版的五個凍結', () => {
    assert.deepEqual([...COLLECTIONS], ['chordSheet', 'chordPractice', 'song', 'tabFile', 'history', 'rhythmScore', 'waitScore', 'sectionMastery']);
    assert.deepEqual(COLLECTIONS.filter((c) => !isAddedCollection(c)), ['chordSheet', 'chordPractice', 'song', 'tabFile', 'history']);
    assert.equal(isCollection('song'), true);
    for (const v of ['songs', 'Song', '', undefined, 1, 'toString', '__proto__']) assert.equal(isCollection(v), false, String(v));
  });
  test('規則與設計文件一致', () => {
    assert.equal(COLLECTION_RULES.song.maxItems, MAX_SONGS);
    assert.equal(COLLECTION_RULES.song.maxBlobBytes, 2 * 1024 * 1024);
    assert.equal(COLLECTION_RULES.tabFile.maxBlobBytes, 10 * 1024 * 1024);
    assert.equal(COLLECTION_RULES.chordSheet.maxDataBytes, 128 * 1024);
    assert.equal(COLLECTION_RULES.history.maxItems, 500);
    assert.equal(COLLECTION_RULES.chordPractice.maxItems, 5000);
    for (const c of COLLECTIONS) {
      const r = COLLECTION_RULES[c];
      assert.equal(r.hasBlob, r.maxBlobBytes > 0, c);
      assert.equal(r.overflow === 'pruneOldest', r.mutability === 'createDelete' || r.mutability === 'merge', c);
    }
  });
  test('item id：網址安全、長度上限', () => {
    assert.equal(isValidItemId('chordSheet', 's-abc123'), true);
    assert.equal(isValidItemId('song', 'a'.repeat(32)), true);
    assert.equal(isValidItemId('history', '123e4567-e89b-12d3-a456-426614174000'), true);
    for (const bad of ['', '.', '..', 'a/b', 'a b', '..\\x', 'a?b', 'a#b', '%2F', 'x'.repeat(65), 5, null]) {
      assert.equal(isValidItemId('chordSheet', bad), false, String(bad));
    }
  });
  test('emptyState', () => {
    assert.deepEqual(emptyState('acc'), { accountId: 'acc', cursor: 0, adopted: false, known: {}, pending: [] });
  });
});
