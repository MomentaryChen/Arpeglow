import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  findUrl,
  otherSearchInstruments,
  normalizeQuery,
  oldSearchRedirect,
  pianoSearchUrl,
  practiceTargetFor,
  readSearchQuery,
  readSheetInstrument,
  searchInstrumentOf,
  searchNavLabel,
  searchUrl,
  sheetInstrument,
} from './searchEntry.ts';

test('導覽列：鋼琴「找曲子」，吉他、烏克麗麗「找譜」', () => {
  assert.equal(searchNavLabel('piano'), '找曲子');
  assert.equal(searchNavLabel('guitar'), '找譜');
  assert.equal(searchNavLabel('ukulele'), '找譜');
});

test('網站的樂器 → 搜尋的樂器；找譜頁烏克麗麗以外都用吉他', () => {
  assert.equal(searchInstrumentOf('piano'), 'piano');
  assert.equal(searchInstrumentOf('guitar'), 'guitar');
  assert.equal(searchInstrumentOf('ukulele'), 'ukulele');
  assert.equal(searchInstrumentOf('violin'), 'piano');
  assert.equal(sheetInstrument('piano'), 'guitar');
  assert.equal(sheetInstrument('ukulele'), 'ukulele');
});

test('?q=：去掉前後空白、最多 100 字；沒有就是空字串', () => {
  assert.equal(readSearchQuery('?q=%E6%99%B4%E5%A4%A9'), '晴天');
  assert.equal(readSearchQuery('?q=++Canon+in+D++'), 'Canon in D');
  assert.equal(readSearchQuery('?q=Canon%20in%20D&in=guitar'), 'Canon in D');
  assert.equal(readSearchQuery(''), '');
  assert.equal(readSearchQuery(`?q=${'a'.repeat(150)}`).length, 100);
});

test('&in=：只認吉他、烏克麗麗', () => {
  assert.equal(readSheetInstrument('?q=x&in=ukulele'), 'ukulele');
  assert.equal(readSheetInstrument('?in=guitar'), 'guitar');
  assert.equal(readSheetInstrument('?in=piano'), null);
  assert.equal(readSheetInstrument('?in=UKULELE'), null);
  assert.equal(readSheetInstrument('?q=x'), null);
});

test('網址來回一致（找曲子、找譜頁）', () => {
  const q = '周杰倫 晴天 & co';
  assert.equal(readSearchQuery(pianoSearchUrl(q).split('?')[1]), q);
  assert.equal(pianoSearchUrl(''), '/find');
  assert.equal(findUrl(''), '/chords/find');
  assert.equal(findUrl('', 'ukulele'), '/chords/find?in=ukulele');
  const u = findUrl(q, 'ukulele');
  assert.ok(u.startsWith('/chords/find?'));
  assert.equal(readSearchQuery(u.split('?')[1]), q);
  assert.equal(readSheetInstrument(u.split('?')[1]), 'ukulele');
  // 沒有指定樂器：不帶 &in=，照網站的樂器
  assert.equal(readSheetInstrument(findUrl(q).split('?')[1]), null);
});

test('換樂器再找：同一個歌名，只換那一個樂器的網址', () => {
  assert.deepEqual(otherSearchInstruments('piano'), ['guitar', 'ukulele']);
  assert.deepEqual(otherSearchInstruments('guitar'), ['piano', 'ukulele']);
  assert.deepEqual(otherSearchInstruments('ukulele'), ['piano', 'guitar']);
  assert.equal(searchUrl('piano', '晴天'), '/find?q=%E6%99%B4%E5%A4%A9');
  assert.equal(searchUrl('guitar', '晴天'), '/chords/find?q=%E6%99%B4%E5%A4%A9&in=guitar');
  assert.equal(searchUrl('ukulele', 'Let It Be'), '/chords/find?q=Let+It+Be&in=ukulele');
});

test('外部連結之後回到練習：鋼琴 /midi，TAB /tab，和弦譜 /chords/edit', () => {
  assert.equal(practiceTargetFor('piano', { kind: 'midi' }).href, '/midi');
  assert.equal(practiceTargetFor('piano', { kind: 'download' }).href, '/midi');
  assert.equal(practiceTargetFor('guitar', { kind: 'tab', tier: 3 }).href, '/tab');
  assert.equal(practiceTargetFor('ukulele', { kind: 'tab', tier: null }).href, '/tab');
  // 標成免費 TAB 的 PDF、雲端檔案也到 TAB 指彈
  assert.equal(practiceTargetFor('guitar', { kind: 'pdf', tier: 3 }).href, '/tab');
  assert.equal(practiceTargetFor('guitar', { kind: 'cloud', tier: 3 }).href, '/tab');
  // 和弦譜與其他（看不出是什麼）都貼到我的和弦譜
  assert.equal(practiceTargetFor('guitar', { kind: 'chords', tier: 2 }).href, '/chords/edit');
  assert.equal(practiceTargetFor('guitar', { kind: 'pdf', tier: 2 }).href, '/chords/edit');
  assert.equal(practiceTargetFor('ukulele', { kind: 'site', tier: null }).href, '/chords/edit');
  assert.equal(practiceTargetFor('guitar', { kind: 'unknown', tier: 4 }).href, '/chords/edit');
  // 按鈕與說明的文字用 to 查
  assert.deepEqual(
    [practiceTargetFor('piano', { kind: 'midi' }), practiceTargetFor('guitar', { kind: 'tab' }), practiceTargetFor('guitar', { kind: 'chords' })].map((t) => t.to),
    ['midi', 'tab', 'chordSheet'],
  );
});

test('歌名寫進網址再讀回來一樣（影片標題可能超過 100 字、切斷的地方剛好是空白）', () => {
  assert.equal(normalizeQuery('  Canon in D '), 'Canon in D');
  assert.equal(normalizeQuery('   '), '');
  const long = normalizeQuery(`${'a'.repeat(99)} bcd`);
  assert.equal(long, 'a'.repeat(99));
  assert.equal(readSearchQuery(pianoSearchUrl(long).split('?')[1]), long);
});

test('舊的搜尋連結 /?q= 轉到 /find，其他參數與 # 照原樣；不是搜尋的不轉', () => {
  const at = (pathname: string, search = '', hash = '') => oldSearchRedirect({ pathname, search, hash });
  assert.equal(at('/', '?q=%E6%99%B4%E5%A4%A9'), '/find?q=%E6%99%B4%E5%A4%A9');
  assert.equal(at('/', '?utm_source=line&q=Canon+in+D&x=1', '#top'), '/find?utm_source=line&q=Canon+in+D&x=1#top');
  assert.equal(at('/'), null);
  assert.equal(at('/', '?q='), null);
  assert.equal(at('/', '?q=+++'), null);
  assert.equal(at('/', '?utm_source=line'), null);
  assert.equal(at('/find', '?q=x'), null);
  assert.equal(at('/chords/find', '?q=x'), null);
});
