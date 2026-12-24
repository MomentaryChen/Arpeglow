import { quantizeNote } from '@arpeglow/midi-core/score';
import { beatToSec, gridTiming } from '@arpeglow/midi-core/timing';
import type { Note } from './engine';

/**
 * 轉譜頁試聽要播的音：跟下載、存檔的 MIDI（midiExport.ts 的 planMidi）同一套時間。
 * 沒有對齊節拍就是原本的音；有的話每個音搬到檔案裡的位置，換回錄音的秒數，才能跟原音疊在一起聽。
 * 順序與個數不變（量化不會改變先後），卷簾上點的第幾個音就是 notes 的第幾個。
 */
export function playedNotes(notes: Note[], opts: { bpm: number; phase: number; quantize: boolean }): Note[] {
  if (!opts.quantize) return notes;
  const grid = gridTiming(opts.bpm, opts.phase);
  const sec = (q: number) => Math.max(0, beatToSec(grid, q / 4));
  return notes.map((n) => {
    const q = quantizeNote(n, grid);
    const start = sec(q.start);
    return { ...n, start, duration: sec(q.end) - start };
  });
}
