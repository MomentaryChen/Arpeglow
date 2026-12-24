import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  blockBeats,
  chordTimeline,
  eventIndexAtBeat,
  parseChordSheet,
  serializeChordSheet,
  setBlockBeats,
  sheetBlocks,
  sheetChords,
  transposeSheet,
  type SheetLine,
} from './chordSheet';

const SONG = [
  '{title: 小星星}',
  '{artist: 童謠}',
  '{key: C}',
  '{tempo: 90}',
  '{time: 4/4}',
  '',
  '{start_of_verse}',
  '[C]一閃一閃[F]亮晶[C]晶',
  '[F]滿天都是[C]小星[G]星',
  '{end_of_verse}',
  '',
  '[Chorus]',
  'Twinkle [C]twinkle little [G7]star',
  '| C | F G | | C/E |',
  '{c: 輕一點}',
].join('\n');

test('parseChordSheet：資訊、段落、歌詞與小節', () => {
  const s = parseChordSheet(SONG);
  assert.deepEqual(s.meta, { title: '小星星', artist: '童謠', key: 'C', tempo: 90, time: { num: 4, den: 4 } });
  assert.deepEqual(s.lines.map((l) => l.kind), ['blank', 'section', 'lyrics', 'lyrics', 'sectionEnd', 'blank', 'section', 'lyrics', 'bars', 'comment']);
  const verse = s.lines[2] as Extract<SheetLine, { kind: 'lyrics' }>;
  assert.equal(verse.section, 'verse');
  assert.deepEqual(verse.segments, [
    { chord: 'C', text: '一閃一閃' },
    { chord: 'F', text: '亮晶' },
    { chord: 'C', text: '晶' },
  ]);
  const latin = s.lines[7] as Extract<SheetLine, { kind: 'lyrics' }>;
  assert.equal(latin.section, 'Chorus');
  assert.deepEqual(latin.segments, [{ text: 'Twinkle ' }, { chord: 'C', text: 'twinkle little ' }, { chord: 'G7', text: 'star' }]);
  const bars = s.lines[8] as Extract<SheetLine, { kind: 'bars' }>;
  assert.deepEqual(bars.segments, [
    { chord: 'C', text: '', bar: 0 },
    { chord: 'F', text: '', bar: 1 },
    { chord: 'G', text: '', bar: 1 },
    { text: '', bar: 2 },
    { chord: 'C/E', text: '', bar: 3 },
  ]);
  assert.deepEqual(s.lines[9], { kind: 'comment', text: '輕一點', raw: '{c: 輕一點}' });
});

test('段落標籤的幾種寫法', () => {
  const s = parseChordSheet('主歌:\n副歌：\n{chorus}\n{section: 橋段}\n{start_of_bridge: Bridge 2}\n[Verse 1]\n[Am]');
  const labels = s.lines.filter((l) => l.kind === 'section').map((l) => (l as { label: string }).label);
  assert.deepEqual(labels, ['主歌', '副歌', 'chorus', '橋段', 'Bridge 2', 'Verse 1']);
  // 整行只有一個方括號，裡面是和弦 → 是和弦，不是段落
  assert.deepEqual(s.lines[6], { kind: 'lyrics', segments: [{ chord: 'Am', text: '' }], section: 'Verse 1' });
  // 看不懂的和弦單獨一行（例如 [N.C.]、[Cmaj13]）會被當成段落標籤
  const nc = parseChordSheet('[N.C.]\n[C]啦');
  assert.deepEqual(nc.lines[0], { kind: 'section', label: 'N.C.', raw: '[N.C.]' });
  assert.equal((nc.lines[1] as Extract<SheetLine, { kind: 'lyrics' }>).section, 'N.C.');
});

