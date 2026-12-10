import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { bestTier, classifySheetLink, otherSong, sheetInfo, type SheetLink } from './sheetTiers.js';
import { extractLinks } from './links.js';
import { PROFILES } from './searchProfiles.js';

/** 跟搜尋時一樣：用吉他 profile 從使用者輸入算出歌名關鍵詞 */
const ctx = (q: string) => ({ terms: PROFILES.guitar.terms(q) });
const classify = (q: string, url: string, label: string) => classifySheetLink(ctx(q), url, new URL(url).hostname.replace(/^www\./, ''), label);

/**
 * 研究的人工標記（docs/research/chord-sheet-sources 的 hand-labels-tiers.json，47 個連結）移植成測試資料。
 * 原始資料只有網域、tier 與備註，網址與標籤是依備註重新編的（沒有真的歌詞或說明）。
 * 伺服器的規則：短網址一律 tier null（看不到目的地），所以那幾筆的期望值改成 null，另外標 shortener。
 */
interface Fixture {
  q: string;
  url: string;
  label: string;
  /** 人工判斷的 tier */
  hand: 2 | 3 | 4 | null;
  shortener?: true;
}

const RESEARCH: Fixture[] = [
  { q: "I'm Yours Jason Mraz", url: 'https://guitarlegend.co.uk/members', label: 'Members-only lessons and more', hand: null },
  { q: "I'm Yours", url: 'https://www.mymusic5.com/teacher/123456', label: 'Guitar TAB', hand: 4 },
  { q: '小情歌', url: 'https://guitarhk.com/song/xiao-qing-ge', label: '和弦譜', hand: 2 },
  { q: '再見', url: 'https://redworld0810.pixnet.net/blog/post/123456789', label: '吉他譜 和弦', hand: 2 },
  { q: 'Hallelujah', url: 'https://go.ukulelecheats.com/hallelujah-tutorial', label: 'Learn this tutorial step by step', hand: null },
  { q: 'Hallelujah', url: 'https://pledgemusic.com/projects/someartist', label: 'Support the album', hand: null },
  { q: 'Someone Like You', url: 'https://www.musicnotes.com/sheetmusic/mtd.asp?ppn=MN0012345', label: 'Sheet music', hand: 4 },
  { q: 'Riptide', url: 'https://www.mymusic5.com/teacher/77777', label: 'Tabs', hand: 4 },
  { q: '旅行的意義', url: 'https://reurl.cc/AbCdEf', label: '吉他課程報名', hand: null, shortener: true },
  { q: '魚仔', url: 'https://drive.google.com/file/d/1AbCdEfGh/view', label: '六線譜 TAB PDF', hand: 3 },
  { q: '起風了', url: 'https://www.mymusic5.com/teacher/88888', label: '指彈譜', hand: 4 },
  { q: '晴天', url: 'https://reurl.cc/XyZ123', label: '晴天 完整樂譜', hand: null, shortener: true },
  { q: "I'm Yours", url: 'https://chordhouse.com.mx/im-yours-jason-mraz-ukulele-chords', label: 'Chords', hand: 2 },
  { q: 'Hey There Delilah', url: 'https://smarturl.it/heythere', label: 'Stream the song', hand: null },
  { q: 'Wonderwall', url: 'https://gazzlele.com/club', label: 'Join the club for all my song sheets', hand: 4 },
  { q: 'Let It Be', url: 'https://lele-musicstudio.com/', label: 'My website - songs and chords', hand: null },
  { q: 'Riptide', url: 'https://stream.sydneyoperahouse.com/concert', label: 'Watch the concert', hand: null },
  { q: '小幸運', url: 'https://www.91pu.com.tw/song/2020/12345.html', label: '和弦譜', hand: 2 },
  { q: '小幸運', url: 'https://shushurock.com/xiao-xing-yun-chords', label: '吉他譜', hand: 2 },
  { q: '再見', url: 'https://mymusic.st/teacher/abc', label: '樂譜訂閱', hand: 4 },
  { q: 'Let It Be', url: 'https://store.piascore.com/scores/12345', label: 'Score', hand: 4 },
  { q: 'Someone Like You', url: 'https://tabs.ultimate-guitar.com/tab/adele/someone-like-you-chords-1006751', label: 'Chords', hand: 2 },
  { q: 'Perfect', url: 'https://laurenbateman.com/perfect-chord-chart', label: 'Chord chart', hand: 2 },
  { q: 'Someone Like You', url: 'https://guitarjamz.com/free-chord-book', label: 'Free Chord Book', hand: null },
  { q: "Knockin' on Heaven's Door", url: 'https://www.musicnotes.com/sheetmusic/mtd.asp?ppn=MN0099999', label: 'Official sheet music', hand: 4 },
  { q: 'Hallelujah', url: 'https://thomasfriedt.ch/hallelujah-pdf', label: 'Get the PDF - enter your email', hand: 4 },
  { q: 'Wonderwall', url: 'https://get.guitarzero2hero.com/premium', label: 'Go premium', hand: null },
  { q: 'Someone Like You', url: 'https://guitarintensivechord.blogspot.com/2020/01/someone-like-you-adele.html', label: 'Chords', hand: 2 },
  { q: '旅行的意義', url: 'https://reurl.cc/Lesson2', label: '線上課程', hand: null, shortener: true },
  { q: '旅行的意義', url: 'https://reurl.cc/Buy123', label: '購買譜 TAB', hand: null, shortener: true },
  { q: 'Hallelujah', url: 'https://www.patreon.com/someteacher', label: 'Chord chart on Patreon', hand: 4 },
  { q: 'Let It Be', url: 'https://marinmusic.com/course', label: 'Guitar course', hand: null },
  { q: 'Hallelujah', url: 'https://www.martinguitar.com/guitars/d-28', label: 'My guitar', hand: null },
  { q: 'Someone Like You', url: 'https://www.musicnotes.com/sheetmusic/mtd.asp?ppn=MN0011111', label: 'Sheet', hand: 4 },
  { q: 'Hey There Delilah', url: 'https://distrokid.com/', label: 'Sponsor', hand: null },
  { q: 'Wonderwall', url: 'https://www.patreon.com/tabsguy', label: 'TABS for patrons', hand: 4 },
  { q: 'Let It Be', url: 'https://www.skool.com/guitar-community', label: 'Join the community', hand: null },
  { q: 'Wonderwall', url: 'https://app.box.com/s/abcdef123', label: 'Lyrics and chords', hand: 2 },
  { q: 'Someone Like You', url: 'https://rockclass101.com/someone-like-you-guitar-tab', label: 'Tab', hand: 3 },
  { q: 'Wonderwall', url: 'https://www.mymusic5.com/teacher/55555', label: 'TAB', hand: 4 },
  { q: 'Riptide', url: 'https://bit.ly/riptide-stream', label: 'Listen on Spotify', hand: null, shortener: true },
  { q: 'Riptide', url: 'https://linktr.ee/someuke', label: 'All my links', hand: null, shortener: true },
  { q: "Knockin' on Heaven's Door", url: 'https://ukulelelovers.com/heyjude', label: 'Tab', hand: null },
  { q: 'Let It Be', url: 'https://ukulelecheats.com/let-it-be-chords', label: 'Chords', hand: 2 },
  { q: 'Wonderwall', url: 'https://goodguitarist.com/course', label: 'My course', hand: null },
  { q: 'Hey There Delilah', url: 'https://sixstringfingerpicking.com/hey-there-delilah-tab', label: 'Fingerpicking tab', hand: 3 },
  { q: 'Hallelujah', url: 'https://bernadetteteachesmusic.org/shop/pdf-pack', label: 'PDF shop', hand: 4 },
];

