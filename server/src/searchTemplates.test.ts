import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { FastifyBaseLogger } from 'fastify';
import {
  activeTemplates,
  applySearchTemplates,
  compileTemplate,
  DEFAULT_SEARCH_TEMPLATES,
  generatedBuilder,
  legacyChordIgnore,
  legacyChordQuery,
  legacyMidiQuery,
  parseSearchTemplates,
  previewSearchTemplate,
  TEMPLATE_INSTRUMENTS,
  TEMPLATE_LIMITS,
  TemplateError,
  termsRegex,
  type SearchTemplates,
  type TemplateInstrument,
} from './searchTemplates.js';
import { PROFILES, profileFor } from './searchProfiles.js';
import { buildQuery } from './youtube.js';
import { queryTerms } from './relevance.js';
import { SearchCache, cacheQuery } from './searchCache.js';
import { Settings, SettingError } from './settings.js';
import type { Db } from './db.js';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const edited = (fn: (t: SearchTemplates) => void): SearchTemplates => {
  const t = clone(DEFAULT_SEARCH_TEMPLATES);
  fn(t);
  return t;
};

/** 改成可設定之前的查詢函式（逐字照抄原本的程式，當作對照組） */
function frozenQuery(id: TemplateInstrument, input: string): string {
  if (id === 'piano') {
    const q = input.trim();
    return /midi|synthesia/i.test(q) ? q : `${q} midi`;
  }
  return legacyChordQuery(id, input);
}

/** 題目給的範例 */
const SAMPLES = ['晴天', '晴天 吉他', 'Yesterday chords', '稻香 midi', '小星星 烏克麗麗', 'uke Riptide'];
/** 邊角輸入：預設範本必須跟以前逐字相同 */
const EDGE = [
  ...SAMPLES,
  'Humidity',
  'Canon  in D',
  '  夜曲  ',
  'ＭＩＤＩ 卡農',
  'Canon MIDI',
  'river flows in you synthesia',
  'wonderwall chord',
  'wonderwall guitars',
  'guitarist',
  'riptide ukes',
  'duke',
  '晴天吉他和弦',
  '晴天 ukulele',
  '小幸運 乌克丽丽',
  'Ｗｏｎｄｅｒｗａｌｌ ＧＵＩＴＡＲ',
  '尤克里里 稻香',
  'C.R.E.A.M.',
  '(intro) [live] a|b',
];

afterEach(() => applySearchTemplates(null));

describe('regex 產生', () => {
  test('特殊字元一律跳脫，只比對字面', () => {
    const re = termsRegex(['a.b', 'c+', '(x)', '[y]', '中|文', 'q?', 'back\\slash', 'x/y', 'a-b', '^$'], 'iu')!;
    for (const s of ['a.b', 'c+', '(x)', '[y]', '中|文', 'q?', 'back\\slash', 'x/y', 'a-b', '^$']) assert.ok(re.test(s), s);
    for (const s of ['aXb', 'cc', 'x', 'y', '中', '文', 'q', 'backslash', 'ab']) assert.ok(!re.test(s), s);
  });

  test('中日韓找子字串；英數字加字界；不分大小寫', () => {
    const re = termsRegex(['吉他', 'uke'], 'iu')!;
    assert.ok(re.test('晴天吉他和弦'));
    assert.ok(re.test('riptide UKE!'));
    assert.ok(re.test('稻香uke'));
    assert.ok(!re.test('duke'));
    assert.ok(!re.test('ukes'));
  });

  test('空清單回 null（不會變成什麼都對上的 regex）', () => {
    assert.equal(termsRegex([], 'giu'), null);
    const piano = generatedBuilder(DEFAULT_SEARCH_TEMPLATES.piano);
    assert.equal(piano.stripIgnored('Canon in D'), 'Canon in D');
  });

  test('長的字排前面：忽略「烏克麗麗」不會只拿掉一半', () => {
    const re = termsRegex(['麗', '烏克麗麗'], 'giu')!;
    assert.equal('晴天烏克麗麗'.replace(re, ' '), '晴天 ');
  });
});