test('看不懂的和弦：標 invalid、不移調、時間軸跳過、原樣寫回', () => {
  const s = parseChordSheet('[N.C.]啦啦[C]啦[Xyz]啦\n| C Foo |');
  const line = s.lines[0] as Extract<SheetLine, { kind: 'lyrics' }>;
  assert.deepEqual(line.segments[0], { chord: 'N.C.', text: '啦啦', invalid: true });
  assert.deepEqual(line.segments[2], { chord: 'Xyz', text: '啦', invalid: true });
  const up = transposeSheet(s, 2);
  assert.equal(serializeChordSheet(up), '[N.C.]啦啦[D]啦[Xyz]啦\n| D Foo |');
  const tl = chordTimeline(s);
  assert.deepEqual(tl.events.map((e) => e.chord), ['C', 'C']);
  assert.deepEqual(sheetChords(s), ['C', 'C']);
});

test('CRLF、前後空白、沒有和弦的文字行', () => {
  const s = parseChordSheet('{title: A}\r\n  [C]啦 [G]啦\r\n純歌詞\r\n');
  assert.equal(s.meta.title, 'A');
  assert.deepEqual((s.lines[0] as Extract<SheetLine, { kind: 'lyrics' }>).segments, [
    { text: '  ' },
    { chord: 'C', text: '啦 ' },
    { chord: 'G', text: '啦' },
  ]);
  assert.deepEqual((s.lines[1] as Extract<SheetLine, { kind: 'lyrics' }>).segments, [{ text: '純歌詞' }]);
  assert.deepEqual(s.lines[2], { kind: 'blank' });
});

test('資訊指令：別名、capo、beats、看不懂的指令保留', () => {
  const s = parseChordSheet('{t: X}\n{st: Y}\n{capo: 2}\n{beats: 2}\n{time: 6/8}\n{tempo: abc}\n{foo: bar}');
  assert.deepEqual(s.meta, { title: 'X', artist: 'Y', capo: 2, beatsPerChord: 2, time: { num: 6, den: 8 } });
  assert.deepEqual(s.lines, [{ kind: 'directive', raw: '{tempo: abc}' }, { kind: 'directive', raw: '{foo: bar}' }]);
});

test('serialize → parse 得到相同模型', () => {
  const s = parseChordSheet(SONG + '\n{foo}\n# 註解\n| Am | | |');
  const again = parseChordSheet(serializeChordSheet(s));
  assert.deepEqual(again, s);
  // 寫回的資訊指令用全名
  assert.match(serializeChordSheet(parseChordSheet('{t: X}')), /^\{title: X\}$/);
});

test('transposeSheet：整首同一套拼法、key 一起移、capo 不動、原物件不變', () => {
  const s = parseChordSheet('{key: C}\n{capo: 1}\n[C]a[G/B]b[Am]c\n| F | Bb |');
  const up = transposeSheet(s, 1);
  assert.equal(up.meta.key, 'Db');
  assert.equal(up.meta.capo, 1);
  assert.deepEqual(sheetChords(up), ['Db', 'Ab/C', 'Bbm', 'Gb', 'B']);
  const sharp = transposeSheet(s, 2);
  assert.equal(sharp.meta.key, 'D');
  assert.deepEqual(sheetChords(sharp), ['D', 'A/C#', 'Bm', 'G', 'C']);
  assert.deepEqual(sheetChords(transposeSheet(s, 1, { flats: false })), ['C#', 'G#/C', 'A#m', 'F#', 'B']);
  assert.deepEqual(sheetChords(s), ['C', 'G/B', 'Am', 'F', 'Bb']);
  // 沒有 key 就用第一個和弦當調
  assert.deepEqual(sheetChords(transposeSheet(parseChordSheet('[Am]x[E]y'), 1)), ['Bbm', 'F']);
});