/** 研究列出的漏判與新增規則（日文付費字、日文譜、和弦書、別首歌、導流頁、短網址） */
const IMPROVEMENTS: Fixture[] = [
  { q: 'マリーゴールド', url: 'https://example-music.jp/marigold', label: '会員限定のコード譜はこちら', hand: 4 },
  { q: 'マリーゴールド', url: 'https://example-shop.jp/items/123', label: '楽譜の購入はこちら', hand: 4 },
  { q: 'Lemon', url: 'https://example-guitar.jp/lemon', label: 'TAB譜 ショップ', hand: 4 },
  { q: 'Lemon', url: 'https://booth.pm/ja/items/123456', label: 'コード譜', hand: 4 },
  { q: 'Lemon', url: 'https://ufret.jp/song.php?data=12345', label: 'コード譜', hand: 2 },
  { q: 'Lemon', url: 'https://example-guitar.jp/lemon-tab', label: 'タブ譜', hand: 3 },
  { q: 'Perfect', url: 'https://teacher.example.com/ultimate-chord-book', label: 'Download my chord book', hand: null },
  { q: 'Perfect', url: 'https://teacher.example.com/resources', label: 'Free beginner chord bundle', hand: null },
  { q: 'Perfect', url: 'https://teacher.example.com/hey-jude-chords-and-lyrics', label: 'Chords', hand: null },
  { q: 'Perfect', url: 'https://teacher.example.com/thinkingoutloud', label: 'Tab', hand: null },
  { q: 'Perfect', url: 'https://teacher.example.com/perfectedsheeran', label: 'Chord chart', hand: 2 },
  { q: '小幸運', url: 'https://teacher.example.tw/%E6%99%B4%E5%A4%A9-%E5%90%89%E4%BB%96%E8%AD%9C', label: '吉他譜', hand: null },
  { q: '小幸運', url: 'https://teacher.example.tw/%E5%B0%8F%E5%B9%B8%E9%81%8B-%E5%90%89%E4%BB%96%E8%AD%9C', label: '吉他譜', hand: 2 },
  { q: 'Hallelujah', url: 'https://go.ukulelecheats.com/hallelujah', label: 'Get the cheat sheet for this song', hand: 4 },
  { q: '晴天', url: 'https://bit.ly/abc', label: '晴天 和弦譜', hand: null, shortener: true },
  { q: '晴天', url: 'https://www.instagram.com/teacher', label: 'IG 和弦譜更新', hand: null },
  { q: '晴天', url: 'https://example.tw/qingtian.exe', label: '和弦譜下載', hand: null },
];