describe('補上的字：已經打了（本字或別名）就跳過', () => {
  const t = edited((x) => {
    x.guitar.append.zh = [
      { word: '吉他譜', aliases: ['吉他', 'guitar', 'tab'] },
      { word: '和弦', aliases: ['chords'] },
    ];
    x.guitar.append.en = [
      { word: 'guitar tab', aliases: ['tabs', '吉他'] },
      { word: 'chords', aliases: ['chord'] },
    ];
  });
  const g = compileTemplate('guitar', t.guitar);

  test('中文', () => {
    assert.equal(g.buildQuery('晴天'), '晴天 吉他譜 和弦');
    assert.equal(g.buildQuery('晴天 吉他'), '晴天 吉他 和弦');
    assert.equal(g.buildQuery('晴天 tab'), '晴天 tab 和弦');
    assert.equal(g.buildQuery('晴天 CHORDS'), '晴天 CHORDS 吉他譜');
    assert.equal(g.buildQuery('晴天吉他和弦'), '晴天吉他和弦');
  });

  test('英文（含 NFKC 全形）', () => {
    assert.equal(g.buildQuery('Wonderwall'), 'Wonderwall guitar tab chords');
    assert.equal(g.buildQuery('wonderwall GUITAR TAB'), 'wonderwall GUITAR TAB chords');
    assert.equal(g.buildQuery('wonderwall tabs'), 'wonderwall tabs chords');
    assert.equal(g.buildQuery('ｗｏｎｄｅｒｗａｌｌ ｃｈｏｒｄ'), 'ｗｏｎｄｅｒｗａｌｌ ｃｈｏｒｄ guitar tab');
    // 「tab」要整個字：table 不算
    assert.equal(g.buildQuery('table chords'), 'table chords guitar tab');
  });

  test('鋼琴改成補 piano midi，別名 synthesia', () => {
    const p = compileTemplate(
      'piano',
      edited((x) => {
        x.piano.append.zh = [{ word: '鋼琴 midi', aliases: ['midi', 'synthesia'] }];
      }).piano,
    );
    assert.equal(p.buildQuery('卡農'), '卡農 鋼琴 midi');
    assert.equal(p.buildQuery('卡農 MIDI'), '卡農 MIDI');
    assert.equal(p.buildQuery('Canon'), 'Canon midi');
  });
});

