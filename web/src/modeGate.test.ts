import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { stateFrom } from './instrumentMode.ts';
import { GATE_EXEMPT_PATHS, modeGateFor, pageModeOf } from './modeGate.ts';

// 與 App.tsx 的 NOTES_ONLY_PATHS / CHORDS_ONLY_PATHS 相同
const PATHS = { notes: ['/midi', '/practice'], chords: ['/chords', '/tuner'] };

describe('pageModeOf', () => {
  test('鋼琴、和弦頁面與子頁面', () => {
    assert.equal(pageModeOf('/midi', PATHS), 'notes');
    assert.equal(pageModeOf('/practice', PATHS), 'notes');
    assert.equal(pageModeOf('/chords', PATHS), 'chords');
    assert.equal(pageModeOf('/chords/play', PATHS), 'chords');
    assert.equal(pageModeOf('/chords/find', PATHS), 'chords');
  });
  test('首頁、介紹、條款不屬於任何模式；前綴相同但不是子頁面的也不算', () => {
    for (const p of ['/', '/intro', '/privacy', '/terms', '/about', '/midiX', '/chordsX']) assert.equal(pageModeOf(p, PATHS), null, p);
  });
  test('轉譜頁兩個模式都能用（吉他、烏克麗麗轉完到 TAB 練習），不屬於任何一個模式', () => {
    assert.equal(pageModeOf('/transcribe', PATHS), null);
    assert.equal(modeGateFor('/transcribe', stateFrom('guitar'), PATHS), null);
    assert.equal(modeGateFor('/transcribe', stateFrom('ukulele'), PATHS), null);
    assert.equal(modeGateFor('/transcribe', stateFrom('piano'), PATHS), null);
  });
  test('調音器不提示（任何樂器都能用）', () => {
    assert.deepEqual(GATE_EXEMPT_PATHS, ['/tuner']);
    assert.equal(pageModeOf('/tuner', PATHS), null);
  });
  test('清單新增的頁面自動適用（例如之後的 /tab）', () => {
    assert.equal(pageModeOf('/tab', { ...PATHS, chords: [...PATHS.chords, '/tab'] }), 'chords');
  });
});

describe('modeGateFor', () => {
  test('模式一致：不提示', () => {
    assert.equal(modeGateFor('/midi', stateFrom('piano'), PATHS), null);
    assert.equal(modeGateFor('/midi', stateFrom(null), PATHS), null);
    assert.equal(modeGateFor('/chords/play', stateFrom('guitar'), PATHS), null);
    assert.equal(modeGateFor('/chords/edit', stateFrom('ukulele'), PATHS), null);
  });
  test('不屬於任何模式的頁面、調音器：不提示', () => {
    assert.equal(modeGateFor('/', stateFrom('guitar'), PATHS), null);
    assert.equal(modeGateFor('/intro', stateFrom('piano'), PATHS), null);
    assert.equal(modeGateFor('/tuner', stateFrom('piano'), PATHS), null);
    assert.equal(modeGateFor('/tuner', stateFrom(null), PATHS), null);
  });
  test('吉他模式打開鋼琴頁面：「這是鋼琴模式的功能」、切換到鋼琴、回吉他首頁', () => {
    const g = modeGateFor('/midi', stateFrom('guitar'), PATHS)!;
    assert.equal(g.pageMode, 'notes');
    assert.equal(g.title, '這是鋼琴模式的功能');
    assert.deepEqual(g.targets.map((p) => p.id), ['piano']);
    assert.equal(g.homeLabel, '回吉他首頁');
    assert.match(g.detail, /你現在是吉他模式/);
  });
  test('烏克麗麗模式打開練習紀錄：回烏克麗麗首頁', () => {
    const g = modeGateFor('/practice', stateFrom('ukulele'), PATHS)!;
    assert.equal(g.title, '這是鋼琴模式的功能');
    assert.equal(g.homeLabel, '回烏克麗麗首頁');
  });
  test('鋼琴模式打開和弦頁面：可以切換到吉他或烏克麗麗、回鋼琴首頁', () => {
    const g = modeGateFor('/chords/find', stateFrom('piano'), PATHS)!;
    assert.equal(g.pageMode, 'chords');
    assert.equal(g.title, '這是吉他、烏克麗麗模式的功能');
    assert.deepEqual(g.targets.map((p) => p.id), ['guitar', 'ukulele']);
    assert.equal(g.homeLabel, '回鋼琴首頁');
  });
  test('沒選過樂器（分享連結最常見的情況）：不說「你現在是鋼琴模式」，回首頁', () => {
    const g = modeGateFor('/chords/play', stateFrom(null), PATHS)!;
    assert.equal(g.title, '這是吉他、烏克麗麗模式的功能');
    assert.equal(g.homeLabel, '回首頁');
    assert.doesNotMatch(g.detail, /鋼琴/);
    assert.match(g.detail, /吉他或烏克麗麗/);
  });
});
