import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { FastifyBaseLogger } from 'fastify';
import type { Db } from './db.js';
import { CATALOG_MIN_MIDI, CATALOG_MORE_TOKEN, Catalog, pickCatalogResults } from './catalog.js';
import { PAGE_SIZE, type VideoResult } from './youtube.js';

const log = { info() {}, warn() {}, error() {} } as unknown as FastifyBaseLogger;

const video = (id: string, title: string, over: Partial<VideoResult> = {}): VideoResult => ({
  id,
  title,
  channelTitle: 'ch',
  channelId: 'UC1',
  publishedAt: '2026-01-01T00:00:00.000Z',
  thumbnail: '',
  duration: '3:00',
  viewCount: 10,
  likeCount: 1,
  links: [],
  hasMidiLink: true,
  hasDownloadLink: false,
  mentionsMidi: true,
  licenseHint: null,
  youtubeCreativeCommons: false,
  trustedSource: false,
  madeForKids: false,
  ...over,
});

const many = (n: number, title: string, over: Partial<VideoResult> = {}) =>
  Array.from({ length: n }, (_, i) => video(`v${title.length}-${i}`, `${title} #${i}`, over));

describe('pickCatalogResults', () => {
  test('相關且附 MIDI 的影片達門檻：回傳結果，nextPageToken 指向 YouTube', () => {
    const r = pickCatalogResults('卡農', many(CATALOG_MIN_MIDI, '卡農 Canon in D 鋼琴'));
    assert.ok(r);
    assert.equal(r.query, '卡農 midi');
    assert.equal(r.items.length, CATALOG_MIN_MIDI);
    assert.equal(r.nextPageToken, CATALOG_MORE_TOKEN);
    assert.ok(r.items.every((v) => v.relevant === true && v.relevance === 1));
  });

  test('附 MIDI 的不夠：null（改問 YouTube）', () => {
    const items = [
      ...many(CATALOG_MIN_MIDI - 1, '卡農'),
      ...many(20, '卡農 piano', { hasMidiLink: false }),
    ];
    assert.equal(pickCatalogResults('卡農', items), null);
  });

  test('只比對標題，且門檻比一般搜尋嚴（3/4 關鍵詞）', () => {
    // 告白氣球 → 告白 / 白氣 / 氣球；只有「告白」對上的影片不算
    const items = [...many(CATALOG_MIN_MIDI, '告白 情歌 合集'), ...many(3, '告白氣球 周杰倫')];
    assert.equal(pickCatalogResults('告白氣球', items), null);
    const enough = pickCatalogResults('告白氣球', many(CATALOG_MIN_MIDI, '周杰倫 告白氣球 鋼琴'));
    assert.ok(enough);
  });

  test('已知限制：單一關鍵詞的查詢，包含它的其他歌名也算相關', () => {
    // 「告白」只有一個 term，「告白氣球」的影片 relevance = 1；刻意保留，讓「卡農」「canon」這類短查詢也能省配額
    const r = pickCatalogResults('告白', many(CATALOG_MIN_MIDI, '告白氣球 周杰倫'));
    assert.ok(r);
  });

  test('門檻在封鎖清單之後才算', () => {
    const items = many(CATALOG_MIN_MIDI, 'canon in d');
    assert.ok(pickCatalogResults('canon in d', items));
    const blockOne = (xs: VideoResult[]) => xs.filter((v) => v.id !== items[0].id);
    assert.equal(pickCatalogResults('canon in d', items, blockOne), null);
  });

  test('查詢沒有可比對的字（例如只有 piano）：不查目錄', () => {
    assert.equal(pickCatalogResults('piano midi', many(30, 'piano midi')), null);
  });

  test('繁體查詢對上簡體標題；無關歌名仍然進不了站內結果', () => {
    const matched = pickCatalogResults('告白氣球', many(CATALOG_MIN_MIDI, '周杰伦 告白气球'));
    assert.ok(matched);
    assert.ok(matched.items.every((v) => v.relevance === 1));
    const reversed = pickCatalogResults('告白气球', many(CATALOG_MIN_MIDI, '周杰倫 告白氣球'));
    assert.ok(reversed);
    assert.equal(pickCatalogResults('告白氣球', many(CATALOG_MIN_MIDI, '夜に駆ける')), null);
  });

  test('繁簡對上之後，封鎖清單仍在門檻之前', () => {
    const items = many(CATALOG_MIN_MIDI, '周杰伦 告白气球');
    assert.ok(pickCatalogResults('告白氣球', items));
    const blockOne = (xs: VideoResult[]) => xs.filter((v) => v.id !== items[0].id);
    assert.equal(pickCatalogResults('告白氣球', items, blockOne), null);
  });

  test('最多回傳一頁，依推薦順序', () => {
    const items = [...many(PAGE_SIZE + 10, 'canon'), video('best', 'Canon', { likeCount: 999, trustedSource: true })];
    const r = pickCatalogResults('canon', items);
    assert.ok(r);
    assert.equal(r.items.length, PAGE_SIZE);
    assert.equal(r.items[0].id, 'best');
  });
});

