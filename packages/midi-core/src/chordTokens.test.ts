import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { applyTextEdits, tokenizeSheet } from './chordTokens';
import { chordTimeline } from './chordSheet';

const TEXTS = [
  '{key: C}\n\n主歌:\n[C]啦啦[ Am ]啦\n  | C | F  G | |\n[C]\n[N.C]啦[]啦 [Xyz]啦',
  '| C | G |\r\n[C]啦[G][Am]啦\r\n\r\n[Chorus]\r\n[F]啦  \r\n',
  '\t[Dm]啦\r|C|G\r',
  'C | G\n(x2)\n{c: [Am]}\n# [F]',
  '',
];

describe('tokenizeSheet', () => {
  for (const [i, text] of TEXTS.entries()) {
    test(`位置對得上原文、個數與順序和解析結果一樣（${i}）`, () => {
      const { sheet, tokens } = tokenizeSheet(text);
      const parsed = sheet.lines.flatMap((l) => (l.kind === 'lyrics' || l.kind === 'bars' ? l.segments.filter((s) => s.chord !== undefined) : []));
      assert.deepEqual(tokens.map((t) => [t.chord, t.invalid]), parsed.map((s) => [s.chord, !!s.invalid]));
      for (const t of tokens) assert.equal(text.slice(t.start, t.end), t.chord);
      assert.equal(tokens.filter((t) => !t.invalid).length, chordTimeline(sheet).events.length);
    });
  }
  test('沒有修改就一個字元都不變；修改只換那幾個字', () => {
    for (const text of TEXTS) assert.equal(applyTextEdits(text, []), text);
    const text = TEXTS[1];
    const edits = tokenizeSheet(text).tokens.filter((t) => t.chord === 'G').map((t) => ({ start: t.start, end: t.end, text: 'Gmaj7' }));
    assert.equal(applyTextEdits(text, edits), '| C | Gmaj7 |\r\n[C]啦[Gmaj7][Am]啦\r\n\r\n[Chorus]\r\n[F]啦  \r\n');
  });
});

test('[C:2]：位置只含和弦名稱，換和弦不會動到拍數', () => {
  const text = '一[ C:2 ]二[G]三';
  const [c, g] = tokenizeSheet(text).tokens;
  assert.equal(text.slice(c.start, c.end), 'C');
  assert.deepEqual([c.segment, g.segment], [1, 2]);
  assert.equal(applyTextEdits(text, [{ start: c.start, end: c.end, text: 'Am' }]), '一[ Am:2 ]二[G]三');
});