describe('預設範本與以前逐字相同', () => {
  test('生效的預設範本：所有樂器、邊角輸入都跟以前一樣', () => {
    for (const id of TEMPLATE_INSTRUMENTS) {
      const c = activeTemplates()[id];
      assert.equal(c.tag, null, id);
      for (const q of EDGE) assert.equal(c.buildQuery(q), frozenQuery(id, q), `${id}: ${q}`);
    }
    for (const q of EDGE) assert.equal(buildQuery(q), legacyMidiQuery(q), q);
    // 對照組的吉他 / 烏克麗麗是 legacy 函式本身，所以另外釘住幾個邊角輸入的實際字串
    const literal: Array<[TemplateInstrument, string, string]> = [
      ['piano', 'Humidity', 'Humidity'],
      ['piano', 'Canon  in D', 'Canon  in D midi'],
      ['piano', 'ＭＩＤＩ 卡農', 'ＭＩＤＩ 卡農 midi'],
      ['guitar', 'wonderwall chord', 'wonderwall chord guitar'],
      ['guitar', 'wonderwall guitars', 'wonderwall guitars chords'],
      ['guitar', 'guitarist', 'guitarist chords'],
      ['guitar', 'Ｗｏｎｄｅｒｗａｌｌ ＧＵＩＴＡＲ', 'Ｗｏｎｄｅｒｗａｌｌ ＧＵＩＴＡＲ chords'],
      ['guitar', '晴天吉他和弦', '晴天吉他和弦'],
      ['ukulele', 'riptide ukes', 'riptide ukes ukulele chords'],
      ['ukulele', 'duke', 'duke ukulele chords'],
      ['ukulele', '尤克里里 稻香', '尤克里里 稻香 和弦'],
    ];
    for (const [id, q, want] of literal) assert.equal(profileFor(id)!.buildQuery(q), want, `${id}: ${q}`);
  });

  test('從預設範本產生的 regex：題目範例的查詢與以前相同', () => {
    for (const id of TEMPLATE_INSTRUMENTS) {
      const gen = generatedBuilder(DEFAULT_SEARCH_TEMPLATES[id]);
      for (const q of SAMPLES) assert.equal(gen.buildQuery(q), frozenQuery(id, q), `${id}: ${q}`);
    }
    assert.equal(PROFILES.piano.buildQuery('晴天'), '晴天 midi');
    assert.equal(PROFILES.piano.buildQuery('稻香 midi'), '稻香 midi');
    assert.equal(PROFILES.guitar.buildQuery('晴天'), '晴天 吉他 和弦');
    assert.equal(PROFILES.guitar.buildQuery('Yesterday chords'), 'Yesterday chords guitar');
    assert.equal(PROFILES.ukulele.buildQuery('小星星 烏克麗麗'), '小星星 烏克麗麗 和弦');
    assert.equal(PROFILES.ukulele.buildQuery('uke Riptide'), 'uke Riptide chords');
  });

  test('產生的 regex 跟舊的手寫 regex 不同之處（所以預設範本走原本的函式）', () => {
    const piano = generatedBuilder(DEFAULT_SEARCH_TEMPLATES.piano);
    // 舊：midi 是子字串比對；產生的：整個字
    assert.equal(legacyMidiQuery('Humidity'), 'Humidity');
    assert.equal(piano.buildQuery('Humidity'), 'Humidity midi');
    // 舊：鋼琴不合併中間的空白、不做 NFKC
    assert.equal(legacyMidiQuery('Canon  in D'), 'Canon  in D midi');
    assert.equal(piano.buildQuery('Canon  in D'), 'Canon in D midi');
    assert.equal(legacyMidiQuery('ＭＩＤＩ 卡農'), 'ＭＩＤＩ 卡農 midi');
    assert.equal(piano.buildQuery('ＭＩＤＩ 卡農'), 'ＭＩＤＩ 卡農');
    // 舊：guitar 是子字串比對（guitarist 算已經打了）
    const guitar = generatedBuilder(DEFAULT_SEARCH_TEMPLATES.guitar);
    assert.equal(legacyChordQuery('guitar', 'guitarist'), 'guitarist chords');
    assert.equal(guitar.buildQuery('guitarist'), 'guitarist guitar chords');
    // 舊：ignore 不做 NFKC
    assert.deepEqual(queryTerms(legacyChordIgnore('guitar', 'Ｗｏｎｄｅｒｗａｌｌ ＧＵＩＴＡＲ')), ['wonderwall', 'guitar']);
    assert.deepEqual(queryTerms(guitar.stripIgnored('Ｗｏｎｄｅｒｗａｌｌ ＧＵＩＴＡＲ')), ['wonderwall']);
  });

  test('比對歌名的關鍵詞：預設範本與以前相同，產生的 ignore 也一樣', () => {
    for (const id of ['guitar', 'ukulele'] as const) {
      const gen = generatedBuilder(DEFAULT_SEARCH_TEMPLATES[id]);
      for (const q of [...EDGE, 'Riptide uke tabs', 'Wonderwall guitar chords', '晴天 吉他 和弦 教學', 'easy cover lesson']) {
        const legacy = queryTerms(legacyChordIgnore(id, q));
        assert.deepEqual(PROFILES[id].terms(q), legacy, `${id}: ${q}`);
        // 例外：產生的 ignore 會先做 NFKC，全形的「ＧＵＩＴＡＲ」也會拿掉（舊的不會）
        if (/[Ａ-ｚ]/.test(q)) continue;
        assert.deepEqual(queryTerms(gen.stripIgnored(q)), legacy, `generated ${id}: ${q}`);
      }
    }
    assert.equal(PROFILES.piano.terms, queryTerms);
  });
});

