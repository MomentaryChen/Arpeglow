import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { isLicenseClear, isRelevant, SORT_OPTIONS, sortVideos, type SortKey } from './sort.ts';
import type { VideoResult } from './types.ts';

const video = (id: string, over: Partial<VideoResult> = {}): VideoResult => ({
  id,
  title: id,
  channelTitle: '',
  channelId: '',
  publishedAt: '2026-01-01T00:00:00Z',
  thumbnail: '',
  duration: null,
  viewCount: null,
  likeCount: null,
  links: [],
  hasMidiLink: false,
  hasDownloadLink: false,
  mentionsMidi: false,
  ...over,
});
const ids = (xs: VideoResult[]) => xs.map((v) => v.id);

describe('isLicenseClear', () => {
  test('舊資料缺少授權欄位時視為不明確', () => {
    assert.equal(isLicenseClear(video('a')), false);
  });
  test('任一授權訊號成立即可', () => {
    assert.equal(isLicenseClear(video('a', { licenseHint: 'free-use' })), true);
    assert.equal(isLicenseClear(video('a', { youtubeCreativeCommons: true })), true);
    assert.equal(isLicenseClear(video('a', { trustedSource: true })), true);
    assert.equal(isLicenseClear(video('a', { licenseHint: null, youtubeCreativeCommons: false, trustedSource: false })), false);
  });
});

describe('isRelevant', () => {
  test('沒有相關度資料（舊快取、Dashboard）視為相關', () => {
    assert.equal(isRelevant(video('a')), true);
    assert.equal(isRelevant(video('a', { relevant: true })), true);
    assert.equal(isRelevant(video('a', { relevant: false })), false);
  });
  test('推薦排序：相關的排在前面，即使不相關的授權明確又有 MIDI', () => {
    const out = sortVideos(
      [
        video('off-topic', { relevant: false, youtubeCreativeCommons: true, hasMidiLink: true, likeCount: 999 }),
        video('on-topic', { relevant: true }),
        video('unknown'),
      ],
      'recommended',
    );
    assert.deepEqual(ids(out), ['on-topic', 'unknown', 'off-topic']);
  });
});

describe('sortVideos', () => {
  const items = [
    video('old-popular', { likeCount: 500, viewCount: 90_000, publishedAt: '2020-05-01T00:00:00Z' }),
    video('midi', { hasMidiLink: true, likeCount: 10, viewCount: 100, publishedAt: '2025-01-01T00:00:00Z' }),
    video('cc', { youtubeCreativeCommons: true, likeCount: 1, viewCount: 50, publishedAt: '2023-01-01T00:00:00Z' }),
    video('hidden-likes', { likeCount: null, viewCount: 1_000_000, publishedAt: '2026-03-01T00:00:00Z' }),
    video('same-likes-more-views', { likeCount: 500, viewCount: 100_000, publishedAt: '2021-01-01T00:00:00Z' }),
  ];

  test('recommended：授權明確 → 有 MIDI → 讚數 → 觀看數（與後端 sortRecommended 一致）', () => {
    assert.deepEqual(ids(sortVideos(items, 'recommended')), [
      'cc',
      'midi',
      'same-likes-more-views',
      'old-popular',
      'hidden-likes',
    ]);
  });

  test('likes：讚數多的在前，同讚數比觀看數，隱藏讚數的排最後', () => {
    assert.deepEqual(ids(sortVideos(items, 'likes')), ['same-likes-more-views', 'old-popular', 'midi', 'cc', 'hidden-likes']);
  });

  test('views：觀看數多的在前，未知觀看數排最後', () => {
    const withUnknown = [...items, video('no-views', { viewCount: null })];
    assert.deepEqual(ids(sortVideos(withUnknown, 'views')), [
      'hidden-likes',
      'same-likes-more-views',
      'old-popular',
      'midi',
      'cc',
      'no-views',
    ]);
  });

  test('newest：上傳時間新的在前', () => {
    assert.deepEqual(ids(sortVideos(items, 'newest')), ['hidden-likes', 'midi', 'cc', 'same-likes-more-views', 'old-popular']);
  });

  test('不修改原陣列', () => {
    const before = ids(items);
    for (const [key] of SORT_OPTIONS) sortVideos(items, key);
    assert.deepEqual(ids(items), before);
  });

  test('SORT_OPTIONS 涵蓋所有排序方式', () => {
    const keys: SortKey[] = ['recommended', 'likes', 'views', 'newest'];
    assert.deepEqual(
      SORT_OPTIONS.map(([k]) => k),
      keys,
    );
  });
});
