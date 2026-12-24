import assert from 'node:assert/strict';
import test from 'node:test';
import { parseChordSheet, chordTimeline } from '@arpeglow/midi-core/chordSheet';
import { barAt, chordParts, chordRun, displayBeat, eventRun, fitBlock, guitarLayout, lyricParts, runProgress, scoreLineHeight, ukuleleLayout, wholeBars, type Box } from './stageFit';

/** 中文一個字 1em，英文 0.55em */
const measure = (t: string) => [...t].reduce((s, c) => s + (c.charCodeAt(0) > 0x2e80 ? 1 : 0.55), 0);
const events = (text: string) => chordTimeline(parseChordSheet(text)).events;
const opts = { inkEm: 0.95, leadEm: 1.1 };

test('歌詞切塊：中文逐字、英文逐詞、標點不放在行首', () => {
  assert.deepEqual(lyricParts('一閃，亮'), ['一', '閃，', '亮']);
  assert.deepEqual(lyricParts(' twinkle little  star! '), ['twinkle ', 'little ', 'star!']);
  assert.deepEqual(lyricParts('我 love 你'), ['我 ', 'love ', '你']);
  assert.deepEqual(lyricParts('   '), []);
  assert.deepEqual(chordParts('C#m7b5/G#'), ['C#m7b5', '/G#']);
  assert.deepEqual(chordParts('Am7'), ['Am7']);
});

test('字放得進框：短的填滿高度，長的換行或縮小，一個字也不會少', () => {
  for (const text of ['天上', '天', 'C#m7b5/G#', '你問我愛你有多深我愛你有幾分你去想一想', 'supercalifragilisticexpialidocious', 'how I wonder what you are up above the world']) {
    for (const [w, h] of [[800, 360], [240, 300], [240, 90]]) {
      const parts = text.includes('/') ? chordParts(text) : lyricParts(text);
      const f = fitBlock(parts, w, h, measure, opts);
      assert.ok(f.size > 0, `${text} ${w}x${h}`);
      assert.ok(Math.max(...f.lines.map(measure)) * f.size <= w + 0.5, `${text} 太寬`);
      assert.ok(((f.lines.length - 1) * opts.leadEm + opts.inkEm) * f.size <= h + 0.5, `${text} 太高`);
      assert.equal(f.lines.join('').replace(/\s/g, ''), text.replace(/\s/g, ''));
    }
  }
  assert.equal(fitBlock(['天'], 1000, 100, measure, opts).size, 100 / 0.95);
  assert.equal(fitBlock(['天'], 1000, 100, measure, { ...opts, max: 40 }).size, 40);
});

test('同一個和弦連著時，邊界走到真的換和弦', () => {
  const ev = events('{beats: 2}\n[C]一閃[C]一閃[F]亮晶[C]晶');
  assert.deepEqual(chordRun(ev, 0, null), { from: 0, to: 4, next: 2 });
  assert.deepEqual(chordRun(ev, 1, null), { from: 0, to: 4, next: 2 });
  assert.deepEqual(eventRun(ev, 0, null), { from: 0, to: 2, next: 1 });
  assert.deepEqual(chordRun(ev, 3, null), { from: 6, to: 8, next: null });
  assert.equal(runProgress(chordRun(ev, 1, null), 3), 0.75);
  // 只有一個和弦
  assert.equal(chordRun(events('[C]啦[C]啦'), 0, null).next, null);
});

test('重複段落：到結尾就接回段落開頭', () => {
  const ev = events('{beats: 2}\n[C]一閃[C]一閃[F]亮晶[C]晶');
  const loop = { start: 4, end: 8, line: 0 };
  assert.deepEqual(chordRun(ev, 3, loop), { from: 6, to: 8, next: 2 });
  assert.deepEqual(eventRun(ev, 3, loop), { from: 6, to: 8, next: 2 });
  assert.deepEqual(chordRun(ev, 1, { start: 2, end: 4, line: 0 }), { from: 2, to: 4, next: 1 });
});

test('畫面的拍子：整數拍；和弦從半拍開始時用它的開頭', () => {
  const ev = events('{time: 3/4}\n[C]天[G][Am]地');
  assert.deepEqual(ev.map((e) => e.startBeat), [0, 3, 4.5]);
  assert.equal(displayBeat(ev, 1, 4.4), 4);
  assert.equal(displayBeat(ev, 2, 4.6), 4.5);
  assert.equal(displayBeat(ev, 2, 5.2), 5);
});

test('小節與補滿整小節的重複段落', () => {
  assert.equal(barAt(7.99, 4), 1);
  assert.equal(barAt(8, 4), 2);
  assert.deepEqual(wholeBars(6, 10, 4, 100, 3), { start: 4, end: 12, line: 3 });
  assert.deepEqual(wholeBars(8, 12, 4, 10, 3), { start: 8, end: 10, line: 3 });
});

test('五種畫面大小：每一塊都在舞台裡；吉他的下一個在右邊（直的在下面），烏克麗麗一律在下面', () => {
  for (const [W, screen, bar] of [[1440, 900, 76], [1180, 746, 76], [820, 1106, 76], [375, 812, 124], [844, 390, 60]]) {
    const all = screen - bar;
    const H = all - scoreLineHeight(all, W);
    const inside = (o: object, name: string) => {
      for (const [k, b] of Object.entries(o)) {
        if (typeof b !== 'object') continue;
        const { x, y, w, h } = b as Box;
        assert.ok(w > 0 && h > 0 && x >= -0.5 && y >= -0.5 && x + w <= W + 0.5 && y + h <= H + 0.5, `${name} ${W} ${k} ${JSON.stringify(b)}`);
      }
    };
    const g = guitarLayout(W, H);
    const u = ukuleleLayout(W, H);
    inside(g, 'guitar');
    inside(u, 'ukulele');
    if (W > H) assert.ok(g.nextName.x > g.neck.x + g.neck.w);
    else assert.ok(g.nextName.y > g.name.y + g.name.h);
    assert.ok(u.nextLyric.y > u.glyph.y + u.glyph.h);
    assert.ok(u.dockNeck.x > u.glyph.x + u.glyph.w);
  }
});
