import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggestCapo } from './capo';
import { parseChordSheet } from './chordSheet';

test('suggestCapo：Bb–Eb–F 在吉他上夾 1（A–D–E）或夾 3（G–C–D），排在不夾前面', () => {
  const opts = suggestCapo(['Bb', 'Eb', 'F', 'Bb'], 'guitar');
  assert.equal(opts.length, 3);
  // 兩個都是全開放和弦，同分時夾得低的在前
  assert.deepEqual(opts.slice(0, 2).map((o) => [o.capo, o.shapeKey, o.difficulty]), [[1, 'A', 4], [3, 'G', 4]]);
  const g = opts[1];
  assert.deepEqual(g.chords.map((c) => [c.chord, c.shape, c.count]), [['Bb', 'G', 2], ['Eb', 'C', 1], ['F', 'D', 1]]);
  assert.equal(g.chords[0].fingering.frets.join(''), '320003');
  const zero = suggestCapo(['Bb', 'Eb', 'F', 'Bb'], 'guitar', { limit: 8 }).find((o) => o.capo === 0)!;
  assert.ok(zero.difficulty > opts[0].difficulty);
});

test('suggestCapo：已經好彈的歌不用夾', () => {
  const [best] = suggestCapo(['G', 'C', 'D', 'Em'], 'guitar');
  assert.equal(best.capo, 0);
  assert.equal(best.shapeKey, 'G');
  const [uke] = suggestCapo(['C', 'Am', 'F', 'G'], 'ukulele');
  assert.equal(uke.capo, 0);
});

test('suggestCapo：和弦譜的 {capo} 表示譜上是按法，先換回實際的音', () => {
  // 譜寫 G C D 夾 3 → 實際是 Bb Eb F（調 Bb）
  const sheet = parseChordSheet('{key: G}\n{capo: 3}\n[G]a[C]b[D]c');
  const opts = suggestCapo(sheet, 'guitar');
  assert.deepEqual(opts[0].chords.map((c) => c.chord), ['Bb', 'Eb', 'F']);
  assert.deepEqual(opts.slice(0, 2).map((o) => [o.capo, o.shapeKey]), [[1, 'A'], [3, 'G']]);
});

test('suggestCapo：maxCapo、limit、看不懂的和弦略過、沒有和弦回傳空', () => {
  const opts = suggestCapo(['Bb', '???', 'Eb'], 'ukulele', { maxCapo: 2, limit: 10 });
  assert.equal(opts.length, 3);
  assert.ok(opts.every((o) => o.capo <= 2 && o.chords.length === 2));
  assert.deepEqual(suggestCapo(['N.C.'], 'guitar'), []);
  assert.deepEqual(suggestCapo(parseChordSheet('只有歌詞'), 'guitar'), []);
});
