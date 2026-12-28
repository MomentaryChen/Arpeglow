import assert from 'node:assert/strict';
import { test } from 'node:test';
import { halfBarHints, sungCounts, sungUnits } from './chordBeats';
import { chordTimeline, parseChordSheet } from './chordSheet';
import { applyTextEdits, tokenizeSheet } from './chordTokens';
import { DEMO_CHORD_SONGS } from './demoChordSongs';
import { checkSheet } from './sheetCheck';

/** 照字數造歌詞：`G6 C3` → `[G]啦啦啦啦啦啦[C]啦啦啦` */
const sing = (s: string) =>
  s.split('\n').map((l) => l.trim().split(/\s+/).filter(Boolean).map((w) => { const m = /^(.*?)_(\d+)$/.exec(w)!; return `[${m[1]}]${'啦'.repeat(Number(m[2]))}`; }).join('')).join('\n');
const names = (text: string) => halfBarHints(tokenizeSheet(text)).map((h) => `${h.tokens.map((t) => t.chord).join(' ')} ${h.beats} ${h.barsBefore}>${h.barsAfter}`);

/** 使用者的例子，只留每個和弦的字數：主歌、導歌每個一小節，副歌有半小節的 */
const VERSE = sing('Em7_3 Cadd9_3 G_5 D/F#_3\nEm7_3 Cadd9_3 G_5 D/F#_4\nEm7_4 Cadd9_5 G_7 D/F#_1\nEm7_4 Cadd9_5 G_6 D/F#_2');
const PRE = sing('Em7_6 Cadd9_7 G_9 D/F#_3\nEm7_5 Cadd9_6 G_2 D/F#_3\nEm7_4 Cadd9_5 G_3 D/F#_3\nEm7_3 Cadd9_4 Dsus4_1 D_0');
const FULL_CHORUS = sing('G_6 Em7_7 C_3 D_3 G_5\nB_6 Em_6 C_7 Dsus4_4 D_4\nG_6 Em7_7 C_3 D_3 G_5');
const CHORUS = sing('G_6 Em7_7 C_3 D_3 G_5\nB_6 Em_6 C_7 Dsus4_4 D_4');

test('sungUnits：中文、注音、英文、標點', () => {
  assert.equal(sungUnits('但偏　雨漸，'), 4);
  assert.equal(sungUnits('ㄖㄨㄟ　ㄙㄡ ㄒ一'), 3);
  assert.equal(sungUnits('Twinkle little star, love'), 6);
  assert.equal(sungUnits(' …（）'), 0);
});

test('sungCounts：下一行開頭的字算在前一個和弦；換段、小節行不算', () => {
  const t = tokenizeSheet('前[C]一二[G]三\n四五[Am]六[Xyz]七\n\n八[F]九\n| C |\n十[G]');
  assert.deepEqual([...sungCounts(t)].map(([i, n]) => `${t.tokens[i].chord}${n}`), ['C2', 'G3', 'Am2', 'F1', 'G0']);
});

test('副歌：明顯的一對，加上湊成 8 小節需要的那一對；主歌、導歌不列', () => {
  assert.deepEqual(names([VERSE, PRE, CHORUS].join('\n\n')), ['C D Dsus4 D 2 10>8']);
  // 使用者貼的整段：短的和弦多，不能把「一般的字數」拉低
  assert.deepEqual(names([VERSE, PRE, FULL_CHORUS].join('\n\n')), ['C D Dsus4 D C D 2 15>12']);
});

test('湊不成 4 的倍數、和弦太少、已經標過、奇數拍、整段都短：不列', () => {
  assert.deepEqual(names(sing('G_6 Em_7 C_3 D_3 G_6 Em_6 C_6')), []);
  assert.deepEqual(names(sing('G_6 C_3 D_3 G_6 G_6')), []);
  assert.deepEqual(names(sing('G_6 Em_7 C_3 D_3 G_6').replace('[C]', '[C:2]').replace('[D]', '[D:2]') + sing('Em_6 C_6 G_6')), []);
  assert.deepEqual(names('{time: 3/4}\n' + CHORUS), []);
  assert.deepEqual(names('{beats: 2}\n' + CHORUS), []);
  assert.deepEqual(names(sing('G_3 Em_3 C_3 D_3 G_3 Em_3 C_3 D_3 G_3')), []);
  // 三個連續短的分不出哪兩個一對
  assert.deepEqual(names(sing('G_6 Em_7 C_3 D_3 Am_3 G_6 Em_6 C_6 G_6')), []);
  for (const s of DEMO_CHORD_SONGS) assert.deepEqual(names(s.sheet), [], s.title);
});

test('checkSheet：一鍵改成各 2 拍，改完就不再列', () => {
  const beats = (s: string) => checkSheet(s).findings.flatMap((f) => (f.kind === 'beats' ? [f] : []));
  const [f] = beats(CHORUS);
  assert.deepEqual([f.params.chords, f.params.beats], [['C', 'D', 'Dsus4', 'D'], 2]);
  const next = applyTextEdits(CHORUS, f.fix!.edits);
  assert.deepEqual(chordTimeline(parseChordSheet(next)).events.map((e) => e.beats), [4, 4, 2, 2, 4, 4, 4, 4, 2, 2]);
  assert.deepEqual(beats(next), []);
  assert.equal(checkSheet(CHORUS).chordWarnings, 0);
});
