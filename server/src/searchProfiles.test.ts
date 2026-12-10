import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyBaseLogger } from 'fastify';
import { PROFILES, profileFor, queryLang, rankBySheetTier } from './searchProfiles.js';
import { buildQuery, type VideoResult } from './youtube.js';
import { queryTerms } from './relevance.js';
import { cacheQuery, SearchCache } from './searchCache.js';
import type { Db } from './db.js';

describe('profileFor', () => {
  test('沒帶、空字串、piano → 鋼琴；guitar / ukulele；其他 → null', () => {
    assert.equal(profileFor(undefined), PROFILES.piano);
    assert.equal(profileFor(''), PROFILES.piano);
    assert.equal(profileFor('piano'), PROFILES.piano);
    assert.equal(profileFor('guitar'), PROFILES.guitar);
    assert.equal(profileFor('ukulele'), PROFILES.ukulele);
    for (const bad of ['Guitar', 'bass', 'toString', '__proto__', ['guitar'], 1]) assert.equal(profileFor(bad), null, String(bad));
  });
});

describe('buildQuery', () => {
  test('鋼琴與以前完全相同', () => {
    for (const q of ['卡農', 'canon midi', 'Synthesia river flows']) assert.equal(PROFILES.piano.buildQuery(q), buildQuery(q));
    assert.equal(PROFILES.piano.terms, queryTerms);
  });

  test('中文輸入用中文範本，其他用英文範本', () => {
    assert.equal(queryLang('晴天'), 'zh');
    assert.equal(queryLang('マリーゴールド'), 'zh');
    assert.equal(queryLang('Wonderwall'), 'en');
    assert.equal(PROFILES.guitar.buildQuery('晴天'), '晴天 吉他 和弦');
    assert.equal(PROFILES.ukulele.buildQuery('晴天 周杰倫'), '晴天 周杰倫 烏克麗麗 和弦');
    assert.equal(PROFILES.guitar.buildQuery('  Wonderwall   Oasis '), 'Wonderwall Oasis guitar chords');
    assert.equal(PROFILES.ukulele.buildQuery('Riptide'), 'Riptide ukulele chords');
  });

  test('已經打了樂器或和弦字就不再補', () => {
    assert.equal(PROFILES.guitar.buildQuery('晴天 吉他'), '晴天 吉他 和弦');
    assert.equal(PROFILES.guitar.buildQuery('晴天吉他和弦'), '晴天吉他和弦');
    assert.equal(PROFILES.guitar.buildQuery('Wonderwall Guitar'), 'Wonderwall Guitar chords');
    assert.equal(PROFILES.guitar.buildQuery('wonderwall chords'), 'wonderwall chords guitar');
    assert.equal(PROFILES.ukulele.buildQuery('riptide uke'), 'riptide uke chords');
    assert.equal(PROFILES.ukulele.buildQuery('晴天 ukulele'), '晴天 ukulele 和弦');
    assert.equal(PROFILES.ukulele.buildQuery('小幸運 乌克丽丽'), '小幸運 乌克丽丽 和弦');
    // 「uke」要整個字，duke 不算
    assert.equal(PROFILES.ukulele.buildQuery('duke'), 'duke ukulele chords');
  });

  test('比對歌名的關鍵詞不含樂器與和弦字', () => {
    assert.deepEqual(PROFILES.guitar.terms('Wonderwall guitar chords'), ['wonderwall']);
    assert.deepEqual(PROFILES.guitar.terms('晴天 吉他 和弦'), ['晴天']);
    assert.deepEqual(PROFILES.ukulele.terms('Riptide uke tabs'), ['riptide']);
  });
});

describe('快取 key', () => {
  const noDb = { enabled: false, read: async () => null, write() {} } as unknown as Db;
  const silent = { info() {}, warn() {}, error() {} } as unknown as FastifyBaseLogger;
  const cache = new SearchCache(noDb, silent, { memoryTtlMinutes: 5, dbTtlMinutes: 60 });

  test('鋼琴的 key 與以前逐字相同', () => {
    assert.equal(cache.key('卡農'), 'v5:卡農 midi|');
    assert.equal(cache.key('卡農', 'P2', PROFILES.piano), 'v5:卡農 midi|P2');
    assert.equal(cacheQuery('Canon', PROFILES.piano), 'canon midi');
  });

  test('吉他、烏克麗麗各有命名空間，彼此與鋼琴都不同', () => {
    assert.equal(cache.key('晴天', undefined, PROFILES.guitar), 'v5:guitar:晴天 吉他 和弦|');
    assert.equal(cache.key('Riptide', 'P2', PROFILES.ukulele), 'v5:ukulele:riptide ukulele chords|P2');
    const keys = new Set(Object.values(PROFILES).map((p) => cache.key('x', undefined, p)));
    assert.equal(keys.size, 3);
    // 「晴天」與「晴天 吉他」送出的查詢相同，共用一筆快取
    assert.equal(cache.key('晴天 吉他', undefined, PROFILES.guitar), cache.key('晴天', undefined, PROFILES.guitar));
  });
});

describe('rankBySheetTier', () => {
  const v = (id: string, sheetTier: VideoResult['sheetTier'], relevant = true) => ({ id, sheetTier, relevant }) as VideoResult;

  test('相關的在前；tier 1、2、3、4、null；同 tier 保持 YouTube 順序', () => {
    const items = [v('n1', null), v('t4', 4), v('t2a', 2), v('irrelevant1', 1, false), v('t1', 1), v('t3', 3), v('t2b', 2), v('n2', null)];
    assert.deepEqual(
      rankBySheetTier(items).map((x) => x.id),
      ['t1', 't2a', 't2b', 't3', 't4', 'n1', 'n2', 'irrelevant1'],
    );
  });
});
