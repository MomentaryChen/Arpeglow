import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { chordTimeline, parseChordSheet, sheetChords } from './chordSheet';
import { DEMO_CHORD_SONGS, demoChordSong } from './demoChordSongs';

describe('DEMO_CHORD_SONGS', () => {
  test('id 不重複，每首都有標題與看得懂的和弦', () => {
    const ids = DEMO_CHORD_SONGS.map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const song of DEMO_CHORD_SONGS) {
      assert.ok(song.title);
      const sheet = parseChordSheet(song.sheet);
      assert.ok(sheetChords(sheet).length > 0, song.id);
      for (const line of sheet.lines) {
        if (line.kind !== 'lyrics' && line.kind !== 'bars') continue;
        for (const s of line.segments) assert.ok(!s.invalid, `${song.id}: ${s.chord}`);
      }
    }
  });

  test('小星星：C 調，只用 C、F、G，4/4、80 BPM，共 14 小節', () => {
    const song = demoChordSong('twinkle');
    assert.ok(song);
    assert.equal(song.title, '小星星');
    const sheet = parseChordSheet(song.sheet);
    assert.equal(sheet.meta.title, '小星星');
    assert.equal(sheet.meta.key, 'C');
    assert.equal(sheet.meta.tempo, 80);
    assert.deepEqual(sheet.meta.time, { num: 4, den: 4 });
    assert.deepEqual([...new Set(sheetChords(sheet))].sort(), ['C', 'F', 'G']);
    const tl = chordTimeline(sheet);
    assert.equal(tl.totalBeats, 56);
    assert.equal(tl.events[0].chord, 'C');
    assert.equal(tl.events[0].beats, 4);
    assert.equal(tl.events[1].chord, 'G');
    assert.equal(tl.events[1].startBeat, 4);
  });

  test('找不到的 id 回傳 undefined', () => {
    assert.equal(demoChordSong('nope'), undefined);
    assert.equal(demoChordSong(null), undefined);
  });
});
