import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { parseChordSheet, sheetChords } from '@arpeglow/midi-core/chordSheet';
import { DEMO_CHORD_SONGS } from '@arpeglow/midi-core/demoChordSongs';
import {
  beatAt,
  capoChoices,
  clampTempo,
  clickAccent,
  clickBeats,
  countdownText,
  countInBeats,
  currentEventIndex,
  lineLoop,
  nextEvent,
  parseSettings,
  phaseAt,
  prepareSheet,
  reanchor,
  soundingKey,
  strumArrows,
  strumPattern,
  strumPatterns,
  strumStepAt,
  timeAtBeat,
  transposeText,
  wrapBeat,
} from './playAlong.ts';

const twinkle = parseChordSheet(DEMO_CHORD_SONGS[0].sheet);
const plain = { transpose: 0, capo: 0, simplify: false };

describe('prepareSheet', () => {
  test('沒動設定：照原譜', () => {
    const v = prepareSheet(twinkle, plain);
    assert.equal(v.sheet, twinkle);
    assert.equal(v.timeline.totalBeats, 56);
    assert.deepEqual(v.invalid, []);
  });

  test('移調 +2：C → D、F → G、G → A', () => {
    const v = prepareSheet(twinkle, { ...plain, transpose: 2 });
    assert.deepEqual([...new Set(sheetChords(v.sheet))].sort(), ['A', 'D', 'G']);
  });

  test('原曲 Bb、夾 3：按 G 調的和弦', () => {
    const base = parseChordSheet('{key: Bb}\n| Bb | Eb | F |');
    const v = prepareSheet(base, { ...plain, capo: 3 });
    assert.deepEqual(sheetChords(v.sheet), ['G', 'C', 'D']);
  });

  test('譜上寫了 {capo: 2}：預設夾 2 就照原譜；不夾就換成實際音高', () => {
    const base = parseChordSheet('{capo: 2}\n| G | C |');
    assert.deepEqual(sheetChords(prepareSheet(base, { ...plain, capo: 2 }).sheet), ['G', 'C']);
    assert.deepEqual(sheetChords(prepareSheet(base, plain).sheet), ['A', 'D']);
  });

  test('簡化：Cmaj7 → C、Am7 → Am、D/F# → D', () => {
    const base = parseChordSheet('| Cmaj7 | Am7 | D/F# |');
    assert.deepEqual(sheetChords(prepareSheet(base, { ...plain, simplify: true }).sheet), ['C', 'Am', 'D']);
  });

  test('看不懂的和弦列出來，時間軸跳過', () => {
    const base = parseChordSheet('[C]一閃[Xyz]一閃[N.C.]亮[G]晶');
    const v = prepareSheet(base, plain);
    assert.deepEqual(v.invalid, ['Xyz', 'N.C.']);
    assert.deepEqual(
      v.timeline.events.map((e) => e.chord),
      ['C', 'G'],
    );
  });
});

describe('capoChoices / soundingKey', () => {
  test('Bb 調的歌，建議裡有夾 3 按 G', () => {
    const base = parseChordSheet('{key: Bb}\n| Bb | Eb | F | Bb |');
    assert.equal(soundingKey(base, 0), 'Bb');
    const choices = capoChoices(base, 0, false, 'guitar');
    assert.equal(choices.length, 10);
    assert.equal(choices[3].shapeKey, 'G');
    assert.ok(choices.some((c) => c.rank === 1));
    assert.ok(choices[3].rank !== null);
  });

  test('沒有和弦：沒有調、沒有建議', () => {
    const base = parseChordSheet('只有歌詞');
    assert.equal(soundingKey(base, 0), null);
    assert.ok(capoChoices(base, 0, false, 'ukulele').every((c) => c.shapeKey === null && c.rank === null));
  });
});

