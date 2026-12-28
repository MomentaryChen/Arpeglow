import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { applyTextEdits } from './chordTokens';
import { DEMO_CHORD_SONGS } from './demoChordSongs';
import { DEFAULT_TEMPO } from './playAlong';
import { checkSheet, type Finding } from './sheetCheck';
import { transposeText } from './sheetText';
import { PROGRESSIONS } from './testing/chordProgressions';

const bars = (chords: string) => chords.split('\n').map((l) => (l.trim() ? `| ${l.trim().split(/\s+/).join(' | ')} |` : '')).join('\n');
const kinds = (text: string) => checkSheet(text).findings.map((f) => f.kind);
const of = <K extends Finding['kind']>(text: string, kind: K) => checkSheet(text).findings.filter((f): f is Extract<Finding, { kind: K }> => f.kind === kind);
const fixed = (text: string, f: Finding) => applyTextEdits(text, f.fix!.edits);

/** 使用者給的例子，只留和弦與結構，歌詞換成佔位字 */
export const EXAMPLE = `{c: 來源}
{capo: 2}

前奏:
| Em7 | Cadd9 | G | D/F# |
{comment: x2}

[Em7]啦啦[Cadd9]啦　[G]啦啦[D/F#]啦
[Em7]啦啦[Cadd9]啦　[G]啦啦[D/F#]啦
[Em7]啦啦[Cadd9]啦　[G]啦啦[D/F#]啦
[Em7]啦啦[Cadd9]啦　[G]啦啦[D/F#]啦

[Em7]啦啦[Cadd9]啦
[G]啦啦[D/F#]啦
[Em7]啦啦[Cadd9]啦[Dsus4]啦[D]

[G]啦啦[Em7]啦
[C]啦[D]啦[G]啦
[B]啦啦[E]啦啦
啦[C]啦啦[Dsus4]啦[D]啦
[G]啦啦[Em7]啦
[C]啦[D]啦[G]啦
[B]啦啦[E]啦啦
但[C]啦啦[Dsus4]啦[D]啦`;

/** 同一個根音大小調都有、但都是真的：不能列 */
const DELIBERATE: [string, string][] = [
  ['副屬和弦 E7 → Am，其他地方是 Em', 'C Em F G C Em F G C Em Am G\nC E7 Am F C G C'],
  ['III → IV', 'G D C Bm Em C D G Bm C D G Bm C\nG B C Cm G D G'],
  ['小調四級 iv', 'C F G C F G Am F C F G C\nF Fm C G Dm Fm C'],
  ['小調五級 Gm → C7 → F', 'C G Am G F G C G\nC Gm C7 F G C'],
  ['小調裡 Em 與結尾的 E', 'Am Em F C Am Em F G Am Em F C\nAm Dm E Am'],
  ['小調曲停在大主和弦', 'Am Dm E7 Am F Dm E7 Am Dm G C E7 Am Dm E7 A'],
  ['段落結尾停在 E', 'C Em F G C Em F G C Em F E\n\nC G F G C'],
  ['II → IV', 'C Dm F G C Dm F G C Dm F G C\nC D F C G C'],
  ['低音寫明三度 E/G#', 'C G Am Em F C Em F G Em Am\nAm E/G# G D7 F G C'],
  ['最後一次副歌升全音', 'G D Em C G D Em C G Am D G Em Am C D\nG D Em C Am D G\nA E F#m D A E F#m D Bm E A'],
  ['升全音，只有三個大和弦', 'G Am C D Em G Am C D G Em Am D G Em C\nA D A E D A E A D E A'],
  ['少的那個在調內', 'C A Dm G C A Dm G C A Dm G C A Dm G C\nC Am F G C'],
  ['iv 接 V', 'C F G C F G Am F C F G C\nC Am Fm G C G C'],
  ['小調的大五級接別的和弦', 'Am Em F G Am Em Dm Am Am Em F G Am\nAm Dm E C Am Dm G Am'],
  ['大小調緊接著換', 'C Am F G C Am F G C Am F G\nC G A Am F G C'],
  ['出現得不夠少', 'C Em F G C Em F G C E G F C E G F C G C'],
  ['副歌升全音，E → D', 'G Em C D G Em C D G Em Am D G Em C D G Em C D G Em C D G Em C D G Em C D G Em C D\nA E D A E D A E D A'],
  ['小調主歌、大調副歌', 'Am F G Am Dm Am E7 Am F G Am\n\nA D E A F#m D A E A D E A'],
];
/** 真的寫錯：要列，也要改對 */
const MISTAKES: [string, string, string, string][] = [
  ['漏寫 m：Am → A', 'C G Am F C G Am F C G Am F C G A F C G C', 'A', 'Am'],
  ['多寫 m：C → Cm', 'C G Am F C G Am F C G Cm G Am F C G C', 'Cm', 'C'],
  ['Bm7 漏寫 m', 'D A Bm7 G D A Bm7 G D A Bm7 G D A B7 G D A D', 'B7', 'Bm7'],
  ['斜線低音保留', 'C G Am F C G Am F C G Am F C G A/E F C G C', 'A/E', 'Am/E'],
];

