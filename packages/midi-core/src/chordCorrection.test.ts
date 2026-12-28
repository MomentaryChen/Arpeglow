import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { applyChordEdits, buildChordPrompt, buildChordRepairPrompt, chordCorrectionInput, parseChordReply } from './chordCorrection';
import { setLocale } from './i18n';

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
Meter: 4/4 (not written, assumed)

[part 1: intro]
| 0:Em7 | - | 1:G 2:D |
[part 2; 4 beats per chord]
3:Em7 (3)  4:C (4)  5:?  6:?
[part 3: chorus 2; 4 beats per chord]
7:G (3)  8:E (4)  9:Cmaj13  10:am
11:D (1)`,
    );
    const prompt = buildChordPrompt(INPUT);
    for (const s of ['秘密', '歌詞', '第一句', 'Girl', 'words', '啦', '尾']) assert.ok(!prompt.includes(s), s);
    assert.ok(prompt.includes(`"sheet":"${INPUT.id}"`));
    assert.ok(buildChordRepairPrompt(INPUT).includes(INPUT.id));
  });
  test('理由用介面的語言寫，範例也是；中文的 prompt 沒有變', async () => {
    const zh = buildChordPrompt(INPUT);
    assert.ok(zh.includes('"beats":0,"reason":"其他段落同一個位置都是 Am"}') && zh.includes('"beats":2,"reason":"字數少，和下一個和弦合成一小節"}'));
    assert.ok(zh.includes('- reason: one short sentence in Traditional Chinese.\n'));
    await setLocale('en');
    try {
      const en = buildChordPrompt(INPUT) + buildChordRepairPrompt(INPUT);
      assert.ok(!/\p{Script=Han}/u.test(en));
      assert.equal(en.match(/one short sentence in British English\./g)?.length, 2);
    } finally {
      await setLocale('zh-TW');
    }
  });
  test('改歌詞（字數一樣）不影響識別碼，改和弦、調就不同', () => {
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

describe('拍數', () => {
  const text = '{beats: 4}\n[G]一二三[ C : 3 ]四[D]五\n| G | C |';
  const input = chordCorrectionInput(text)!;
  const read = (edits: unknown[]) => {
    const r = parseChordReply(JSON.stringify({ version: 1, sheet: input.id, edits }), input);
    assert.ok(r.ok);
    return r;
  };
  test('送出目前的拍數；只改拍數、一起改和弦、0 是不改', () => {
    assert.match(input.payload, /^0:G \(3\)  1:C \(1, 3 beats\)  2:D \(1\)$/m);
    const { edits, skipped } = read([
      { ...e(1, 'C', 'C'), beats: 2 },
      { ...e(2, 'D', 'Dsus4'), beats: 2 },
      { ...e(0, 'G', 'Em'), beats: 0 },
    ]);
    assert.equal(skipped.length, 0);
    assert.equal(applyChordEdits(text, edits), '{beats: 4}\n[Em]一二三[ C:2 ]四[Dsus4:2]五\n| G | C |');
  });
  test('不收：小節行、不是合理的數字、跟現在一樣', () => {
    const { edits, skipped } = read([
      { ...e(3, 'G', 'G'), beats: 2 },
      { ...e(0, 'G', 'G'), beats: 1.5 },
      { ...e(0, 'G', 'G'), beats: 99 },
      { ...e(0, 'G', 'G'), beats: '2' },
      { ...e(1, 'C', 'C'), beats: 3 },
      { ...e(2, 'D', 'D'), beats: 0 },
    ]);
    assert.deepEqual(edits, []);
    assert.deepEqual(skipped.map((s) => s.reason), ['bad-beats', 'bad-beats', 'bad-beats', 'bad-beats', 'no-change', 'no-change']);
  });
});