describe('驗證', () => {
  const rejects = (v: unknown, pattern: RegExp) =>
    assert.throws(() => parseSearchTemplates(v), (e: unknown) => e instanceof TemplateError && pattern.test(e.message));

  test('格式錯誤', () => {
    rejects(null, /格式不正確/);
    rejects([], /格式不正確/);
    rejects('x', /格式不正確/);
    rejects({ ...clone(DEFAULT_SEARCH_TEMPLATES), bass: {} }, /不認得的欄位「bass」/);
    rejects(edited((x) => delete (x as Partial<SearchTemplates>).ukulele), /缺少烏克麗麗的範本/);
    rejects(edited((x) => ((x.piano as any).rank = 1)), /不認得的欄位「rank」/);
    rejects(edited((x) => ((x.piano.append as any).ja = [])), /不認得的欄位「ja」/);
    rejects(edited((x) => ((x.guitar.append.zh[0] as any).regex = '.*')), /不認得的欄位「regex」/);
    rejects(edited((x) => ((x.guitar as any).ignore = 'chords')), /必須是清單/);
  });

  test('空白、控制字元、太長、太多', () => {
    rejects(edited((x) => (x.guitar.append.zh[0].word = '  ')), /吉他（中文）第 1 個補上的字的字不能是空白/);
    rejects(edited((x) => (x.guitar.append.en[1].aliases = ['chord', ''])), /第 2 個別名不能是空白/);
    rejects(edited((x) => (x.guitar.ignore = ['a\u0000b'])), /控制字元/);
    rejects(edited((x) => (x.piano.append.en[0].word = 'x'.repeat(TEMPLATE_LIMITS.wordLength + 1))), /最多 30 字/);
    rejects(
      edited((x) => (x.piano.append.en[0].aliases = Array.from({ length: TEMPLATE_LIMITS.aliases + 1 }, (_, i) => `a${i}`))),
      /別名最多/,
    );
    rejects(
      edited((x) => (x.piano.append.en = Array.from({ length: TEMPLATE_LIMITS.appendWords + 1 }, (_, i) => ({ word: `w${i}`, aliases: [] })))),
      /最多補 6 個字/,
    );
    rejects(edited((x) => (x.guitar.ignore = Array.from({ length: TEMPLATE_LIMITS.ignoreWords + 1 }, (_, i) => `i${i}`))), /最多 60 個/);
    rejects(edited((x) => x.guitar.append.en.push({ word: 'GUITAR', aliases: [] })), /重複補上「GUITAR」/);
    rejects(edited((x) => (x.piano.append.en[0].word = 7 as unknown as string)), /必須是文字/);
  });

  test('整份太大', () => {
    const big = edited((x) => {
      for (const id of TEMPLATE_INSTRUMENTS) {
        x[id].ignore = Array.from({ length: TEMPLATE_LIMITS.ignoreWords }, (_, i) => `${'長'.repeat(25)}${i}`);
      }
    });
    rejects(big, /太大/);
  });

  test('正規化：NFKC、空白、重複別名；再驗證一次結果相同', () => {
    const t = parseSearchTemplates(
      edited((x) => {
        x.guitar.append.en[0] = { word: '  ｇｕｉｔａｒ   tab ', aliases: ['Tab', 'tab', 'guitar tab', '吉他'] };
        x.guitar.ignore = ['Chords', 'chords', ' 譜 '];
      }),
    );
    assert.deepEqual(t.guitar.append.en[0], { word: 'guitar tab', aliases: ['Tab', '吉他'] });
    assert.deepEqual(t.guitar.ignore, ['Chords', '譜']);
    assert.deepEqual(parseSearchTemplates(t), t);
    assert.deepEqual(parseSearchTemplates(DEFAULT_SEARCH_TEMPLATES), DEFAULT_SEARCH_TEMPLATES);
  });
});

