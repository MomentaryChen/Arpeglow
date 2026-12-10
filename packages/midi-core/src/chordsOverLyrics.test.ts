import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convertChordsOverLyrics, displayWidth, looksLikeChordsOverLyrics } from './chordsOverLyrics';
import { parseChordSheet, sheetChords } from './chordSheet';

// 範例都是自己編的歌詞，不是真的歌

const MANDARIN = [
  '晚風小站',
  'Capo 2',
  '',
  '主歌:',
  'C           G',
  '晚風吹過　小小的窗',
  'Am          Em',
  '燈光亮著　等你回家',
  '',
  '前奏: C G Am F',
].join('\n');

const ENGLISH = [
  'Key: G',
  '',
  'G         D          Em     C',
  'Walking down the river road tonight',
  '|  G  |  D  |',
  'Am I dreaming of the morning light',
].join('\n');

test('displayWidth：全形字與全形空白算 2 欄', () => {
  assert.equal(displayWidth('abc'), 3);
  assert.equal(displayWidth('晚風'), 4);
  assert.equal(displayWidth('　'), 2);
  assert.equal(displayWidth('a，b'), 4);
});

test('中文譜：全形空白對齊的和弦落在正確的字上', () => {
  const out = convertChordsOverLyrics(MANDARIN).split('\n');
  assert.equal(out[0], '晚風小站');
  assert.equal(out[1], '{capo: 2}');
  assert.equal(out[3], '主歌:');
  // C 在第 0 欄 → 晚；G 在第 12 欄 → 「晚風吹過　」佔 10 欄，小(10-11)，小(12-13)
  assert.equal(out[4], '[C]晚風吹過　小[G]小的窗');
  assert.equal(out[5], '[Am]燈光亮著　等[Em]你回家');
  assert.equal(out[7], '前奏:');
  assert.equal(out[8], '| C | G | Am | F |');
  const sheet = parseChordSheet(out.join('\n'));
  assert.equal(sheet.meta.capo, 2);
  assert.deepEqual(sheetChords(sheet), ['C', 'G', 'Am', 'Em', 'C', 'G', 'Am', 'F']);
});

test('和弦落在全形字中間：放在那個字前面', () => {
  // G 在第 3 欄，「一二」= 一(0-1) 二(2-3) → 二 的中間
  assert.equal(convertChordsOverLyrics('C  G\n一二三'), '[C]一[G]二三');
});

test('和弦超過歌詞結尾：接在最後', () => {
  assert.equal(convertChordsOverLyrics('C        G\nhi there'), '[C]hi there[G]');
});

test('英文譜：Key、和弦行、小節行；Am I dreaming 是歌詞不是和弦行', () => {
  const out = convertChordsOverLyrics(ENGLISH).split('\n');
  assert.equal(out[0], '{key: G}');
  assert.equal(out[2], '[G]Walking do[D]wn the rive[Em]r road [C]tonight');
  assert.equal(out[3], '|  G  |  D  |');
  assert.equal(out[4], 'Am I dreaming of the morning light');
  const sheet = parseChordSheet(out.join('\n'));
  assert.equal(sheet.meta.key, 'G');
  assert.deepEqual(sheetChords(sheet), ['G', 'D', 'Em', 'C', 'G', 'D']);
});

test('轉換保留所有和弦、順序不變', () => {
  const src = 'C   Am\n天空很藍\nF  G7  x2\n\nDm7    G/B\n風一直吹';
  const out = convertChordsOverLyrics(src);
  assert.deepEqual(sheetChords(parseChordSheet(out)), ['C', 'Am', 'F', 'G7', 'Dm7', 'G/B']);
  assert.match(out, /\{comment: x2\}/);
});

test('小節行：原本有 | 照原本分小節，黏在一起的 |C|G| 也看得懂', () => {
  assert.equal(convertChordsOverLyrics('Intro: |C G|Am|'), 'Intro:\n| C G | Am |');
  assert.equal(convertChordsOverLyrics('C G Am F'), '| C | G | Am | F |');
});

test('移調夾與調的各種寫法', () => {
  assert.equal(convertChordsOverLyrics('移調夾 3'), '{capo: 3}');
  assert.equal(convertChordsOverLyrics('Capo: 1'), '{capo: 1}');
  assert.equal(convertChordsOverLyrics('capo on 1st'), '{capo: 1}');
  assert.equal(convertChordsOverLyrics('Capo 3rd fret'), '{capo: 3}');
  assert.equal(convertChordsOverLyrics('移调夹 2'), '{capo: 2}');
  assert.equal(convertChordsOverLyrics('夾第2格'), '{capo: 2}');
  assert.equal(convertChordsOverLyrics('原調：A'), '{key: A}');
  assert.equal(convertChordsOverLyrics('Capo 2, Key: G'), '{capo: 2}\n{key: G}');
  assert.equal(convertChordsOverLyrics('Capo 2 (彈 G 調)'), '{capo: 2}\n{comment: 彈 G 調}');
  assert.equal(convertChordsOverLyrics('Capo is fun'), 'Capo is fun');
});

