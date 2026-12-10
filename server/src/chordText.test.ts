import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeChords, chordName, classifyLine, detectCapo, detectKey, extractChordText, hasDescriptionChords } from './chordText.js';

// 測試用的說明都是編的，「歌詞」是無意義的音節，不是真的歌詞

describe('chordName', () => {
  test('就是 midi-core 的 parseChord', () => {
    assert.equal(chordName('C'), 'C');
    assert.equal(chordName('CM7'), 'Cmaj7');
    assert.equal(chordName('Am7'), 'Am7');
    assert.equal(chordName('F#m'), 'F#m');
    assert.equal(chordName('B♭'), 'Bb');
    assert.equal(chordName('Dsus'), 'Dsus4');
    assert.equal(chordName('G/B'), 'G/B');
    // 跟 midi-core parseChord 一樣：低音就是根音的寫法當成沒有斜線
    assert.equal(chordName('C/C'), 'C');
    assert.equal(chordName('Hello'), null);
    assert.equal(chordName('Am7b9x'), null);
  });
});

describe('classifyLine', () => {
  test('和弦行、段落標籤、反覆記號、全形字', () => {
    assert.equal(classifyLine('G  D  Em  C').kind, 'chords');
    assert.equal(classifyLine('Intro: Em7 G Dsus4 A7sus4 (x2)').kind, 'chords');
    assert.equal(classifyLine('Intro: Em7 G Dsus4 A7sus4 (x2)').label, 'Intro');
    assert.equal(classifyLine('||: D - F#m - D - F#m :||').kind, 'chords');
    assert.equal(classifyLine('Ｃ　　Ｇ　　Ａｍ　　Ｆ').kind, 'chords');
    assert.equal(classifyLine('[C]la la [G]la la').kind, 'inline');
  });
  test('調音、英文句子、網址都不是和弦行', () => {
    assert.equal(classifyLine('E A D G B E').kind, 'text');
    assert.equal(classifyLine('Tuning: G C E A').kind, 'text');
    assert.equal(classifyLine('A great song for a beginner').kind, 'text');
    assert.equal(classifyLine('C G Am F https://example.com').kind, 'text');
  });
});

const ABOVE_LYRICS = [
  'Capo 2',
  '',
  '[Verse 1]',
  'G            Em',
  'la la la la la la',
  'C            D',
  'na na na na na na',
  '',
  '[Chorus]',
  'Em     C     G     D',
  'oh oh oh oh oh oh oh',
  '',
  'Patreon: https://www.patreon.com/teacher',
].join('\n');

describe('analyzeChords', () => {
  test('和弦在上、歌詞在下 → sheet_lyrics', () => {
    assert.equal(analyzeChords(ABOVE_LYRICS).cls, 'sheet_lyrics');
    assert.equal(hasDescriptionChords(ABOVE_LYRICS), true);
  });
  test('每段一行的和弦進行 → progression', () => {
    const t = ['Intro: G D Em C', 'Verse: G D Em C x4', 'Chorus: C G D Em', 'Bridge: Am C G D'].join('\n');
    assert.equal(analyzeChords(t).cls, 'progression');
  });
  test('小節線一行就算 progression', () => {
    assert.equal(analyzeChords('| C | G | Am | F |').cls, 'progression');
  });
  test('「用到的和弦」清單 → list，不算可匯入', () => {
    const t = 'Chords used: G C D Em\nThanks for watching!';
    assert.equal(analyzeChords(t).cls, 'list');
    assert.equal(hasDescriptionChords(t), false);
  });
  test('沒有和弦 → none', () => {
    assert.equal(analyzeChords('Subscribe for more lessons!\nTuning: E A D G B E').cls, 'none');
  });
});

describe('extractChordText', () => {
  test('從段落標籤取到最後一行歌詞，網址行不帶；帶出 capo', () => {
    const r = extractChordText(ABOVE_LYRICS);
    assert.ok(r);
    assert.equal(r.capo, 2);
    assert.equal(r.key, undefined);
    assert.equal(r.text.split('\n')[0], '[Verse 1]');
    assert.ok(r.text.endsWith('oh oh oh oh oh oh oh'));
    assert.ok(!r.text.includes('patreon'));
    // 原本的空白對齊不動
    assert.ok(r.text.includes('G            Em'));
  });
  test('沒有可匯入的和弦回傳 null', () => {
    assert.equal(extractChordText('Chords: G C D'), null);
    assert.equal(extractChordText(''), null);
  });
  test('中文說明：移調夾、原調、全形空白', () => {
    const t = ['原調：G　移調夾：3格', '主歌', 'C　　　G　　　Am', '啦啦啦啦啦啦', 'F　　　C　　　G', '嗯嗯嗯嗯嗯嗯', 'Am　　F　　　C', '喔喔喔喔喔喔'].join('\n');
    const r = extractChordText(t);
    assert.ok(r);
    assert.equal(r.capo, 3);
    assert.equal(r.key, 'G');
    assert.equal(r.text.split('\n')[0], '主歌');
  });
});

describe('detectCapo / detectKey', () => {
  test('capo 各種寫法', () => {
    assert.equal(detectCapo('Capo on 1st fret'), 1);
    assert.equal(detectCapo('capo: 4'), 4);
    assert.equal(detectCapo('夾2'), 2);
    assert.equal(detectCapo('第 5 格移調夾'), 5);
    assert.equal(detectCapo('No capo'), undefined);
    assert.equal(detectCapo('Capo 2 is not needed, no capo'), undefined);
    assert.equal(detectCapo('Nothing here'), undefined);
  });
  test('key 各種寫法', () => {
    assert.equal(detectKey('Key: Bb'), 'Bb');
    assert.equal(detectKey('in the key of g'), 'G');
    assert.equal(detectKey('原調 E'), 'E');
    assert.equal(detectKey('F#m調'), 'F#m');
    assert.equal(detectKey('Keyboard cover'), undefined);
  });
});