describe('可疑的大小調', () => {
  test('例子：兩個 E 都列出來、B 不列，改成 Em 後就沒有了', () => {
    const q = of(EXAMPLE, 'quality');
    assert.deepEqual(q.map((f) => [f.place!.lineNo, f.params]), [19, 23].map((line) => [line, { chord: 'E', to: 'Em', usual: 'Em7', count: 9, third: 'G#', missingMinor: true }]));
    assert.equal(checkSheet(EXAMPLE).guess.key, 'G');
    assert.equal(fixed(EXAMPLE, q[0]), EXAMPLE.replace('[E]', '[Em]'));
    const all = applyTextEdits(EXAMPLE, q.flatMap((f) => f.fix!.edits));
    assert.equal(all, EXAMPLE.replaceAll('[E]', '[Em]'));
    assert.deepEqual(of(all, 'quality'), []);
    assert.equal(checkSheet(all).guess.key, 'G');
  });
  test('示範曲一個都不列', () => {
    for (const s of DEMO_CHORD_SONGS) assert.equal(checkSheet(s.sheet).chordWarnings, 0, s.id);
  });
  test('常見的和弦進行與借用和弦，移到 12 個調都不列', () => {
    const songs = [...PROGRESSIONS.map(([n, c]) => [n, `${c}\n${c}\n${c}`]), ...DELIBERATE];
    for (const [name, chords] of songs) {
      for (let k = 0; k < 12; k++) {
        const text = transposeText(bars(chords), k);
        assert.deepEqual(of(text, 'quality').map((f) => f.params), [], `${name} +${k}`);
      }
    }
  });
  for (const [name, chords, from, to] of MISTAKES) {
    test(name, () => assert.deepEqual(of(bars(chords), 'quality').map((f) => [f.params.chord, f.params.to, f.params.missingMinor]), [[from, to, to.includes('m')]]));
  }
});

describe('看不懂的和弦', () => {
  test('只差寫法或延伸音時有一鍵修改；認不出來的只說明', () => {
    const text = '[am7]啦[Ｇ]啦[Cmaj9]啦[d/f#]啦[Xyz]啦[C13/E]啦[啦]';
    const f = of(text, 'invalid');
    assert.deepEqual(f.map((x) => x.fix?.edits[0].text), ['Am7', 'G', 'Cmaj7', 'D/F#', undefined, 'C7/E', undefined]);
    assert.deepEqual(f.map((x) => x.params.simpler), [false, false, true, false, false, true, false]);
    assert.deepEqual(f[2].params, { chord: 'Cmaj9', to: 'Cmaj7', simpler: true });
    assert.deepEqual(f[6].params, { chord: '啦', to: null, simpler: false });
    assert.deepEqual(of('[C]啦[]啦', 'invalid').map((x) => x.params.chord), ['']);
    assert.equal(checkSheet(text).chordWarnings, 7);
    assert.equal(fixed(text, f[1]), text.replace('Ｇ', 'G'));
  });
});

describe('重複記號', () => {
  test('一行小節後面的 x2：再寫一次小節', () => {
    const [f] = of(EXAMPLE, 'repeat');
    assert.equal(f.place!.lineNo, 6);
    assert.deepEqual(f.params, { comment: 'x2', times: 2 });
    const out = fixed(EXAMPLE, f);
    assert.equal(out, EXAMPLE.replace('{comment: x2}', '| Em7 | Cadd9 | G | D/F# |'));
    assert.deepEqual(of(out, 'repeat'), []);
  });
  test('各種寫法；其他的字留在註解；換行照原本', () => {
    const fix = (c: string) => fixed(`| C | G |\r\n${c}\r\n`, of(`| C | G |\r\n${c}\r\n`, 'repeat')[0]);
    for (const c of ['# x2', '{c: ×2}', '{comment: (X 2)}', '(x2)', '{c: 重複}', '{c: 重複一次}', '{c: 2x}']) assert.equal(fix(c), '| C | G |\r\n| C | G |\r\n', c);
    assert.equal(fix('{c: x3 漸強}'), '| C | G |\r\n| C | G |\r\n| C | G |\r\n{comment: 漸強}\r\n');
  });
  test('好幾行小節、次數說不準：只說明', () => {
    for (const t of ['| C |\n| G |\n{c: x2}', '| C |\n{c: 重複 2 次}']) {
      assert.equal(of(t, 'repeat').length, 1);
      assert.equal(of(t, 'repeat')[0].fix, undefined);
      assert.equal(of(t, 'repeat')[0].params.times, null);
    }
  });
  test('不相關的註解與歌詞不列', () => {
    for (const t of ['| C |\n{c: 輕一點}', '[C]啦\n{c: x2}', '{c: x2}\n| C |', '| C |\n重複的夢', '| C |\n{c: 1x2x3}']) assert.deepEqual(of(t, 'repeat'), [], t);
  });
});

describe('缺少的資訊', () => {
  test('例子：調、速度、段落都是小提醒；補上調', () => {
    const hints = checkSheet(EXAMPLE).findings.filter((f) => f.level === 'hint');
    assert.deepEqual(hints.map((f) => f.kind), ['key', 'tempo', 'sections']);
    assert.deepEqual(hints.map((f) => f.params), [{ key: 'G', candidates: ['G'], capo: true }, { bpm: DEFAULT_TEMPO }, { only: '前奏' }]);
    assert.equal(fixed(EXAMPLE, hints[0]), `{key: G}\n${EXAMPLE}`);
  });
  test('示範曲什麼都不缺；空的、只有歌詞的不提', () => {
    assert.deepEqual(kinds(DEMO_CHORD_SONGS[0].sheet), []);
    for (const t of ['', '啦啦啦', '{title: x}']) assert.deepEqual(kinds(t), []);
  });
  test('分不出大小調就兩個都說，不給一鍵修改；短的譜不提段落', () => {
    const [f, ...rest] = checkSheet(bars('Am F C G Am F C G')).findings;
    assert.deepEqual(f.params, { key: null, candidates: ['C', 'Am'], capo: false });
    assert.equal(f.fix, undefined);
    assert.deepEqual(rest.map((x) => x.kind), ['tempo']);
    assert.deepEqual(kinds(`{tempo: 90}\n{key: C}\n${bars('C G Am F C G Am F C G Am F C G Am F')}`), ['sections']);
  });
});