test('looksLikeChordsOverLyrics：上方和弦是，行內語法、純歌詞、轉換後的結果都不是', () => {
  assert.equal(looksLikeChordsOverLyrics(MANDARIN), true);
  assert.equal(looksLikeChordsOverLyrics(ENGLISH), true);
  assert.equal(looksLikeChordsOverLyrics('[C]一閃一閃[F]亮晶晶'), false);
  assert.equal(looksLikeChordsOverLyrics('Am I dreaming\n只是普通的一段文字'), false);
  assert.equal(looksLikeChordsOverLyrics('| C | F G |'), false);
  assert.equal(looksLikeChordsOverLyrics(convertChordsOverLyrics(MANDARIN)), false);
  assert.equal(looksLikeChordsOverLyrics(convertChordsOverLyrics(ENGLISH)), false);
});

test('N.C. 與看不懂的記號：N.C. 留下來（解析時標成看不懂），其餘行原樣', () => {
  const out = convertChordsOverLyrics('N.C.     C\n停一下再唱\n# 註解\n{title: 測試}');
  assert.equal(out, '[N.C.]停一下再[C]唱\n# 註解\n{title: 測試}');
});

test('\\r\\n 換行與 tab 對齊', () => {
  assert.equal(convertChordsOverLyrics('C\tG\r\nabcdefgh'), '[C]abcd[G]efgh');
});

test('網路上常見的和弦行寫法：分隔號、斜線、黏在一起的重複次數', () => {
  assert.equal(convertChordsOverLyrics('Intro: Em7 G Dsus4 A7sus4 (x2)'), 'Intro:\n| Em7 | G | Dsus4 | A7sus4 |\n{comment: x2}');
  assert.equal(convertChordsOverLyrics('||: D - F#m - D - F#m'), '| D | F#m | D | F#m |');
  assert.equal(convertChordsOverLyrics('||: C G | Am F :||'), '| C G | Am F |');
  assert.equal(convertChordsOverLyrics('C // Am //'), '| C | Am |');
  assert.equal(convertChordsOverLyrics('Amx3 G'), '| Am | G |\n{comment: x3}');
  assert.equal(convertChordsOverLyrics('G, C, D'), '| G | C | D |');
  assert.equal(convertChordsOverLyrics('C → G → Am'), '| C | G | Am |');
});

test('「用到的和弦」與調弦不是要彈的小節，原樣保留', () => {
  assert.equal(convertChordsOverLyrics('Chords: G C D Em'), 'Chords: G C D Em');
  assert.equal(convertChordsOverLyrics('使用和弦：G C D Em'), '使用和弦：G C D Em');
  assert.equal(convertChordsOverLyrics('Tuning: E A D G B E'), 'Tuning: E A D G B E');
  assert.equal(convertChordsOverLyrics('E A D G B E'), 'E A D G B E');
  assert.equal(looksLikeChordsOverLyrics('Chords: G C D Em\nE A D G B E'), false);
});

test('轉換後不會再提議：含 N.C. 或看不懂的字的小節行', () => {
  for (const src of ['N.C. C G', 'C G Am Foo', 'Intro: C G (x2)', '||: D - F#m']) {
    const once = convertChordsOverLyrics(src);
    assert.equal(looksLikeChordsOverLyrics(once), false, src);
    assert.equal(convertChordsOverLyrics(once), once, src);
  }
});

test('用括號包起來的和弦加重複次數：( C G ) x 2、全形括號、×2，都轉成小節行', () => {
  for (const src of ['前奏：( Em7　Cadd9　G　D/F# ) x 2', '前奏: (Em7 Cadd9 G D/F#) x2', '前奏: ( Em7 Cadd9 G D/F# )x 2']) {
    assert.equal(convertChordsOverLyrics(src), '前奏:\n| Em7 | Cadd9 | G | D/F# |\n{comment: x2}', src);
  }
  // 全形括號、× 照原樣留在註解
  assert.equal(convertChordsOverLyrics('前奏：（ Em7 Cadd9 G D/F# ）×2'), '前奏:\n| Em7 | Cadd9 | G | D/F# |\n{comment: ×2}');
  assert.equal(convertChordsOverLyrics('( C G Am F )'), '| C | G | Am | F |');
});

test('括號裡不是和弦的歌詞行不會被當成和弦行', () => {
  for (const src of ['(啦啦啦 啦啦)', '(Oh baby baby) x 2', '（合）我們一起唱']) {
    assert.equal(convertChordsOverLyrics(src), src);
  }
});
