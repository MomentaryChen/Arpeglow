import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { parseChordSheet, sheetChords } from './chordSheet';
import { DEMO_CHORD_SONGS } from './demoChordSongs';
import {
  beatAt,
  blockBeatChoices,
  capoChoices,
  clampTempo,
  clickAccent,
  clickBeats,
  countInBeats,
  currentEventIndex,
  fretsWithCapo,
  lineLoop,
  nextEvent,
  parseSettings,
  phaseAt,
  prepareSheet,
  reanchor,
  rebeatBlock,
  rebeatChord,
  shapePitches,
  soundingKey,
  strumArrows,
  strumHits,
  strumPattern,
  strumPatterns,
  strumStepAt,
  timeAtBeat,
  wrapBeat,
} from './playAlong.ts';
import { chordBeatsText, countdownText, strumName, transposeText } from './playAlong.messages.ts';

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
    assert.deepEqual(parseSettings(null), {
      countIn: true,
      metronome: true,
      chordSound: true,
      simplify: false,
      patterns: {},
      headphones: false, tolerance: 'normal', micIntroSeen: false,
    });
    assert.deepEqual(parseSettings('{oops'), parseSettings(null));
    assert.deepEqual(parseSettings('[1,2]'), parseSettings(null));
  });

  test('讀得懂的欄位保留，奇怪的刷法 key 丟掉', () => {
    const s = parseSettings(JSON.stringify({ countIn: false, metronome: 'yes', simplify: true, patterns: { '4/4': 'folk', x: 'y', '3/4': 3 } }));
    assert.deepEqual(s, {
      countIn: false,
      metronome: true,
      chordSound: true,
      simplify: true,
      patterns: { '4/4': 'folk' },
      headphones: false, tolerance: 'normal', micIntroSeen: false,
    });
  });

  test('和弦聲：舊的設定（沒有這個欄位）當成開著，關掉的會記得', () => {
    assert.equal(parseSettings(JSON.stringify({ countIn: false })).chordSound, true);
    assert.equal(parseSettings(JSON.stringify({ chordSound: false })).chordSound, false);
    assert.equal(parseSettings(JSON.stringify({ chordSound: 0 })).chordSound, true);
  });

  test('聽我彈：耳機、容許範圍、看過說明；不認得的容許範圍用標準', () => {
    const s = parseSettings(JSON.stringify({ headphones: true, tolerance: 'strict', micIntroSeen: true }));
    assert.equal(s.headphones, true);
    assert.equal(s.tolerance, 'strict');
    assert.equal(s.micIntroSeen, true);
    assert.equal(parseSettings(JSON.stringify({ tolerance: 'super' })).tolerance, 'normal');
  });
});

test('顯示文字', () => {
  assert.equal(countdownText(2), '2 拍後');
  assert.equal(countdownText(1), '下一拍');
  assert.equal(transposeText(0), '原調');
  assert.equal(transposeText(2), '+2');
  assert.equal(transposeText(-3), '−3');
  assert.equal(strumName('folk'), '民謠');
});

describe('和弦聲：哪幾下要刷、什麼時候', () => {
  const folk = strumPattern('folk', 4, 4); // D-DU-UDU，每拍兩格
  const down = strumPattern('down', 4, 4);

  test('每拍一下：預備拍不刷，從 runStart 開始每拍一下下刷', () => {
    const hits = strumHits(-4, 4, 0, 16, null, down, 4);
    assert.deepEqual(
      hits.map((h) => [h.raw, h.beat, h.dir]),
      [
        [0, 0, 'down'],
        [1, 1, 'down'],
        [2, 2, 'down'],
        [3, 3, 'down'],
      ],
    );
  });

  test('民謠刷法：照格子刷，空格不刷，上刷落在半拍', () => {
    const hits = strumHits(0, 4, 0, 16, null, folk, 4);
    assert.deepEqual(
      hits.map((h) => [h.raw, h.dir]),
      [
        [0, 'down'],
        [1, 'down'],
        [1.5, 'up'],
        [2.5, 'up'],
        [3, 'down'],
        [3.5, 'up'],
      ],
    );
  });

  test('六八拍：每 1/8 一格，看歌曲拍在小節裡的位置', () => {
    const six = strumPattern('six', 6, 8); // DDUDDU
    assert.deepEqual(
      strumHits(0, 6, 0, 12, null, six, 6).map((h) => h.dir),
      ['down', 'down', 'up', 'down', 'down', 'up'],
    );
    const two = strumPattern('two', 6, 8); // D--D--
    assert.deepEqual(strumHits(0, 12, 0, 12, null, two, 6).map((h) => h.raw), [0, 3, 6, 9]);
  });

  test('沒有重複段落：歌曲結束之後不刷', () => {
    const hits = strumHits(10, 20, 0, 12, null, down, 4);
    assert.deepEqual(hits.map((h) => h.raw), [10, 11]);
  });

  test('重複段落：超過結尾折回開頭，歌曲拍跟著折回', () => {
    const loop = { start: 4, end: 8, line: 1 };
    const hits = strumHits(6, 11, 4, 16, loop, down, 4);
    assert.deepEqual(
      hits.map((h) => [h.raw, h.beat]),
      [
        [6, 6],
        [7, 7],
        [8, 4],
        [9, 5],
        [10, 6],
      ],
    );
  });

  test('從中間的拍開始（例如點了一行）：沒到 runStart 不刷', () => {
    const hits = strumHits(4, 10, 8, 16, null, down, 4);
    assert.deepEqual(hits.map((h) => h.raw), [8, 9]);
  });

  test('一小段一小段往前問（像 25 ms 的計時器），結果跟一次問完一樣：不重複、不漏', () => {
    for (const [pattern, bpb, loop] of [
      [folk, 4, null],
      [folk, 4, { start: 4, end: 12, line: 0 }],
      [strumPattern('six', 6, 8), 6, null],
      [strumPattern('eighths', 4, 4), 4, { start: 0, end: 8, line: 0 }],
    ] as const) {
      const whole = strumHits(-4, 30, 0, 24, loop, pattern, bpb);
      const pieces: typeof whole = [];
      // 120 BPM、每 25 ms 問一次 = 每次 0.05 拍；故意用不整齊的步距
      let from = -4;
      for (let to = -4 + 0.0517; from < 30; to += 0.0517) {
        const end = Math.min(30, to);
        pieces.push(...strumHits(from, end, 0, 24, loop, pattern, bpb));
        from = end;
      }
      assert.deepEqual(pieces, whole);
    }
  });

  test('移調夾：按的格數加上去，不彈的弦不動；音高 = 空弦 + 格數', () => {
    assert.deepEqual(fretsWithCapo(['x', 3, 2, 0, 1, 0], 2), ['x', 5, 4, 2, 3, 2]);
    assert.deepEqual(shapePitches([40, 45, 50, 55, 59, 64], ['x', 3, 2, 0, 1, 0]), [48, 52, 55, 60, 64]);
  });
});