test('chordTimeline：歌詞每個和弦一小節，小節行平分，空小節延續前一個', () => {
  const s = parseChordSheet(SONG);
  const tl = chordTimeline(s);
  assert.equal(tl.beatsPerBar, 4);
  assert.equal(tl.beatsPerChord, 4);
  const summary = tl.events.map((e) => [e.chord, e.startBeat, e.beats]);
  assert.deepEqual(summary, [
    ['C', 0, 4], ['F', 4, 4], ['C', 8, 4],
    ['F', 12, 4], ['C', 16, 4], ['G', 20, 4],
    ['C', 24, 4], ['G7', 28, 4],
    ['C', 32, 4], ['F', 36, 2], ['G', 38, 6], ['C/E', 44, 4],
  ]);
  assert.equal(tl.totalBeats, 48);
  const g7 = tl.events[7];
  assert.deepEqual([g7.line, g7.segment, g7.bar, g7.section], [7, 2, null, 'Chorus']);
  const ce = tl.events[11];
  assert.deepEqual([ce.line, ce.segment, ce.bar], [8, 4, 3]);
});

test('chordTimeline：拍號、{beats}、opts 覆寫；事件依序、不重疊、加總等於總拍數', () => {
  const s = parseChordSheet('{time: 3/4}\n{beats: 2}\n[C]a[G]b\n| C G Am |');
  const tl = chordTimeline(s);
  assert.deepEqual(tl.events.map((e) => [e.startBeat, e.beats]), [[0, 2], [2, 2], [4, 1], [5, 1], [6, 1]]);
  assert.equal(tl.totalBeats, 7);
  const o = chordTimeline(s, { beatsPerChord: 1, beatsPerBar: 4 });
  assert.equal(o.totalBeats, 6);
  for (const t of [tl, o, chordTimeline(parseChordSheet(SONG)), chordTimeline(parseChordSheet('| C D E |'))]) {
    let at = 0;
    for (const e of t.events) {
      assert.ok(Math.abs(e.startBeat - at) < 1e-9);
      at = e.startBeat + e.beats;
    }
    assert.ok(Math.abs(at - t.totalBeats) < 1e-9);
  }
  // 三個和弦平分四拍：起點用乘的，不累加
  const thirds = chordTimeline(parseChordSheet('| C D E |')).events;
  assert.equal(thirds[2].startBeat, (2 * 4) / 3);
});

test('chordTimeline：開頭的空小節是休息，不是和弦', () => {
  const tl = chordTimeline(parseChordSheet('| | C |'));
  assert.deepEqual(tl.events.map((e) => [e.chord, e.startBeat, e.beats]), [['C', 4, 4]]);
  assert.equal(tl.totalBeats, 8);
});

test('eventIndexAtBeat', () => {
  const { events } = chordTimeline(parseChordSheet('| C | F G |'));
  assert.equal(eventIndexAtBeat(events, -1), -1);
  assert.equal(eventIndexAtBeat(events, 0), 0);
  assert.equal(eventIndexAtBeat(events, 3.99), 0);
  assert.equal(eventIndexAtBeat(events, 4), 1);
  assert.equal(eventIndexAtBeat(events, 6.5), 2);
  assert.equal(eventIndexAtBeat(events, 8), -1);
});

// ───────────── 和弦之後的 {beats}：從那一行起生效 ─────────────

const beatsOf = (text: string) => chordTimeline(parseChordSheet(text)).events.map((e) => `${e.chord}${e.beats}`).join(' ');

test('{beats}：第一個和弦之前進 meta，之後的變成一行、從那一行起生效', () => {
  const s = parseChordSheet('{beats: 2}\n[C]a[G]b\n{beats: 4}\n[Am]c\n| F G |');
  assert.equal(s.meta.beatsPerChord, 2);
  assert.deepEqual(s.lines[1], { kind: 'beats', beats: 4, raw: '{beats: 4}' });
  assert.equal(beatsOf('{beats: 2}\n[C]a[G]b\n{beats: 4}\n[Am]c\n| F G |'), 'C2 G2 Am4 F2 G2');
  // 段落標籤、空行不算和弦：還是整首的預設
  assert.equal(parseChordSheet('主歌:\n\n{beats: 2}\n[C]a').meta.beatsPerChord, 2);
  // 看不懂的值照舊是 directive
  assert.equal(parseChordSheet('[C]a\n{beats: abc}').lines[1].kind, 'directive');
});