describe('快取 key', () => {
  const noDb = { enabled: false, read: async () => null, write() {} } as unknown as Db;
  const silent = { info() {}, warn() {}, error() {} } as unknown as FastifyBaseLogger;
  const cache = new SearchCache(noDb, silent, { memoryTtlMinutes: 5, dbTtlMinutes: 60 });
  const DEFAULT_KEYS: Array<[TemplateInstrument, string, string]> = [
    ['piano', '晴天', 'v5:晴天 midi|'],
    ['piano', '稻香 midi', 'v5:稻香 midi|'],
    ['guitar', '晴天', 'v5:guitar:晴天 吉他 和弦|'],
    ['guitar', 'Yesterday chords', 'v5:guitar:yesterday chords guitar|'],
    ['ukulele', '小星星 烏克麗麗', 'v5:ukulele:小星星 烏克麗麗 和弦|'],
    ['ukulele', 'uke Riptide', 'v5:ukulele:uke riptide chords|'],
  ];
  const keyOf = (id: TemplateInstrument, q: string) => cache.key(q, undefined, profileFor(id)!);

  test('預設範本：key 與以前逐字相同（含沒指定樂器的鋼琴）', () => {
    for (const [id, q, key] of DEFAULT_KEYS) assert.equal(keyOf(id, q), key, `${id}: ${q}`);
    assert.equal(cache.key('晴天'), 'v5:晴天 midi|');
    assert.equal(cacheQuery('晴天'), '晴天 midi');
  });

  test('存了跟預設一樣的值（只差空白、重複別名）：key 不變', () => {
    applySearchTemplates(
      edited((x) => {
        x.guitar.append.zh[0].word = ' 吉他 ';
        x.guitar.append.zh[0].aliases.push('GUITAR');
      }),
    );
    for (const [id, q, key] of DEFAULT_KEYS) assert.equal(keyOf(id, q), key, `${id}: ${q}`);
  });

  test('只改比對時忽略的字（查詢不變）：該樂器的 key 也會變，其他樂器不變', () => {
    applySearchTemplates(edited((x) => x.guitar.ignore.push('acoustic')));
    const tag = activeTemplates().guitar.tag!;
    assert.match(tag, /^[0-9a-f]{10}$/);
    assert.equal(PROFILES.guitar.buildQuery('晴天'), '晴天 吉他 和弦');
    assert.equal(keyOf('guitar', '晴天'), `v5:guitar:@${tag}:晴天 吉他 和弦|`);
    assert.equal(keyOf('piano', '晴天'), 'v5:晴天 midi|');
    assert.equal(keyOf('ukulele', 'uke Riptide'), 'v5:ukulele:uke riptide chords|');
    assert.deepEqual(PROFILES.guitar.terms('晴天 acoustic'), ['晴天']);
  });

  test('改鋼琴範本：鋼琴 key 變；還原預設後回到原本的 key', () => {
    applySearchTemplates(edited((x) => (x.piano.append.zh = [{ word: '鋼琴', aliases: ['piano'] }])));
    const tag = activeTemplates().piano.tag!;
    assert.equal(buildQuery('晴天'), '晴天 鋼琴');
    assert.equal(cache.key('晴天'), `v5:@${tag}:晴天 鋼琴|`);
    assert.equal(keyOf('piano', '晴天'), `v5:@${tag}:晴天 鋼琴|`);
    applySearchTemplates(null);
    assert.equal(cache.key('晴天'), 'v5:晴天 midi|');
  });

  test('profile 是不可變的 snapshot：改範本不影響已經拿到的 profile', () => {
    const before = profileFor('guitar')!;
    applySearchTemplates(edited((x) => (x.guitar.append.zh = [{ word: '吉他譜', aliases: [] }])));
    assert.equal(before.buildQuery('晴天'), '晴天 吉他 和弦');
    assert.equal(profileFor('guitar')!.buildQuery('晴天'), '晴天 吉他譜');
    assert.notEqual(cache.key('晴天', undefined, before), cache.key('晴天', undefined, profileFor('guitar')!));
  });

  test('不合法的值不套用，維持原本的範本', () => {
    assert.throws(() => applySearchTemplates({ piano: 1 }), TemplateError);
    assert.equal(activeTemplates().piano.tag, null);
  });
});

