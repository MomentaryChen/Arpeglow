import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { initialSource, remembersSource, stringKindOf, songHref } from './stringTranscribe.ts';

describe('stringKindOf', () => {
  test('吉他、烏克麗麗是弦樂器；鋼琴不是', () => {
    assert.equal(stringKindOf('guitar'), 'guitar');
    assert.equal(stringKindOf('ukulele'), 'ukulele');
    assert.equal(stringKindOf('piano'), null);
  });
});

describe('initialSource', () => {
  test('鋼琴模式照上次的選擇', () => {
    assert.equal(initialSource('piano', () => 'other'), 'other');
    assert.equal(initialSource('piano', () => 'guitar'), 'guitar');
    assert.equal(initialSource('piano', () => 'piano'), 'piano');
  });
  test('吉他、烏克麗麗模式一律從吉他開始，不讀鋼琴模式記住的選擇', () => {
    let reads = 0;
    const stored = () => (reads++, 'piano' as const);
    assert.equal(initialSource('guitar', stored), 'guitar');
    assert.equal(initialSource('ukulele', stored), 'guitar');
    assert.equal(reads, 0);
  });
});

describe('remembersSource', () => {
  test('只有鋼琴模式記住換過的來源樂器', () => {
    assert.equal(remembersSource('piano'), true);
    assert.equal(remembersSource('guitar'), false);
    assert.equal(remembersSource('ukulele'), false);
  });
});

describe('songHref', () => {
  test('鋼琴到練習、弦樂器到 TAB 指彈，key 會編碼', () => {
    assert.equal(songHref(null, 'abc123'), '/midi?song=abc123');
    assert.equal(songHref('guitar', 'abc123'), '/tab?song=abc123');
    assert.equal(songHref('ukulele', 'a b&c'), '/tab?song=a+b%26c');
    assert.equal(new URLSearchParams(songHref('ukulele', 'a b&c').split('?')[1]).get('song'), 'a b&c');
  });
});
