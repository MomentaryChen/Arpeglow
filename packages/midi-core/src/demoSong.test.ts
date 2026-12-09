import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';
import type { Midi as MidiType } from '@tonejs/midi';
import { DEMO_NAME, demoMidiBytes, demoNotes, demoSong } from './demoSong.ts';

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
});