test('prepareSheet：移調、簡化之後，緊貼在一起的兩個和弦還是共用一小節（簡化會拿掉低音）', () => {
  const base = parseChordSheet('[G7]遠方的鐘聲響起 [C][G/B]\n[Am7]可是我[D]');
  const view = prepareSheet(base, { transpose: 2, capo: 0, simplify: true });
  assert.deepEqual(view.timeline.events.map((e) => [e.chord, e.beats]), [['A', 4], ['D', 2], ['A', 2], ['Bm', 4], ['E', 4]]);
});

describe('這一段每個和弦幾拍', () => {
  test('選項：4/4 是 8、4、2、1 拍；3/4 沒有半小節', () => {
    assert.deepEqual(blockBeatChoices(4, 4), [8, 4, 2, 1]);
    assert.deepEqual(blockBeatChoices(3, 3), [6, 3, 1]);
  });
  test('目前的值不在選項裡也列出來；只有小節線（null）就不加', () => {
    assert.deepEqual(blockBeatChoices(4, 3), [8, 4, 3, 2, 1]);
    assert.deepEqual(blockBeatChoices(4, null), [8, 4, 2, 1]);
  });
  test('選項說明', () => {
    assert.equal(chordBeatsText(4, 4), '4 拍（一小節）');
    assert.equal(chordBeatsText(8, 4), '8 拍（兩小節）');
    assert.equal(chordBeatsText(2, 4), '2 拍（半小節）');
    assert.equal(chordBeatsText(1, 4), '1 拍');
    assert.equal(chordBeatsText(1, 3), '1 拍');
  });

  const text = '[Verse]\n[C]一 [G]二\n[Am]三 [F]四\n\n[Chorus]\n[C]五 [G]六\n\n| C G | Am F |';
  test('改第一段：跳回同一行的開頭', () => {
    const r = rebeatBlock(text, 2, 2);
    assert.ok(r);
    assert.equal(r.text, '[Verse]\n{beats: 2}\n[C]一 [G]二\n[Am]三 [F]四\n\n[Chorus]\n{beats: 4}\n[C]五 [G]六\n\n| C G | Am F |');
    // 第二行在新的時間軸從第 4 拍開始：前一行兩個和弦各 2 拍
    assert.equal(r.seekBeat, 4);
  });
  test('插入 {beats} 行：行號往後移；拿掉：往前移，都跳回同一行的開頭', () => {
    const two = rebeatBlock(text, 5, 2);
    assert.ok(two);
    // 副歌的歌詞行從第 5 行變第 6 行（上面多了 {beats: 2}）
    const lines = parseChordSheet(two.text).lines;
    assert.equal(lines[5].kind, 'beats');
    assert.equal(lines[6].kind, 'lyrics');
    assert.equal(two.seekBeat, 16);
    // 改回 4 拍，那行 {beats} 拿掉，副歌回到第 5 行
    const back = rebeatBlock(two.text, 6, 4);
    assert.ok(back);
    assert.equal(back.text, text);
    assert.equal(back.seekBeat, 16);
  });
  test('拍數一樣、或那一段只有小節線：null', () => {
    assert.equal(rebeatBlock(text, 1, 4), null);
    assert.equal(rebeatBlock(text, 7, 2), null);
  });
});

test('rebeatChord：只改一個和弦，跳回那一行開頭；改回原本的拍數就拿掉標記', () => {
  const text = '{key: G}\r\n[G]颳風[Em7]握著\r\n但偏[C]偏 雨漸[D]漸 大到[G]不見\r\n| C G |';
  const a = rebeatChord(text, 1, 1, 2);
  assert.ok(a);
  assert.equal(a.text, text.replace('[C]偏', '[C:2]偏'));
  assert.equal(a.seekBeat, 8);
  assert.equal(rebeatChord(a.text, 1, 1, 2), null);
  assert.equal(rebeatChord(a.text, 1, 1, 4)?.text, text);
  assert.equal(rebeatChord(text, 1, 1, 4), null);
  assert.equal(rebeatChord(text, 1, 0, 2), null);
  assert.equal(rebeatChord(text, 2, 0, 1), null);
  // 緊貼的兩個和弦本來就是各一半
  assert.equal(rebeatChord('響起[C:3][G]', 0, 1, 2)?.text, '響起[C][G]');
});
