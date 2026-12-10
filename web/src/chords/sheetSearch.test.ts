import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseChordSheet } from '@arpeglow/midi-core/chordSheet';
import type { SheetLink, VideoResult } from '../types';
import {
  buildImportedSheet,
  canImport,
  defaultOnlyFree,
  findUrl,
  formatWait,
  groupBySheet,
  hasFreeSheet,
  needsCaution,
  readFindQuery,
  sheetInstrument,
  sortSheets,
  tierBadge,
  videoTier,
} from './sheetSearch';

const video = (extra: Partial<VideoResult> = {}): VideoResult => ({
  id: 'v',
  title: 't',
  channelTitle: 'c',
  channelId: 'cid',
  publishedAt: '2026-01-01T00:00:00Z',
  thumbnail: '',
  duration: null,
  viewCount: null,
  likeCount: null,
  links: [],
  hasMidiLink: false,
  hasDownloadLink: false,
  mentionsMidi: false,
  ...extra,
});

const link = (extra: Partial<SheetLink> = {}): SheetLink => ({
  url: 'https://example.com/a',
  host: 'example.com',
  label: '',
  kind: 'chords',
  tier: 2,
  paid: false,
  ...extra,
});

test('videoTier：沒有 sheetTier 時看 descriptionChords', () => {
  assert.equal(videoTier(video({ sheetTier: 2 })), 2);
  assert.equal(videoTier(video({ sheetTier: null })), null);
  assert.equal(videoTier(video()), null);
  assert.equal(videoTier(video({ descriptionChords: true })), 1);
});

test('hasFreeSheet：tier 1–3 才算有免費譜', () => {
  assert.equal(hasFreeSheet(video({ sheetTier: 1 })), true);
  assert.equal(hasFreeSheet(video({ sheetTier: 2 })), true);
  assert.equal(hasFreeSheet(video({ sheetTier: 3 })), true);
  assert.equal(hasFreeSheet(video({ sheetTier: 4 })), false);
  assert.equal(hasFreeSheet(video({ sheetTier: null })), false);
  assert.equal(hasFreeSheet(video()), false);
});

test('canImport：說明裡有和弦才能匯入', () => {
  assert.equal(canImport(video({ sheetTier: 1 })), true);
  assert.equal(canImport(video({ sheetTier: 2, descriptionChords: true })), true);
  assert.equal(canImport(video({ sheetTier: 2 })), false);
});

test('tierBadge：每一級的文字', () => {
  assert.deepEqual(tierBadge(1), { label: '說明裡有和弦，可直接匯入', tone: 'import' });
  assert.equal(tierBadge(2).label, '免費和弦譜');
  assert.equal(tierBadge(3).label, '免費 TAB');
  assert.deepEqual(tierBadge(4), { label: '付費', tone: 'paid' });
  assert.deepEqual(tierBadge(null), { label: '沒有附譜', tone: 'none' });
});

test('defaultOnlyFree：有一部免費譜就預設只看免費譜', () => {
  assert.equal(defaultOnlyFree([video({ sheetTier: 4 }), video({ sheetTier: 3 })]), true);
  assert.equal(defaultOnlyFree([video({ sheetTier: 4 }), video()]), false);
  assert.equal(defaultOnlyFree([]), false);
});

test('needsCaution：短網址或看不出是什麼的連結', () => {
  assert.equal(needsCaution({ host: 'bit.ly', kind: 'chords' }), true);
  assert.equal(needsCaution({ host: 'www.reurl.cc', kind: 'site' }), true);
  assert.equal(needsCaution({ host: 'example.com', kind: 'unknown' }), true);
  assert.equal(needsCaution({ host: 'ultimate-guitar.com', kind: 'chords' }), false);
  // 只是結尾相同的網域不算
  assert.equal(needsCaution({ host: 'notbit.ly.example.com', kind: 'site' }), false);
});

test('sortSheets：免費和弦譜 → TAB → 付費 → 看不出來，同一級保留順序', () => {
  const a = link({ url: 'a', tier: null, kind: 'unknown' });
  const b = link({ url: 'b', tier: 4, paid: true });
  const c = link({ url: 'c', tier: 3, kind: 'tab' });
  const d = link({ url: 'd', tier: 2 });
  const e = link({ url: 'e', tier: 2, kind: 'pdf' });
  assert.deepEqual(
    sortSheets([a, b, c, d, e]).map((l) => l.url),
    ['d', 'e', 'c', 'b', 'a'],
  );
});

test('sheetInstrument：烏克麗麗以外都用吉他', () => {
  assert.equal(sheetInstrument('ukulele'), 'ukulele');
  assert.equal(sheetInstrument('guitar'), 'guitar');
  assert.equal(sheetInstrument('piano'), 'guitar');
});

test('readFindQuery / findUrl 來回一致', () => {
  assert.equal(readFindQuery('?q=%E6%99%B4%E5%A4%A9'), '晴天');
  assert.equal(readFindQuery('?q=++a+b++'), 'a b');
  assert.equal(readFindQuery(''), '');
  assert.equal(readFindQuery(findUrl('周杰倫 晴天 & co').split('?')[1]), '周杰倫 晴天 & co');
  assert.equal(findUrl(''), '/chords/find');
});

