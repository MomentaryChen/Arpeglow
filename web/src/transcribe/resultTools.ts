/**
 * 有轉譜結果之後才用得到的東西：試聽播放器（譜、瀑布、鍵盤、TAB）與寫 MIDI 檔（@tonejs/midi）。
 * TranscribePage 在開始轉譜時才用 import() 載入，選音檔的畫面不用下載。
 */
import { Midi } from '@tonejs/midi';
import { encodeMidi, planMidi, type MidiExportOptions } from '@arpeglow/midi-core/midiExport';
import type { Note } from '@arpeglow/midi-core/note';

export { ListenPlayer } from './ListenPlayer';

/** 產生鋼琴 MIDI 檔：寫入速度、分左右手兩軌、可選擇量化（規則見 midiExport.ts） */
export function toMidiFile(notes: Note[], name: string, opts: MidiExportOptions = { bpm: 120 }): Blob {
  return new Blob([encodeMidi(planMidi(notes, opts), name, Midi)], { type: 'audio/midi' });
}
