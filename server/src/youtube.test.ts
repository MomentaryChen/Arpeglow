import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, test } from 'node:test';
import {
  PAGE_SIZE,
  YouTubeError,
  buildQuery,
  fetchVideosByIds,
  isLicenseClear,
  parseVideoId,
  searchMidiVideos,
  sortRecommended,
  type VideoResult,
} from './youtube.js';

const ID = 'dQw4w9WgXcQ';

describe('parseVideoId', () => {
  test('11 碼 ID 直接回傳（前後空白會去掉）', () => {
    assert.equal(parseVideoId(ID), ID);
    assert.equal(parseVideoId(`  ${ID}\n`), ID);
    assert.equal(parseVideoId('a-b_c-d_e-f'), 'a-b_c-d_e-f');
  });

  test('各種 YouTube 網址', () => {
    for (const url of [
      `https://youtu.be/${ID}`,
      `https://youtu.be/${ID}?t=42`,
      `https://www.youtube.com/watch?v=${ID}`,
      `https://youtube.com/watch?v=${ID}&list=PL123&index=2`,
      `https://www.youtube.com/watch?feature=share&v=${ID}`,
      `https://m.youtube.com/watch?v=${ID}`,
      `https://music.youtube.com/watch?v=${ID}`,
      `https://www.youtube.com/shorts/${ID}`,
      `https://www.youtube.com/shorts/${ID}?feature=share`,
      `https://www.youtube.com/embed/${ID}`,
      `https://www.youtube.com/live/${ID}`,
      `https://www.youtube-nocookie.com/embed/${ID}`,
      `http://youtube.com/watch?v=${ID}`,
    ]) {
      assert.equal(parseVideoId(url), ID, url);
    }
  });

  test('無效輸入回傳 null', () => {
    for (const input of [
      '',
      '   ',
      'not a url',
      'dQw4w9WgXc', // 10 碼
      'dQw4w9WgXcQQ', // 12 碼
      'dQw4w9WgX!Q',
      'https://example.com/watch?v=dQw4w9WgXcQ',
      'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/watch?v=short',
      'https://www.youtube.com/watch',
      'https://www.youtube.com/channel/UCabcdefghijk',
      'https://www.youtube.com/shorts/short',
      'https://youtu.be/',
      'https://youtu.be/abc',
      'https://youtu.be/abc$%^&*()x',
    ]) {
      assert.equal(parseVideoId(input), null, input);
    }
  });
});

describe('buildQuery', () => {
  test('沒有 MIDI 字眼時補上 midi', () => {
    assert.equal(buildQuery('Canon in D'), 'Canon in D midi');
    assert.equal(buildQuery('  夜曲  '), '夜曲 midi');
  });
  test('已有 midi / synthesia（不分大小寫）就不補', () => {
    assert.equal(buildQuery('Canon MIDI'), 'Canon MIDI');
    assert.equal(buildQuery('river flows in you synthesia'), 'river flows in you synthesia');
    assert.equal(buildQuery(' Synthesia tutorial '), 'Synthesia tutorial');
  });
});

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
  licenseHint: null,
  youtubeCreativeCommons: false,
  trustedSource: false,
  madeForKids: false,
  ...over,
});

describe('isLicenseClear', () => {
  test('作者聲明 / YouTube CC / 自由授權網站任一成立即可', () => {
    assert.equal(isLicenseClear(video('a')), false);
    assert.equal(isLicenseClear(video('a', { licenseHint: 'public-domain' })), true);
    assert.equal(isLicenseClear(video('a', { youtubeCreativeCommons: true })), true);
    assert.equal(isLicenseClear(video('a', { trustedSource: true })), true);
  });
});

describe('sortRecommended', () => {
  const ids = (xs: VideoResult[]) => xs.map((v) => v.id);

  test('授權明確 → 有 MIDI 連結 → 讚數 → 觀看數', () => {
    const items = [
      video('plain-popular', { likeCount: 9999, viewCount: 1e7 }),
      video('midi', { hasMidiLink: true, likeCount: 1 }),
      video('cc', { youtubeCreativeCommons: true }),
      video('midi-more-likes', { hasMidiLink: true, likeCount: 50 }),
      video('plain-views', { likeCount: 9999, viewCount: 2e7 }),
      video('license-midi', { licenseHint: 'creative-commons', hasMidiLink: true }),
    ];
    assert.deepEqual(ids(sortRecommended(items)), [
      'license-midi',
      'cc',
      'midi-more-likes',
      'midi',
      'plain-views',
      'plain-popular',
    ]);
  });

  test('讚數被隱藏（null）排在讚數為 0 之後', () => {
    const items = [video('hidden', { likeCount: null, viewCount: 1e9 }), video('zero', { likeCount: 0 })];
    assert.deepEqual(ids(sortRecommended(items)), ['zero', 'hidden']);
  });

  test('不修改原陣列', () => {
    const items = [video('b'), video('a', { hasMidiLink: true })];
    const sorted = sortRecommended(items);
    assert.deepEqual(ids(items), ['b', 'a']);
    assert.deepEqual(ids(sorted), ['a', 'b']);
  });
});