test('{beats} 行：寫回再解析得到相同的模型', () => {
  const src = '{title: X}\n{beats: 2}\n[C]a\n\n{beats: 4}\n[G]b';
  const s = parseChordSheet(src);
  assert.deepEqual(parseChordSheet(serializeChordSheet(s)), s);
  assert.equal(beatsOf(serializeChordSheet(s)), 'C2 G4');
});

test('sheetBlocks：用空行、段落標籤分段', () => {
  const s = parseChordSheet('[C]a\n[G]b\n\n\n主歌:\n[Am]c\n副歌:\n[F]d');
  assert.deepEqual(sheetBlocks(s), [0, 0, -1, -1, 1, 1, 2, 2]);
});

// 使用者回報的譜型：主歌每個和弦 2 拍，副歌 4 拍（歌詞是自己編的）
const SUNNY = [
  '{capo: 2}',
  '',
  '前奏:',
  '| Em7 Cadd9 | G D/F# |',
  '',
  '[Em7]小小的[Cadd9]花朵　[G]在風裡[D/F#]飄著',
  '[Em7]那年的[Cadd9]鞦韆　[G]一直[D/F#]晃著',
  '',
  '[G]下雨這天 我試[Em7]著等你',
  '但偏[C]偏 雨漸[D]漸 大到[G]看不見',
].join('\n');

test('setBlockBeats：只改那一段，其他段落不變，其他行一個字都不動', () => {
  const s = parseChordSheet(SUNNY);
  const verse = s.lines.findIndex((l) => l.kind === 'lyrics');
  assert.equal(blockBeats(s, verse), 4);
  const out = setBlockBeats(SUNNY, verse, 2);
  assert.equal(out, SUNNY.replace('\n[Em7]小小的', '\n{beats: 2}\n[Em7]小小的').replace('\n[G]下雨這天', '\n{beats: 4}\n[G]下雨這天'));
  assert.equal(beatsOf(out), 'Em72 Cadd92 G2 D/F#2 Em72 Cadd92 G2 D/F#2 Em72 Cadd92 G2 D/F#2 G4 Em74 C4 D4 G4');
  const after = parseChordSheet(out);
  const chorus = after.lines.findIndex((l) => l.kind === 'lyrics' && l.segments.some((g) => g.text.includes('下雨')));
  assert.equal(blockBeats(after, verse + 1), 2);
  assert.equal(blockBeats(after, chorus), 4);
});