function accuracy(fixtures: Fixture[]) {
  const misses: string[] = [];
  for (const f of fixtures) {
    const got = classify(f.q, f.url, f.label)?.tier ?? null;
    if (got !== f.hand) misses.push(`${f.url} [${f.label}] got ${got} want ${f.hand}`);
  }
  return { ok: fixtures.length - misses.length, total: fixtures.length, misses };
}

describe('classifySheetLink：研究的人工標記', () => {
  test('47 個連結與人工判斷一致', () => {
    const r = accuracy(RESEARCH);
    assert.equal(RESEARCH.length, 47);
    assert.deepEqual(r.misses, []);
  });

  test('研究列出的漏判與新規則', () => {
    const r = accuracy(IMPROVEMENTS);
    assert.deepEqual(r.misses, []);
  });
});

describe('classifySheetLink：欄位', () => {
  test('免費和弦網站：tier 2、kind chords、不付費', () => {
    assert.deepEqual(classify('Perfect', 'https://tabs.ultimate-guitar.com/tab/ed-sheeran/perfect-chords-1956589', 'Chords: '), {
      url: 'https://tabs.ultimate-guitar.com/tab/ed-sheeran/perfect-chords-1956589',
      host: 'tabs.ultimate-guitar.com',
      label: 'Chords:',
      kind: 'chords',
      tier: 2,
      paid: false,
    } satisfies SheetLink);
  });

  test('kind：pdf、cloud、tab、site', () => {
    assert.equal(classify('Perfect', 'https://teacher.example.com/files/perfect.pdf', 'Chord PDF')?.kind, 'pdf');
    assert.equal(classify('Perfect', 'https://drive.google.com/file/d/abc/view', 'Chords')?.kind, 'cloud');
    assert.equal(classify('Perfect', 'https://www.songsterr.com/a/wsa/ed-sheeran-perfect-tab-s123', 'Tab')?.kind, 'tab');
    assert.equal(classify('Perfect', 'https://teacher.example.com/perfect-printable', 'Printable sheet')?.kind, 'site');
  });

  test('短網址：tier null、kind unknown；付費字照樣標 paid；沒提到譜就不列', () => {
    const s = classify('晴天', 'https://reurl.cc/abc', '購買 晴天 吉他譜');
    assert.deepEqual([s?.tier, s?.kind, s?.paid], [null, 'unknown', true]);
    assert.equal(classify('晴天', 'https://reurl.cc/abc', '追蹤我的 IG'), null);
  });

  test('標籤最多 60 字、去掉多餘空白', () => {
    const s = classify('Perfect', 'https://teacher.example.com/perfect-chords', `  Chords   ${'x'.repeat(100)}`);
    assert.ok(s && s.label.length <= 60 && s.label.startsWith('Chords x'));
  });
});