// ---------- 用本機假 API 伺服器測 searchMidiVideos / fetchVideosByIds ----------

type Handler = (url: URL) => { status?: number; body: unknown };

describe('YouTube API 呼叫（假伺服器）', () => {
  let server: http.Server;
  let handler: Handler = () => ({ body: {} });
  const requests: URL[] = [];
  const prevBase = process.env.YOUTUBE_API_BASE;

  before(async () => {
    server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      requests.push(url);
      const { status = 200, body } = handler(url);
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address() as AddressInfo;
    process.env.YOUTUBE_API_BASE = `http://127.0.0.1:${port}/youtube/v3`;
  });
  after(async () => {
    if (prevBase === undefined) delete process.env.YOUTUBE_API_BASE;
    else process.env.YOUTUBE_API_BASE = prevBase;
    await new Promise((r) => server.close(r));
  });
  beforeEach(() => {
    requests.length = 0;
  });

  const apiVideo = (id: string, over: Record<string, any> = {}) => ({
    id,
    snippet: {
      title: `Song ${id}`,
      channelTitle: 'Channel',
      channelId: 'UC1',
      publishedAt: '2026-01-02T03:04:05Z',
      description: '',
      thumbnails: { default: { url: 'd.jpg' }, medium: { url: `${id}-m.jpg` } },
      ...over.snippet,
    },
    contentDetails: { duration: 'PT3M25S', ...over.contentDetails },
    statistics: { viewCount: '1234', likeCount: '56', ...over.statistics },
    status: { license: 'youtube', madeForKids: false, ...over.status },
  });

  test('searchMidiVideos：先 search 再 videos，轉換欄位並依推薦排序', async () => {
    handler = (url) => {
      if (url.pathname.endsWith('/search')) {
        return { body: { nextPageToken: 'NEXT', items: [{ id: { videoId: 'aaaaaaaaaaa' } }, { id: { videoId: 'bbbbbbbbbbb' } }, { id: {} }] } };
      }
      return {
        body: {
          items: [
            apiVideo('aaaaaaaaaaa', { contentDetails: { duration: 'PT1H2M3S' }, statistics: { likeCount: undefined } }),
            apiVideo('bbbbbbbbbbb', {
              snippet: { description: 'MIDI: https://bitmidi.com/song-mid\nThis is public domain.' },
              status: { license: 'creativeCommon', madeForKids: true },
            }),
          ],
        },
      };
    };

    const r = await searchMidiVideos('Canon', 'KEY', 'TOKEN1');
    assert.equal(r.query, 'Canon midi');
    assert.equal(r.nextPageToken, 'NEXT');
    assert.deepEqual(
      r.items.map((v) => v.id),
      ['bbbbbbbbbbb', 'aaaaaaaaaaa'],
    );

    const [b, a] = r.items;
    assert.equal(b.hasMidiLink, true);
    assert.equal(b.mentionsMidi, true);
    assert.equal(b.licenseHint, 'public-domain');
    assert.equal(b.youtubeCreativeCommons, true);
    assert.equal(b.madeForKids, true);
    assert.equal(b.duration, '3:25');
    assert.equal(b.viewCount, 1234);
    assert.equal(b.likeCount, 56);
    assert.equal(b.thumbnail, 'bbbbbbbbbbb-m.jpg');
    assert.equal(b.publishedAt, '2026-01-02T03:04:05Z');
    assert.equal(a.duration, '1:02:03');
    assert.equal(a.likeCount, null, '作者隱藏讚數時為 null');
    assert.equal(a.licenseHint, null);

    const [search, videos] = requests;
    assert.equal(search.pathname, '/youtube/v3/search');
    assert.equal(search.searchParams.get('q'), 'Canon midi');
    assert.equal(search.searchParams.get('key'), 'KEY');
    assert.equal(search.searchParams.get('pageToken'), 'TOKEN1');
    assert.equal(search.searchParams.get('type'), 'video');
    assert.equal(search.searchParams.get('videoEmbeddable'), 'true');
    assert.equal(search.searchParams.get('maxResults'), String(PAGE_SIZE));
    assert.equal(videos.pathname, '/youtube/v3/videos');
    assert.equal(videos.searchParams.get('id'), 'aaaaaaaaaaa,bbbbbbbbbbb');
  });

  test('searchMidiVideos：沒有結果時不呼叫 videos', async () => {
    handler = () => ({ body: { items: [] } });
    const r = await searchMidiVideos('nothing midi', 'KEY');
    assert.deepEqual(r, { query: 'nothing midi', items: [], nextPageToken: null });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].searchParams.has('pageToken'), false);
  });

  test('fetchVideosByIds：每 50 個 ID 一批，依輸入順序回傳，略過找不到的', async () => {
    handler = (url) => {
      const ids = (url.searchParams.get('id') ?? '').split(',');
      // 反序回傳並少掉 id-007，確認輸出仍依輸入順序
      return { body: { items: ids.filter((id) => id !== 'id-007').reverse().map((id) => apiVideo(id)) } };
    };
    const ids = Array.from({ length: 120 }, (_, i) => `id-${String(i).padStart(3, '0')}`);
    const out = await fetchVideosByIds(ids, 'KEY');
    assert.equal(requests.length, 3);
    assert.deepEqual(
      requests.map((u) => (u.searchParams.get('id') ?? '').split(',').length),
      [50, 50, 20],
    );
    assert.deepEqual(
      out.map((v) => v.id),
      ids.filter((id) => id !== 'id-007'),
    );
  });

  test('時長格式：只有秒 / 只有分 / 缺少時為 null', async () => {
    handler = () => ({
      body: {
        items: [
          apiVideo('s', { contentDetails: { duration: 'PT45S' } }),
          apiVideo('m', { contentDetails: { duration: 'PT10M' } }),
          apiVideo('h', { contentDetails: { duration: 'PT2H' } }),
          { ...apiVideo('n'), contentDetails: {} },
        ],
      },
    });
    const out = await fetchVideosByIds(['s', 'm', 'h', 'n'], 'KEY');
    assert.deepEqual(
      out.map((v) => v.duration),
      ['0:45', '10:00', '2:00:00', null],
    );
  });

  const ytError = (status: number, reason: string, message = 'error') => () => ({
    status,
    body: { error: { code: status, message, errors: [{ reason }] } },
  });

  const rejectsWith = (status: number, code: string) => (e: unknown) => {
    assert.ok(e instanceof YouTubeError, String(e));
    assert.equal(e.status, status);
    assert.equal(e.code, code);
    return true;
  };

  test('quotaExceeded / dailyLimitExceeded → QUOTA_EXCEEDED 429', async () => {
    handler = ytError(403, 'quotaExceeded');
    await assert.rejects(searchMidiVideos('x', 'KEY'), rejectsWith(429, 'QUOTA_EXCEEDED'));
    handler = ytError(403, 'dailyLimitExceeded');
    await assert.rejects(fetchVideosByIds(['a'], 'KEY'), rejectsWith(429, 'QUOTA_EXCEEDED'));
  });

  test('keyInvalid 或 400 + 「API key」訊息 → API_KEY_INVALID', async () => {
    handler = ytError(400, 'keyInvalid');
    await assert.rejects(searchMidiVideos('x', 'BAD'), rejectsWith(500, 'API_KEY_INVALID'));
    handler = ytError(400, 'badRequest', 'API key not valid. Please pass a valid API key.');
    await assert.rejects(searchMidiVideos('x', 'BAD'), rejectsWith(500, 'API_KEY_INVALID'));
  });

  test('其他錯誤 → YOUTUBE_<REASON> 502，訊息帶上 YouTube 的說明', async () => {
    handler = ytError(403, 'forbidden', 'Access denied');
    await assert.rejects(searchMidiVideos('x', 'KEY'), (e: unknown) => {
      rejectsWith(502, 'YOUTUBE_FORBIDDEN')(e);
      assert.match((e as Error).message, /Access denied/);
      return true;
    });
  });

  test('錯誤回應不是 JSON 時 → YOUTUBE_UNKNOWN 502', async () => {
    handler = () => ({ status: 500, body: undefined });
    await assert.rejects(searchMidiVideos('x', 'KEY'), rejectsWith(502, 'YOUTUBE_UNKNOWN'));
  });

  test('連不到 API → YOUTUBE_UNREACHABLE 502', async () => {
    // 先開再關，取得一個確定沒有人在聽的 port
    const tmp = http.createServer();
    await new Promise<void>((r) => tmp.listen(0, '127.0.0.1', r));
    const { port } = tmp.address() as AddressInfo;
    await new Promise((r) => tmp.close(r));
    const saved = process.env.YOUTUBE_API_BASE;
    process.env.YOUTUBE_API_BASE = `http://127.0.0.1:${port}/youtube/v3`;
    try {
      await assert.rejects(searchMidiVideos('x', 'KEY'), rejectsWith(502, 'YOUTUBE_UNREACHABLE'));
    } finally {
      process.env.YOUTUBE_API_BASE = saved;
    }
  });
});