test('setBlockBeats：改回來會拿掉多餘的 {beats}，不會越疊越多', () => {
  const s = parseChordSheet(SUNNY);
  const verse = s.lines.findIndex((l) => l.kind === 'lyrics');
  const twice = setBlockBeats(setBlockBeats(SUNNY, verse, 2), verse + 1, 2);
  assert.equal((twice.match(/\{beats/g) ?? []).length, 2);
  const back = parseChordSheet(twice);
  const v = back.lines.findIndex((l) => l.kind === 'lyrics');
  assert.equal(setBlockBeats(twice, v, 4), SUNNY);
});

test('setBlockBeats：段落標籤下面插入；只有小節行的段落不動', () => {
  const src = '副歌:\n[C]a\n[G]b\n\n間奏:\n| C | G |';
  const s = parseChordSheet(src);
  assert.equal(setBlockBeats(src, 1, 2), '副歌:\n{beats: 2}\n[C]a\n[G]b\n\n間奏:\n| C | G |');
  const bars = s.lines.findIndex((l) => l.kind === 'bars');
  assert.equal(blockBeats(s, bars), null);
  assert.equal(setBlockBeats(src, bars, 2), src);
  // 段落裡已經有的 {beats} 會重排，但不影響後面的段落
  const mixed = '[C]a\n{beats: 2}\n[G]b\n\n[Am]c';
  assert.equal(beatsOf(mixed), 'C4 G2 Am2');
  assert.equal(beatsOf(setBlockBeats(mixed, 0, 1)), 'C1 G1 Am2');
});

// ───────────── 緊貼在一起的兩個和弦：共用拍數 ─────────────

test('歌詞行裡剛好兩個和弦緊貼在一起：共用一個和弦的拍數，各一半', () => {
  assert.equal(beatsOf('[G7]遠方的鐘聲響起 [C][G/B]\n[Am]可是我[D]'), 'G74 C2 G/B2 Am4 D4');
  // 跟著分段拍數走：2 拍 → 各 1 拍；1 拍 → 各半拍
  assert.equal(beatsOf('{beats: 2}\n[G7]響起[C][G/B]'), 'G72 C1 G/B1');
  assert.equal(beatsOf('{beats: 1}\n[G7]響起[C][G/B]'), 'G71 C0.5 G/B0.5');
  // 和弦接在字前面也一樣（`[C][G]字`）
  assert.equal(beatsOf('一二[C][G]三四'), 'C2 G2');
});

test('不共用：中間有空白或字、三個以上、整行只有和弦、夾著看不懂的和弦、小節行', () => {
  assert.equal(beatsOf('[Gsus4]原地 [G]'), 'Gsus44 G4');
  assert.equal(beatsOf('響起 [C] [G/B]'), 'C4 G/B4');
  assert.equal(beatsOf('響起[C][G][Am]'), 'C4 G4 Am4');
  assert.equal(beatsOf('[C][G][Am][F]'), 'C4 G4 Am4 F4');
  assert.equal(beatsOf('[C][G]'), 'C4 G4');
  assert.equal(beatsOf('響起[C][Xyz][G]'), 'C4 G4');
  assert.equal(beatsOf('響起[Xyz][C][G]'), 'C4 G4');
  assert.equal(beatsOf('| C G |'), 'C2 G2');
});

test('半拍的事件：首尾相接，eventIndexAtBeat 找得到', () => {
  const tl = chordTimeline(parseChordSheet('{beats: 1}\n[G7]響起[C][G/B]\n[Am]a'));
  assert.deepEqual(tl.events.map((e) => [e.startBeat, e.beats]), [[0, 1], [1, 0.5], [1.5, 0.5], [2, 1]]);
  assert.equal(tl.totalBeats, 3);
  assert.equal(eventIndexAtBeat(tl.events, 1.25), 1);
  assert.equal(eventIndexAtBeat(tl.events, 1.5), 2);
  assert.equal(eventIndexAtBeat(tl.events, 1.99), 2);
});

// ───────────── 單一和弦的拍數 [C:2] ─────────────

test('[C:2]：只改那個和弦，蓋過 {beats} 與緊貼共用；寫回、移調都留著', () => {
  const src = '[G]颳風 [Em7]握著\n但偏[C:2]偏 雨漸[D:2]漸 大到[G]不見';
  assert.equal(beatsOf(src), 'G4 Em74 C2 D2 G4');
  const s = parseChordSheet(src);
  assert.equal(serializeChordSheet(s), src);
  assert.equal(serializeChordSheet(transposeSheet(s, 2)), src.replace('[G]颳', '[A]颳').replace('Em7', 'F#m7').replace('C:2', 'D:2').replace('雨漸[D:2]', '雨漸[E:2]').replace('[G]不', '[A]不'));
  assert.equal(beatsOf('{beats: 2}\n[C : 1.5]a[G]b'), 'C1.5 G2');
  assert.equal(beatsOf('響起[C:3][G:1]'), 'C3 G1');
  // 單獨一行是和弦，不是段落標籤；數字不對、前面不是和弦就照舊看不懂
  assert.equal(beatsOf('[C:2]'), 'C2');
  assert.equal(beatsOf('啦[C:0]啦[Xyz:2]啦'), '');
  assert.equal(parseChordSheet('[Verse:2]').lines[0].kind, 'section');
});
