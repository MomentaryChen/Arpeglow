import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { normalizeText, queryTerms, scoreRelevance } from './relevance.js';
import { sortRecommended, type VideoResult } from './youtube.js';

describe('queryTerms', () => {
  test('英文以空白分詞，去掉 midi / piano 等通用字與單一字母', () => {
    assert.deepEqual(queryTerms('Bohemian Rhapsody piano MIDI'), ['bohemian', 'rhapsody']);
    assert.deepEqual(queryTerms('I want it that way'), ['want', 'it', 'that', 'way']);
  });
  test('保留數字', () => {
    assert.deepEqual(queryTerms('Taylor Swift 1989'), ['taylor', 'swift', '1989']);
  });
  test('中日韓文字用相鄰兩字', () => {
    assert.deepEqual(queryTerms('夜に駆ける'), ['夜に', 'に駆', '駆け', 'ける']);
    assert.deepEqual(queryTerms('告白氣球'), ['告白', '白氣', '氣球']);
  });
  test('中日韓文字裡的通用字也去掉', () => {
    assert.deepEqual(queryTerms('告白氣球鋼琴'), ['告白', '白氣', '氣球']);
    assert.deepEqual(queryTerms('鋼琴'), []);
  });
  test('中英混寫', () => {
    assert.deepEqual(queryTerms('周杰倫 晴天'), ['周杰', '杰倫', '晴天']);
    assert.deepEqual(queryTerms('YOASOBI夜に駆ける'), ['yoasobi', '夜に', 'に駆', '駆け', 'ける']);
  });
  test('全形字轉半形', () => {
    assert.equal(normalizeText('ＭＩＤＩ　Ｔｅｓｔ！'), 'midi test');
    assert.deepEqual(queryTerms('Ｌｅｍｏｎ'), ['lemon']);
  });
});

describe('scoreRelevance', () => {
  test('標題對上歌名 → 相關', () => {
    const r = scoreRelevance(queryTerms('Bohemian Rhapsody'), 'Queen - Bohemian Rhapsody (Piano Synthesia)', '');
    assert.deepEqual(r, { relevance: 1, relevant: true });
  });
  test('只符合 midi 的別首歌 → 不相關', () => {
    const r = scoreRelevance(queryTerms('Bohemian Rhapsody'), 'Top 10 MIDI songs for beginners', 'Free MIDI download');
    assert.deepEqual(r, { relevance: 0, relevant: false });
  });
  test('說明欄對上也算', () => {
    const r = scoreRelevance(queryTerms('告白氣球'), 'Synthesia 教學 #12', '今天彈的是周杰倫的告白氣球');
    assert.equal(r.relevant, true);
  });
  test('標點或空白切開時仍能對上', () => {
    assert.equal(scoreRelevance(queryTerms('yoasobi'), 'YO-ASOBI cover', '').relevant, true);
  });
  test('對上一半以上才算相關', () => {
    const terms = queryTerms('never gonna give you up'); // never gonna give you up
    assert.equal(scoreRelevance(terms, 'Never gonna stop', '').relevant, false); // 2/5
    assert.equal(scoreRelevance(terms, 'You never gonna give', '').relevant, true); // 4/5
  });
  test('說明裡的套話不會讓英文短字誤判（it ≠ visit、be ≠ subscribe）', () => {
    const terms = queryTerms('Let It Be');
    const boilerplate = 'Be sure to subscribe and check it out! Visit my website for more.';
    assert.equal(scoreRelevance(terms, 'Top 10 MIDI songs for beginners', boilerplate).relevant, false);
    assert.equal(scoreRelevance(terms, 'The Beatles - Let It Be (Piano Synthesia)', boilerplate).relevant, true);
  });
  test('英文字要整個字對上', () => {
    assert.equal(scoreRelevance(queryTerms('all of me'), 'Allegro in C major', 'smell of rain').relevant, false);
    assert.equal(scoreRelevance(queryTerms('all of me'), 'John Legend - All of Me', '').relevant, true);
  });
  test('已知限制：繁體查詢對不上簡體標題', () => {
    assert.equal(scoreRelevance(queryTerms('告白氣球'), '周杰伦 告白气球 钢琴', '').relevant, false);
  });
  test('查詢只有通用字時一律相關', () => {
    assert.deepEqual(scoreRelevance(queryTerms('piano midi'), 'anything', ''), { relevance: 1, relevant: true });
  });
});

describe('sortRecommended', () => {
  const v = (id: string, extra: Partial<VideoResult>): VideoResult => ({
    id, title: id, channelTitle: '', channelId: '', publishedAt: '', thumbnail: '', duration: null,
    viewCount: 0, likeCount: 0, links: [], hasMidiLink: false, hasDownloadLink: false, mentionsMidi: false,
    licenseHint: null, youtubeCreativeCommons: false, trustedSource: false, madeForKids: false, ...extra,
  });
  test('相關的排在前面，即使不相關的有 MIDI 連結', () => {
    const out = sortRecommended([
      v('off-topic', { relevant: false, hasMidiLink: true, likeCount: 999 }),
      v('on-topic', { relevant: true }),
      v('unknown', {}),
    ]);
    assert.deepEqual(out.map((x) => x.id), ['on-topic', 'unknown', 'off-topic']);
  });
});