describe('Catalog.search', () => {
  test('資料庫停用：null，不查詢', async () => {
    const db = { enabled: false, read: async () => assert.fail('不應查詢') } as unknown as Db;
    assert.equal(await new Catalog(db, log).search('卡農'), null);
  });

  test('資料庫不可用（read 回 null）：null', async () => {
    const db = { enabled: true, read: async () => null } as unknown as Db;
    assert.equal(await new Catalog(db, log).search('卡農'), null);
  });

  test('只查 30 天內更新過的影片，關鍵詞轉成 LIKE pattern', async () => {
    let sql: { text: string; values: unknown[] } | undefined;
    const rows = Array.from({ length: CATALOG_MIN_MIDI }, (_, i) => ({
      id: `id${i}`,
      title: `卡農 100% #${i}`,
      has_midi_link: true,
      links: [],
      like_count: '5',
      view_count: null,
      published_at: null,
    }));
    const db = {
      enabled: true,
      read: async (fn: (p: unknown) => Promise<unknown>) =>
        fn({
          query: async (q: { text: string; values: unknown[] }) => {
            sql = q;
            return { rows };
          },
        }),
    } as unknown as Db;
    const r = await new Catalog(db, log).search('卡農 100%');
    assert.ok(sql);
    assert.match(sql.text, /v\.updated_at >= now\(\) - make_interval\(days => 30\)/);
    assert.match(sql.text, /LIMIT \$2/);
    // 農／农 都要進預篩，簡體標題才不會在算相關度之前被丟掉
    assert.deepEqual(sql.values[0], ['%卡農%', '%卡农%', '%100%']);
    assert.ok(r);
    assert.equal(r.items.length, CATALOG_MIN_MIDI);
    assert.equal(r.items[0].likeCount, 5);
  });

  test('繁體關鍵詞同時預篩簡體標題，30 天與筆數上限仍在', async () => {
    let sql: { text: string; values: unknown[] } | undefined;
    const rows = Array.from({ length: CATALOG_MIN_MIDI }, (_, i) => ({
      id: `id${i}`,
      title: `周杰伦 告白气球 #${i}`,
      has_midi_link: true,
      links: [],
      like_count: '5',
      view_count: null,
      published_at: null,
    }));
    const db = {
      enabled: true,
      read: async (fn: (p: unknown) => Promise<unknown>) =>
        fn({
          query: async (q: { text: string; values: unknown[] }) => {
            sql = q;
            return { rows };
          },
        }),
    } as unknown as Db;
    const r = await new Catalog(db, log).search('告白氣球');
    assert.ok(sql);
    assert.match(sql.text, /v\.updated_at >= now\(\) - make_interval\(days => 30\)/);
    assert.match(sql.text, /lower\(v\.title\) LIKE ANY\(\$1::text\[\]\)/);
    assert.match(sql.text, /LIMIT \$2/);
    const patterns = sql.values[0] as string[];
    assert.ok(patterns.includes('%氣球%'));
    assert.ok(patterns.includes('%气球%'));
    assert.ok(patterns.includes('%白氣%'));
    assert.ok(patterns.includes('%白气%'));
    assert.ok(r);
    assert.equal(r.items.length, CATALOG_MIN_MIDI);
    const blocked = await new Catalog(db, log).search('告白氣球', (xs) => xs.filter((v) => v.id !== 'id0'));
    assert.equal(blocked, null);
  });
});
