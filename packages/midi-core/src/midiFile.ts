import type { Midi as MidiType } from '@tonejs/midi';
import * as ToneMidi from '@tonejs/midi';
import type { Note } from './note';
import { applySustain, type PedalEvent } from './recording';
import { timingFromMidi, type Timing } from './timing';

/**
 * @tonejs/midi 的 main 是 UMD bundle。Vite / Metro 的 namespace 上有具名的 Midi；
 * Node ESM 只給 default（Midi 在 default 裡面）。兩種都接，這個檔案才能同時給瀏覽器、App 與 Node 測試用。
 */
const Midi: typeof MidiType = (() => {
  const ns = ToneMidi as unknown as { Midi?: typeof MidiType; default?: { Midi?: typeof MidiType } };
  const ctor = ns.Midi ?? ns.default?.Midi;
  if (!ctor) throw new Error('無法載入 MIDI 解析器');
  return ctor;
})();

/** 一般鋼琴 MIDI 都在幾十 KB 以內，5 MB 已經很寬鬆 */
export const MAX_MIDI_BYTES = 5 * 1024 * 1024;
/** 最後一個音放開後多留一點，讓餘音播完 */
const TAIL_SEC = 1;

export interface ParsedMidi {
  /** 依開始時間排序 */
  notes: Note[];
  duration: number;
  /** 有音符的軌數（不含鼓組） */
  tracks: number;
  /** 略過的鼓組音符數 */
  drumNotes: number;
  /** 速度、拍號、調號（印全譜用） */
  timing: Timing;
  /** 延音踏板（CC64）原始事件，非鼓軌依時間合併。notes 的音長已用 applySustain 算進踏板 */
  pedal: PedalEvent[];
}

/** 讀取使用者上傳的 MIDI，同時回傳原始內容（存進「我的曲子」用）。全部在瀏覽器裡處理 */
// 參數只要求 File 用到的兩個成員，這個套件不依賴 DOM（瀏覽器的 File / Blob 直接傳進來即可）
export async function readMidiFile(file: { size: number; arrayBuffer(): Promise<ArrayBuffer> }): Promise<{ parsed: ParsedMidi; bytes: Uint8Array }> {
  if (file.size > MAX_MIDI_BYTES) throw new Error(`檔案太大（上限 ${MAX_MIDI_BYTES / 1024 / 1024} MB）`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { parsed: parseMidiBytes(bytes), bytes };
}

/** @tonejs/midi 的 CC value 是 0–1。轉成 0–127 後，≥ 64 視為踩下（和 midiDevice.parseMidiMessage 相同） */
function pedalFromTrack(track: MidiType['tracks'][number]): PedalEvent[] {
  const changes = track.controlChanges[64] ?? [];
  const out: PedalEvent[] = [];
  for (const cc of changes) {
    const value = Math.max(0, Math.min(127, Math.round(cc.value * 127)));
    out.push({ time: cc.time, down: value >= 64, value });
  }
  return out;
}

/** 解析 MIDI 內容：合併所有軌，略過鼓組（第 10 聲道），並把延音踏板（CC64）算進音長。開檔與從「我的曲子」開啟共用，不改原始位元組 */
export function parseMidiBytes(bytes: Uint8Array): ParsedMidi {
  if (bytes.length > MAX_MIDI_BYTES) throw new Error(`檔案太大（上限 ${MAX_MIDI_BYTES / 1024 / 1024} MB）`);
  let midi: MidiType;
  try {
    midi = new Midi(bytes);
  } catch {
    throw new Error('無法讀取這個檔案，請確認是標準 MIDI 檔（.mid / .midi）');
  }

  const notes: Note[] = [];
  const pedal: PedalEvent[] = [];
  let tracks = 0;
  let drumNotes = 0;
  for (const t of midi.tracks) {
    if (t.instrument.percussion || t.channel === 9) {
      drumNotes += t.notes.length;
      continue;
    }
    if (t.notes.length > 0) tracks++;
    for (const n of t.notes) {
      notes.push({ pitch: n.midi, start: n.time, duration: Math.max(0.03, n.duration), velocity: n.velocity });
    }
    pedal.push(...pedalFromTrack(t));
  }
  if (notes.length === 0) throw new Error(drumNotes > 0 ? '這個 MIDI 只有鼓組，沒有可以用鋼琴播的音符' : '這個 MIDI 沒有任何音符');
  notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
  pedal.sort((a, b) => a.time - b.time);

  // 站內播放器不送 CC64，預覽、樂譜、瀑布、練習都看延長後的音長。檔案位元組保持原樣，下次開啟會再算一次。
  const sustained = applySustain(notes, pedal);
  let end = 0;
  for (const n of sustained) end = Math.max(end, n.start + n.duration);
  return { notes: sustained, duration: end + TAIL_SEC, tracks, drumNotes, timing: timingFromMidi(midi), pedal };
}