describe('otherSong', () => {
  test('三個字以上的英文路徑都不是歌名 → 別首歌；有一個字對上就不是', () => {
    assert.equal(otherSong(ctx('Let It Be'), '/hey-jude-chords-lyrics'), true);
    assert.equal(otherSong(ctx('Let It Be'), '/let-it-be-chords-lyrics'), false);
  });
  test('中文輸入、拉丁路徑：無法判斷，不算別首歌', () => {
    assert.equal(otherSong(ctx('晴天'), '/song/2020/12345.html'), false);
    assert.equal(otherSong(ctx('晴天'), '/qing-tian-chords-guitar'), false);
  });
});

describe('sheetInfo：整部影片', () => {
  const desc = [
    'Thanks for watching!',
    'Chord chart: https://teacher.example.com/perfect-chord-chart',
    'Patreon (all TABS): https://www.patreon.com/teacher',
    'Instagram: https://instagram.com/teacher',
  ].join('\n');

  test('最佳 tier 是最好的連結；sheets 依 tier 排序；社群連結不列', () => {
    const info = sheetInfo(ctx('Perfect'), desc);
    assert.equal(info.sheetTier, 2);
    assert.equal(info.descriptionChords, false);
    assert.deepEqual(
      info.sheets.map((s) => [s.host, s.tier]),
      [
        ['teacher.example.com', 2],
        ['patreon.com', 4],
      ],
    );
  });

  test('說明裡有和弦就是 tier 1', () => {
    const chords = ['[Verse]', 'G      Em', 'la la la la', 'C      D', 'na na na na', 'G      Em', 'oh oh oh oh'].join('\n');
    const info = sheetInfo(ctx('Perfect'), `${chords}\n${desc}`);
    assert.equal(info.sheetTier, 1);
    assert.equal(info.descriptionChords, true);
  });

  test('只有付費 → 4；什麼都沒有 → null', () => {
    assert.equal(sheetInfo(ctx('Perfect'), 'TABS: https://www.patreon.com/x').sheetTier, 4);
    assert.equal(sheetInfo(ctx('Perfect'), 'Follow me https://instagram.com/x').sheetTier, null);
  });

  test('只有短網址 → null，但連結仍列出', () => {
    const info = sheetInfo(ctx('晴天'), '晴天 完整樂譜 https://reurl.cc/abc');
    assert.equal(info.sheetTier, null);
    assert.equal(info.sheets.length, 1);
  });

  test('bestTier', () => {
    assert.equal(bestTier(false, []), null);
    assert.equal(bestTier(true, []), 1);
    const links = extractLinks('Tab https://www.songsterr.com/a/wsa/perfect-tab-s1');
    assert.equal(sheetInfo(ctx('Perfect'), '', links).sheetTier, 3);
  });
});


describe('Blocklist.apply：譜連結', () => {
  test('封鎖的網域從 sheets 拿掉，sheetTier 重新計算；沒有 sheets 的鋼琴結果不受影響', async () => {
    const { Blocklist } = await import('./moderation.js');
    const db = { enabled: true, read: async (f: (p: unknown) => unknown) => f({ query: async () => ({ rows: [{ kind: 'host', value: 'teacher.example.com' }] }) }) };
    const silent = { info() {}, warn() {}, error() {} };
    const bl = new Blocklist(db as never, silent as never);
    assert.equal(await bl.reload(), true);
    const info = sheetInfo(ctx('Perfect'), 'Chords https://teacher.example.com/perfect-chords\nTABS on Patreon https://www.patreon.com/t');
    const video = { id: 'v1', channelId: 'UC1', links: extractLinks('x'), ...info } as never;
    const [out] = bl.apply([video]) as unknown as (typeof info)[];
    assert.deepEqual(out.sheets.map((s) => s.host), ['patreon.com']);
    assert.equal(out.sheetTier, 4);
    const piano = { id: 'v2', channelId: 'UC1', links: [] } as never;
    assert.equal(bl.apply([piano])[0], piano);
  });
});