describe('時鐘', () => {
  test('beatAt / timeAtBeat 互為反函數；80 BPM 一拍 0.75 秒', () => {
    const a = { time: 10, beat: -4, bpm: 80 };
    assert.equal(beatAt(a, 10.75), -3);
    assert.equal(timeAtBeat(a, 0), 13);
  });

  test('換速度：拍子接續，之後走得比較快', () => {
    const a = { time: 0, beat: 0, bpm: 60 };
    const b = reanchor(a, 2, 120);
    assert.equal(b.beat, 2);
    assert.equal(beatAt(b, 3), 4);
  });

  test('預備拍：raw 在 runStart 之前，倒數 4、3、2、1', () => {
    assert.deepEqual(phaseAt(-4, 0, 56, null), { kind: 'countIn', left: 4 });
    assert.deepEqual(phaseAt(-3.5, 0, 56, null), { kind: 'countIn', left: 4 });
    assert.deepEqual(phaseAt(-0.2, 0, 56, null), { kind: 'countIn', left: 1 });
    assert.deepEqual(phaseAt(0, 0, 56, null), { kind: 'play', beat: 0 });
    assert.deepEqual(phaseAt(56, 0, 56, null), { kind: 'end' });
  });

  test('重複段落：超過結尾折回開頭，不會結束', () => {
    const loop = { start: 8, end: 16, line: 3 };
    assert.equal(wrapBeat(15.5, loop), 15.5);
    assert.equal(wrapBeat(16, loop), 8);
    assert.equal(wrapBeat(25, loop), 9);
    assert.deepEqual(phaseAt(80, 8, 56, loop), { kind: 'play', beat: 8 });
  });

  test('預備拍數：4/4 四拍、3/4 三拍、2/4 兩小節', () => {
    assert.equal(countInBeats(4), 4);
    assert.equal(countInBeats(3), 3);
    assert.equal(countInBeats(2), 4);
    assert.equal(countInBeats(6), 6);
  });

  test('節拍器重音：預備第一下與每小節第一拍', () => {
    assert.equal(clickAccent(-4, 0, 4, 4, null), true);
    assert.equal(clickAccent(-3, 0, 4, 4, null), false);
    assert.equal(clickAccent(0, 0, 4, 4, null), true);
    assert.equal(clickAccent(5, 0, 4, 4, null), false);
    assert.equal(clickAccent(8, 0, 4, 4, null), true);
    // 從第 2 拍開始的預備拍：數 4 拍，第一下重音
    assert.equal(clickAccent(-2, 2, 4, 4, null), true);
    // 重複段落折回時，段落開頭（第 8 拍）是重音
    assert.equal(clickAccent(16, 0, 4, 4, { start: 8, end: 16, line: 0 }), true);
  });

  test('clickBeats：區間裡的整數拍', () => {
    assert.deepEqual(clickBeats(-0.5, 2), [0, 1]);
    assert.deepEqual(clickBeats(1, 1.5), [1]);
    assert.deepEqual(clickBeats(1.2, 1.9), []);
  });

  test('clampTempo', () => {
    assert.equal(clampTempo(10), 30);
    assert.equal(clampTempo(500), 240);
    assert.equal(clampTempo(Number.NaN), 80);
    assert.equal(clampTempo(92.4), 92);
  });
});

