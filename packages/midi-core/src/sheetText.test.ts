import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseChordSheet, transposeSheet } from './chordSheet';
import { exportFileName, formatEdited, isImportableFile, lineViews, sheetTitle, summarize, titleFromFileName, transposeText } from './sheetText';

const FIXTURE = [
  '{title: 自編小曲}',
  '{key: G}',
  '{capo: 2}',
  '',
  '[Chorus]',
  '[Am]',
  '[G]晚風[Em7]吹過   [C/E]小窗 [Xyz]啦',
  '|C|G|',
  '|  D7  |   | Bm G |',
  '# 註解 [C] 不動',
].join('\n');

test('transposeText 和 transposeSheet 得到相同的模型', () => {
  for (const n of [-5, -1, 1, 2, 3, 6, 11]) {
    assert.deepEqual(parseChordSheet(transposeText(FIXTURE, n)), transposeSheet(parseChordSheet(FIXTURE), n), `n=${n}`);
  }
});

test('transposeText 保留原本的空白與寫法，看不懂的和弦、註解不動', () => {
  const out = transposeText(FIXTURE, 2).split('\n');
  assert.equal(out[1], '{key: A}');
  assert.equal(out[4], '[Chorus]');
  assert.equal(out[5], '[Bm]');
  assert.equal(out[6], '[A]晚風[F#m7]吹過   [D/F#]小窗 [Xyz]啦');
  assert.equal(out[7], '|D|A|');
  assert.equal(out[8], '|  E7  |   | C#m A |');
  assert.equal(out[9], '# 註解 [C] 不動');
});

test('transposeText：拼法整首一致（移到 F 用降記號）', () => {
  assert.equal(transposeText('[C]a[A]b[D]c', 5), '[F]a[D]b[G]c');
  assert.equal(transposeText('{key: C}\n[C]a[G]b', 3), '{key: Eb}\n[Eb]a[Bb]b');
  assert.equal(transposeText('沒有和弦', 2), '沒有和弦');
  assert.equal(transposeText('[C]x', 0), '[C]x');
});

test('transposeText 保留 \\r\\n', () => {
  assert.equal(transposeText('[C]a\r\n| G |', 2), '[D]a\r\n| A |');
});

test('summarize：不重複的和弦、看不懂的和弦與行號', () => {
  const s = summarize(FIXTURE);
  assert.equal(s.meta.key, 'G');
  assert.equal(s.meta.capo, 2);
  assert.deepEqual(s.chords, ['Am', 'G', 'Em7', 'C/E', 'C', 'D7', 'Bm']);
  assert.deepEqual(s.invalid, [{ chord: 'Xyz', lineNo: 7 }]);
});

test('lineViews：資訊指令為 null，其他行照原本的行號', () => {
  const v = lineViews(FIXTURE);
  assert.equal(v.length, 10);
  assert.equal(v[0].line, null);
  assert.equal(v[3].line?.kind, 'blank');
  assert.equal(v[4].line?.kind, 'section');
  assert.equal(v[7].line?.kind, 'bars');
  assert.equal(v[9].line?.kind, 'comment');
});

test('sheetTitle：欄位 > {title} > 未命名', () => {
  assert.equal(sheetTitle(' 我的 ', FIXTURE), '我的');
  assert.equal(sheetTitle('', FIXTURE), '自編小曲');
  assert.equal(sheetTitle('', '[C]x'), '未命名和弦譜');
});

test('檔名', () => {
  assert.equal(exportFileName('a/b:c?'), 'abc.txt');
  assert.equal(exportFileName('  '), '和弦譜.txt');
  assert.equal(isImportableFile('x.CHO'), true);
  assert.equal(isImportableFile('x.chordpro'), true);
  assert.equal(isImportableFile('x.pdf'), false);
  assert.equal(titleFromFileName('晚風.chordpro'), '晚風');
});

test('formatEdited', () => {
  const now = new Date(2026, 11, 10, 12).getTime();
  assert.equal(formatEdited(now - 5000, now), '剛剛');
  assert.equal(formatEdited(now - 5 * 60_000, now), '5 分鐘前');
  assert.equal(formatEdited(now - 3 * 3600_000, now), '3 小時前');
  assert.equal(formatEdited(now - 30 * 3600_000, now), '昨天');
  assert.equal(formatEdited(now - 3 * 86400_000, now), '3 天前');
  assert.equal(formatEdited(new Date(2026, 10, 1).getTime(), now), '2026/11/1');
});

test('lineViews：和弦之前的 {beats} 是整首設定（null），和弦之後的是 beats 行', () => {
  const v = lineViews('{beats: 2}\n[C]a\n{beats: 4}\n[G]b');
  assert.equal(v[0].line, null);
  assert.deepEqual(v[2].line, { kind: 'beats', beats: 4, raw: '{beats: 4}' });
  assert.equal(v[3].line?.kind, 'lyrics');
});

test('transposeText：和弦自己的拍數留著', () => {
  assert.equal(transposeText('但偏[C:2]偏[D]漸', 2), '但偏[D:2]偏[E]漸');
});