test('formatWait', () => {
  assert.equal(formatWait(), '');
  assert.equal(formatWait(30), '（約 30 秒後）');
  assert.equal(formatWait(600), '（約 10 分鐘後）');
  assert.equal(formatWait(7200), '（約 2 小時後）');
});

test('buildImportedSheet：和弦在歌詞上一行的會轉換，補上來源、移調夾與調', () => {
  const res = {
    videoId: 'v1',
    title: '晴天 吉他教學',
    channel: '小明{吉他}[教室]',
    text: 'C           G\n晚風吹過　小小的窗\nAm  F\n',
    capo: 2,
    key: 'G',
  };
  const out = buildImportedSheet(res);
  assert.equal(out.converted, true);
  assert.equal(out.title, '晴天 吉他教學');
  const lines = out.text.split('\n');
  assert.equal(lines[0], '{c: 來源：小明 吉他 教室 YouTube}');
  assert.equal(lines[1], '{capo: 2}');
  assert.equal(lines[2], '{key: G}');
  assert.match(out.text, /\[C\]晚風/);
  const sheet = parseChordSheet(out.text);
  assert.equal(sheet.meta.capo, 2);
  assert.equal(sheet.meta.key, 'G');
  assert.equal(sheet.lines.find((l) => l.kind === 'comment')?.kind, 'comment');
});

test('buildImportedSheet：原文已經寫了移調夾與調就不重複', () => {
  const out = buildImportedSheet({
    videoId: 'v',
    title: '',
    channel: '',
    text: 'Capo 3\nKey: A\nC   G\n你好嗎\n',
    capo: 2,
    key: 'G',
  }, '備用標題');
  assert.equal(out.title, '備用標題');
  assert.equal(out.text.split('\n')[0], '{c: 來源：YouTube}');
  assert.doesNotMatch(out.text, /\{capo: 2\}/);
  assert.doesNotMatch(out.text, /\{key: G\}/);
  assert.equal(parseChordSheet(out.text).meta.capo, 3);
});

test('buildImportedSheet：已經是行內和弦的不轉換', () => {
  const out = buildImportedSheet({ videoId: 'v', title: 'x', channel: 'c', text: '[C]你好[G]嗎' });
  assert.equal(out.converted, false);
  assert.match(out.text, /\[C\]你好\[G\]嗎/);
  assert.doesNotMatch(out.text, /capo|key/);
});

test('buildImportedSheet：不用整份轉換的譜，整行的說明與段落標籤照樣轉成指令', () => {
  const out = buildImportedSheet({
    videoId: 'v',
    title: 'x',
    channel: 'c',
    text: 'Time: 6/8\nBPM：72\nCapo 3\n【主歌】\n[C]晚風吹過[G]窗\n| Am | F |',
    capo: 2,
  });
  assert.equal(out.converted, false);
  const sheet = parseChordSheet(out.text);
  assert.deepEqual(sheet.meta.time, { num: 6, den: 8 });
  assert.equal(sheet.meta.tempo, 72);
  // 原文寫了移調夾：不再補伺服器給的
  assert.equal(sheet.meta.capo, 3);
  assert.doesNotMatch(out.text, /\{capo: 2\}/);
  assert.equal(sheet.lines.find((l) => l.kind === 'section')?.kind, 'section');
  assert.match(out.text, /\[C\]晚風吹過\[G\]窗\n\| Am \| F \|/);
  // 只有小節行也一樣
  const bars = buildImportedSheet({ videoId: 'v', title: 'x', channel: 'c', text: '拍號：3/4\n| C | G |' });
  assert.deepEqual(parseChordSheet(bars.text).meta.time, { num: 3, den: 4 });
});

test('buildImportedSheet：沒有方括號的行內和弦、小寫和弦行也轉換', () => {
  const inline = buildImportedSheet({ videoId: 'v', title: 'x', channel: 'c', text: 'C 晚風吹過 G 小小的窗\nAm 燈光亮著 Em 等你回家' });
  assert.equal(inline.converted, true);
  assert.match(inline.text, /\[C\]晚風吹過 \[G\]小小的窗\n\[Am\]燈光亮著 \[Em\]等你回家/);
  const lower = buildImportedSheet({ videoId: 'v', title: 'x', channel: 'c', text: 'am      em\n晚風吹過窗' });
  assert.equal(lower.converted, true);
  assert.match(lower.text, /\[Am\]晚風吹過\[Em\]窗/);
});

test('groupBySheet：免費 → 付費 → 沒有附譜，同組保留原本順序', () => {
  const list = [
    video({ id: 'a', sheetTier: 2 }),
    video({ id: 'b', sheetTier: null }),
    video({ id: 'c', sheetTier: 4 }),
    video({ id: 'd', sheetTier: 1 }),
    video({ id: 'e', sheetTier: 3 }),
    video({ id: 'f' }),
  ];
  assert.deepEqual(groupBySheet(list).map((v) => v.id), ['a', 'd', 'e', 'c', 'b', 'f']);
});
