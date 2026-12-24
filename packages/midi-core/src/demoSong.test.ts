import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';
import type { Midi as MidiType } from '@tonejs/midi';
import { DEMO_NAME, demoMidiBytes, demoNotes, demoSong } from './demoSong.ts';
import { DEMO_SONG_KEY, DEMO_TITLE } from './demoSongKey.ts';
import { displayFifths } from './noteNames.ts';
import { hashBytes } from './songKey.ts';

// @tonejs/midi 的 main 是 UMD bundle，ESM 的具名 import 在 Node 拿不到，改用 require
const { Midi } = createRequire(import.meta.url)('@tonejs/midi') as { Midi: typeof MidiType };

describe('demoSong', () => {
  test('示範曲是標準 MIDI，解析回來音數、兩軌、音高、時間與 96 BPM 都對', () => {
    const bytes = demoMidiBytes(Midi);
    assert.equal(bytes[0], 0x4d); // "M"
    const parsed = demoSong(Midi);
    const src = demoNotes();
    assert.equal(parsed.notes.length, src.length);
    assert.equal(parsed.tracks, 2);
    for (let i = 0; i < src.length; i++) {
      assert.equal(parsed.notes[i].pitch, src[i].pitch);
      assert.ok(Math.abs(parsed.notes[i].start - src[i].start) < 0.01);
    }
    assert.equal(Math.round(parsed.timing.tempos[0].bpm), 96);
    assert.equal(DEMO_NAME, '歡樂頌 Ode to Joy（示範）');
  });

  test('調號是 C 大調（不是猜的），移調時跟著移', () => {
    const { timing } = demoSong(Midi);
    assert.equal(timing.keyAssumed, false);
    assert.equal(timing.fifths, 0);
    const guess = () => assert.fail('有調號就不該再猜');
    assert.equal(displayFifths(timing.fifths, 2, guess), 2);
    assert.equal(displayFifths(timing.fifths, -2, guess), -2);
  });

  test('檔案內容不變：雜湊是練習紀錄的 key，變了舊紀錄就對不上', () => {
    assert.equal(hashBytes(demoMidiBytes(Midi)), 'e94b828fdefccd3ca5a69ab3fdbc113f');
  });
});

test('demoSongKey.ts holds the real key and name of the demo', () => {
  assert.equal(DEMO_SONG_KEY, hashBytes(demoMidiBytes(Midi)));
  assert.equal(DEMO_TITLE, DEMO_NAME);
});