describe('試算', () => {
  test('用草稿算查詢，另外給目前生效的查詢；不打 YouTube', () => {
    const draft = edited((x) => (x.ukulele.append.en = [{ word: 'ukulele tab', aliases: ['uke', 'ukulele'] }]));
    const p = previewSearchTemplate(draft, 'ukulele', 'Riptide', queryTerms);
    assert.deepEqual(p, {
      instrument: 'ukulele',
      lang: 'en',
      query: 'Riptide ukulele tab',
      liveQuery: 'Riptide ukulele chords',
      terms: ['riptide'],
      isDefault: false,
    });
    const d = previewSearchTemplate(DEFAULT_SEARCH_TEMPLATES, 'piano', '晴天', queryTerms);
    assert.equal(d.query, '晴天 midi');
    assert.equal(d.liveQuery, '晴天 midi');
    assert.equal(d.isDefault, true);
    assert.equal(d.lang, 'zh');
  });
});

describe('線上設定 searchTemplates', () => {
  function fakeDb() {
    const queries: Array<{ text: string; values: unknown[] }> = [];
    const client = {
      query: async (text: string, values: unknown[]) => {
        queries.push({ text, values });
        return { rows: [{ updated_at: new Date('2026-12-18T00:00:00Z') }], rowCount: 1 };
      },
    };
    const db = { enabled: true, tx: async (fn: (c: typeof client) => unknown) => fn(client) } as unknown as Db;
    return { db, queries };
  }

  test('預設值是程式預設、型別 json、live', () => {
    const s = new Settings(fakeDb().db);
    const item = s.item('searchTemplates');
    assert.equal(item.type, 'json');
    assert.equal(item.live, true);
    assert.equal(item.source, 'default');
    assert.deepEqual(item.value, DEFAULT_SEARCH_TEMPLATES);
  });

  test('不合法：SettingError INVALID_VALUE（中文訊息），不寫資料庫', async () => {
    const { db, queries } = fakeDb();
    const s = new Settings(db);
    await assert.rejects(
      s.set('searchTemplates', { piano: {} }, 'admin', null),
      (e: unknown) => e instanceof SettingError && e.code === 'INVALID_VALUE' && e.message === '鋼琴的「補上的字」格式不正確',
    );
    assert.equal(queries.length, 0);
  });

  test('INVALID_VALUE 帶 detail 與 params（後台翻譯用），範本與一般設定都有', async () => {
    const s = new Settings(fakeDb().db);
    const extraOf = (key: string, value: unknown) => s.set(key, value, 'admin', null).then(() => assert.fail(key), (e: SettingError) => [e.message, e.extra]);
    assert.deepEqual(await extraOf('searchTemplates', edited((x) => (x.guitar.append.zh[1].aliases = ['chord', ' ']))), [
      '吉他（中文）第 2 個補上的字的第 2 個別名不能是空白',
      { detail: 'TEMPLATE_BLANK', params: { part: 'alias', instrument: 'guitar', lang: 'zh', word: 2, alias: 2 } },
    ]);
    assert.deepEqual(await extraOf('takedownResponseDays', 31), ['必須介於 1 到 30', { detail: 'SETTING_OUT_OF_RANGE', params: { min: 1, max: 30 } }]);
    assert.deepEqual(await extraOf('siteName', 'x'.repeat(41)), ['最多 40 字', { detail: 'SETTING_TOO_LONG', params: { max: 40 } }]);
    assert.deepEqual(await extraOf('contactEmail', 'x'), ['Email 格式不正確', { detail: 'SETTING_BAD_EMAIL' }]);
  });

  test('合法：存正規化後的值、寫稽核、通知 onChange', async () => {
    const { db, queries } = fakeDb();
    const s = new Settings(db);
    const seen: unknown[] = [];
    s.onChange((key, value) => key === 'searchTemplates' && seen.push(value));
    const value = edited((x) => (x.guitar.ignore = [' acoustic ', ...x.guitar.ignore]));
    const item = await s.set('searchTemplates', value, 'admin', '127.0.0.1');
    assert.equal(item.source, 'db');
    assert.deepEqual((item.value as SearchTemplates).guitar.ignore[0], 'acoustic');
    assert.equal(seen.length, 1);
    assert.ok(queries.some((q) => q.text.includes('INSERT INTO admin_audit') && q.values[1] === 'setting.update'));
  });
});