describe('目前與下一個和弦', () => {
  const tl = prepareSheet(twinkle, plain).timeline;
  test('拍子對到和弦，倒數拍數無條件進位', () => {
    assert.equal(currentEventIndex(tl.events, 0), 0);
    assert.deepEqual(nextEvent(tl.events, 0, 0, null), { index: 1, beats: 4 });
    assert.deepEqual(nextEvent(tl.events, 0, 2.3, null), { index: 1, beats: 2 });
    assert.deepEqual(nextEvent(tl.events, 0, 3.9, null), { index: 1, beats: 1 });
    assert.equal(currentEventIndex(tl.events, 4), 1);
    assert.equal(tl.events[1].chord, 'G');
  });

  test('最後一個和弦沒有下一個', () => {
    const last = tl.events.length - 1;
    assert.equal(currentEventIndex(tl.events, 55), last);
    assert.equal(nextEvent(tl.events, last, 55, null), null);
  });

  test('空隙（開頭空小節、整小節看不懂）用前一個或第一個', () => {
    const t = prepareSheet(parseChordSheet('| | C | Xyz | G |'), plain).timeline;
    // 第一小節空白：時間軸從 C 開始在第 4 拍
    assert.equal(t.events[0].startBeat, 4);
    assert.equal(currentEventIndex(t.events, 1), 0);
    assert.equal(currentEventIndex([], 1), -1);
  });

  test('分數拍：| C F G | 每個 4/3 拍，倒數進位', () => {
    const t = prepareSheet(parseChordSheet('| C F G |'), plain).timeline;
    assert.deepEqual(nextEvent(t.events, 0, 0, null), { index: 1, beats: 2 });
    assert.deepEqual(nextEvent(t.events, 0, 0.5, null), { index: 1, beats: 1 });
  });

  test('重複一行：最後一個和弦的下一個是這行開頭', () => {
    // 前奏 | C | G C | 是 0–2，第一行歌詞從 3 開始（第 8 拍）
    const loop = lineLoop(tl.events, tl.events[3].line)!;
    assert.equal(loop.start, 8);
    assert.equal(loop.end, 16);
    const lastInLine = currentEventIndex(tl.events, 15);
    assert.equal(lastInLine, 6);
    assert.deepEqual(nextEvent(tl.events, lastInLine, 15, loop), { index: 3, beats: 1 });
    assert.equal(lineLoop(tl.events, 0), null);
  });
});

describe('刷法', () => {
  test('每個拍號都有刷法；格子數 = 拍數 × 每拍格數', () => {
    for (const [num, den] of [
      [4, 4],
      [3, 4],
      [2, 4],
      [6, 8],
      [5, 4],
      [7, 8],
    ]) {
      const list = strumPatterns(num, den);
      assert.ok(list.length > 0);
      for (const pat of list) assert.equal(pat.steps.length, num * pat.perBeat, `${num}/${den} ${pat.id}`);
    }
  });

  test('民謠刷法的格子跟著拍子走', () => {
    const folk = strumPattern('folk', 4, 4);
    assert.equal(strumArrows(folk), '↓· ↓↑ ·↑ ↓↑');
    assert.equal(strumStepAt(folk, 0, 4), 0);
    assert.equal(strumStepAt(folk, 0.49, 4), 0);
    assert.equal(strumStepAt(folk, 0.5, 4), 1);
    assert.equal(strumStepAt(folk, 3.75, 4), 7);
    assert.equal(strumStepAt(folk, 4, 4), 0);
    assert.equal(strumStepAt(folk, 13.5, 4), 3);
  });

  test('不認得的 id 用第一個', () => {
    assert.equal(strumPattern('nope', 3, 4).id, 'down');
  });
});

describe('設定', () => {
  test('沒有或壞掉的值用預設', () => {
    assert.deepEqual(parseSettings(null), { countIn: true, metronome: true, simplify: false, patterns: {} });
    assert.deepEqual(parseSettings('{oops'), parseSettings(null));
    assert.deepEqual(parseSettings('[1,2]'), parseSettings(null));
  });

  test('讀得懂的欄位保留，奇怪的刷法 key 丟掉', () => {
    const s = parseSettings(JSON.stringify({ countIn: false, metronome: 'yes', simplify: true, patterns: { '4/4': 'folk', x: 'y', '3/4': 3 } }));
    assert.deepEqual(s, { countIn: false, metronome: true, simplify: true, patterns: { '4/4': 'folk' } });
  });
});

test('顯示文字', () => {
  assert.equal(countdownText(2), '2 拍後');
  assert.equal(countdownText(1), '下一拍');
  assert.equal(transposeText(0), '原調');
  assert.equal(transposeText(2), '+2');
  assert.equal(transposeText(-3), '−3');
});
