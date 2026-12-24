import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { applyChordEdits, buildChordPrompt, buildChordRepairPrompt, chordCorrectionInput, parseChordReply } from './chordCorrection';

const SHEET = `{title: 秘密歌名}
{artist: 秘密歌手}
{key: 秘密調}
{capo: 2}
{tempo: 72}
# 秘密註解

前奏：
| Em7 | | G D |
{comment: 秘密 x2}
[秘密標籤]
[Em7]第一句[C]歌詞　[秘密]字[Girl]字
秘密短句：
only words here
副歌 2:\r
[G]第二句[E]歌詞[Cmaj13]啦[ am ]啦\r
  [D]尾`;
const INPUT = chordCorrectionInput(SHEET, 'ukulele')!;
const reply = (edits: unknown, over: object = {}) => JSON.stringify({ version: 1, sheet: INPUT.id, edits, ...over });
const e = (index: unknown, from: unknown, to: unknown, reason: unknown = '理由') => ({ index, from, to, reason });

describe('送出的內容', () => {
  test('只有和弦、小節、認得的段落、調、移調夾、速度、樂器；沒有歌詞、歌名、註解', () => {
    assert.equal(
      INPUT.payload,
      `Instrument: ukulele
Key: not written
Capo: 2 (chords are the shapes played, not transposed)
Tempo: 72 BPM

[part 1: intro]
| 0:Em7 | - | 1:G 2:D |
[part 2]
3:Em7  4:C  5:?  6:?
[part 3: chorus 2]
7:G  8:E  9:Cmaj13  10:am
11:D`,
    );
    const prompt = buildChordPrompt(INPUT);
    for (const s of ['秘密', '歌詞', '第一句', 'Girl', 'words', '啦', '尾']) assert.ok(!prompt.includes(s), s);
    assert.ok(prompt.includes(`"sheet":"${INPUT.id}"`));
    assert.ok(buildChordRepairPrompt(INPUT).includes(INPUT.id));
  });
  test('改歌詞不影響識別碼，改和弦、調就不同', () => {
    const id = (t: string) => chordCorrectionInput(t, 'ukulele')!.id;
    assert.equal(id(SHEET.replace('第一句', '別的字')), INPUT.id);
    for (const t of [SHEET.replace('[E]', '[Em]'), SHEET.replace('秘密調', 'G'), SHEET.replace('{capo: 2}', '')]) assert.notEqual(id(t), INPUT.id);
  });
  test('沒有寫調時附上推算的調；沒有和弦就沒有內容', () => {
    assert.match(chordCorrectionInput('| C | G | Am | F |\n| C | F | G | C |')!.payload, /estimated from the chords: C$/m);
    assert.equal(chordCorrectionInput('啦啦\n[啦]啦'), null);
  });
});

describe('parseChordReply', () => {
  test('只收對得上編號、看得懂的和弦', () => {
    const r = parseChordReply(
      '好的：\n```json\n' +
        reply([
          e(8, 'E', ' Em ', '其他地方\n都是 Em'),
          e('10', 'am', 'Am'),
          e(8, 'E', 'E7'),
          e(99, 'C', 'Am'),
          e(5, '?', 'C'),
          e(0, 'G', 'C'),
          e(4, 'C', '新的歌詞'),
          e(4, 'C', 'CM'),
          e(1, 'G', 'C] 字'),
          e(1.5, 'G', 'C'),
          { op: 'delete', index: 1 },
          null,
        ]) +
        '\n```',
      INPUT,
    );
    assert.ok(r.ok);
    assert.deepEqual(r.edits, [
      { index: 8, from: 'E', to: 'Em', reason: '其他地方 都是 Em' },
      { index: 10, from: 'am', to: 'Am', reason: '理由' },
    ]);
    assert.deepEqual(r.skipped.map((s) => s.reason), ['duplicate', 'unknown-index', 'unknown-index', 'wrong-from', 'bad-chord', 'no-change', 'bad-chord', 'bad-value', 'bad-value', 'bad-value']);
  });
  test('整份拒收', () => {
    const err = (t: string) => {
      const r = parseChordReply(t, INPUT);
      return r.ok ? null : r.error;
    };
    assert.equal(err('沒有問題'), 'no-json');
    assert.equal(err(reply([e(8, 'E', 'Em')]).slice(0, -8)), 'bad-json');
    assert.equal(err('{"a":1}'), 'bad-shape');
    assert.equal(err(reply('x')), 'bad-shape');
    assert.equal(err(reply([], { version: 2 })), 'wrong-version');
    assert.equal(err(reply([], { sheet: '00000000' })), 'wrong-sheet');
    assert.equal(err(' '.repeat(1_000_001)), 'too-long');
    assert.equal(err(reply([])), null);
  });
});

describe('applyChordEdits', () => {
  test('只換那個和弦，其他（換行、空白、歌詞）一個字元都不動', () => {
    const edits = [
      { index: 8, from: 'E', to: 'Em', reason: '' },
      { index: 10, from: 'am', to: 'Am', reason: '' },
      { index: 2, from: 'D', to: 'D/F#', reason: '' },
    ];
    assert.equal(applyChordEdits(SHEET, edits), SHEET.replace('[E]', '[Em]').replace('[ am ]', '[ Am ]').replace('| G D |', '| G D/F# |'));
    assert.equal(applyChordEdits(SHEET, []), SHEET);
    // 譜改過了：對不上的不套用
    assert.equal(applyChordEdits(SHEET, [{ index: 8, from: 'A', to: 'Am', reason: '' }]), SHEET);
  });
});
