import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { demoNotes } from '@arpeglow/midi-core/demoSong';
import { pickScoreLayout, scoreHeight, scoreWidth, SONG_BARS } from './scoreLayout.ts';

const name = (l: { barsPerLine: number; lines: number }) => `${l.barsPerLine}x${l.lines}`;

describe('layout of the score on the piano home page', () => {
  test('SONG_BARS is the length of the demo song', () => {
    const end = Math.max(...demoNotes().map((n) => n.start + n.duration));
    assert.equal(Math.ceil(end / (60 / 96) / 4), SONG_BARS);
  });

  test('a tall window gets more and larger systems, a short one keeps two', () => {
    assert.equal(name(pickScoreLayout(false, 524, 767)), '2x3'); // 820x1106
    assert.equal(name(pickScoreLayout(false, 524, 647)), '3x3'); // 同一台，第一次來（上面多一列選樂器）
    assert.equal(name(pickScoreLayout(false, 1016, 542)), '4x2'); // 1440x900
    assert.equal(name(pickScoreLayout(true, 311, 359)), '2x2'); // 375x812
    assert.equal(name(pickScoreLayout(true, 311, 600)), '2x4');
    assert.equal(name(pickScoreLayout(false, 0, 0)), '4x2');
  });

  test('no layout has a system without notes, and anything taller than the default fits', () => {
    for (const narrow of [true, false])
      for (let width = 250; width <= 1100; width += 50)
        for (let room = 0; room <= 1400; room += 50) {
          const l = pickScoreLayout(narrow, width, room);
          assert.ok(l.barsPerLine * (l.lines - 1) < SONG_BARS);
          if (l.lines > 2) assert.ok((scoreHeight(l.lines) * width) / scoreWidth(l.barsPerLine) <= room + 15);
        }
  });
});
