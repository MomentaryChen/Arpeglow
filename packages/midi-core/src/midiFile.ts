import type { Midi as MidiType } from '@tonejs/midi';
import * as ToneMidi from '@tonejs/midi';
import { getMessages } from './i18n';
import { midiFileMessages } from './midiFile.messages';
import type { Note } from './note';
import { applySustain, type PedalEvent } from './recording';
import { timingFromMidi, type Timing } from './timing';
import { handsFromTracks } from './trackHands';

/**
 * @tonejs/midi 的 main 是 UMD bundle。Vite / Metro 的 namespace 上有具名的 Midi；
 * Node ESM 只給 default（Midi 在 default 裡面）。兩種都接，這個檔案才能同時給瀏覽器、App 與 Node 測試用。
 */
const Midi: typeof MidiType = (() => {
  const ns = ToneMidi as unknown as { Midi?: typeof MidiType; default?: { Midi?: typeof MidiType } };
  const ctor = ns.Midi ?? ns.default?.Midi;
  if (!ctor) throw new Error('MIDI parser not found');
  return ctor;
})();

/** 一般鋼琴 MIDI 都在幾十 KB 以內，5 MB 已經很寬鬆 */
export const MAX_MIDI_BYTES = 5 * 1024 * 1024;

export type MidiFileProblem = 'tooLarge' | 'unreadable' | 'drumsOnly' | 'empty';

/** 讀不了 MIDI 檔的原因（目前的語言）。畫面上存 code，顯示時才呼叫，換語言才會跟著變 */
export function midiFileErrorText(code: MidiFileProblem): string {
  const t = getMessages(midiFileMessages);
  return code === 'tooLarge' ? t.tooLarge(MAX_MIDI_BYTES / 1024 / 1024) : t[code];
}

/** 不能用的 MIDI 檔。message 是發生當下那個語言的說明 */
export class MidiFileError extends Error {
  readonly code: MidiFileProblem;
  constructor(code: MidiFileProblem) {
    super(midiFileErrorText(code));
    this.name = 'MidiFileError';
    this.code = code;
  }
}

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
  /**
   * 非鼓軌裡音符最多的 GM 音色（0–127，0 是鋼琴，24–31 是吉他）。
   * parseMidiBytes 一定會給；自己組出來的曲子（例如錄音）可以不給。
   */
  program?: number;
  /** 從音色猜的原曲樂器：非鼓軌的音符過半用吉他音色（GM 24–31）就是 'guitar'，其他是 null */
  sourceInstrument?: 'guitar' | null;
}

/** GM 音色 24–31：尼龍弦、鋼弦、爵士、清音、悶音、破音、失真吉他與泛音 */
export function isGuitarProgram(program: number): boolean {
  return program >= 24 && program <= 31;
}

/** 依各音色的音符數猜原曲樂器：吉他音色的音符過半才算吉他譜 */
export function guessSourceInstrument(notesByProgram: ReadonlyMap<number, number>): { program: number; sourceInstrument: 'guitar' | null } {
  let total = 0;
  let guitar = 0;
  let program = 0;
  let most = -1;
  for (const [p, count] of notesByProgram) {
    total += count;
    if (isGuitarProgram(p)) guitar += count;
    if (count > most || (count === most && p < program)) {
      most = count;
      program = p;
    }
  }
  return { program, sourceInstrument: total > 0 && guitar * 2 > total ? 'guitar' : null };
}

/** 讀取使用者上傳的 MIDI，同時回傳原始內容（存進「我的曲子」用）。全部在瀏覽器裡處理 */
// 參數只要求 File 用到的兩個成員，這個套件不依賴 DOM（瀏覽器的 File / Blob 直接傳進來即可）
export async function readMidiFile(file: { size: number; arrayBuffer(): Promise<ArrayBuffer> }): Promise<{ parsed: ParsedMidi; bytes: Uint8Array }> {
  if (file.size > MAX_MIDI_BYTES) throw new MidiFileError('tooLarge');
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

/** 解析 MIDI 內容：合併所有軌（分軌看得出左右手就記在 note.hand，規則見 trackHands.ts），略過鼓組（第 10 聲道），並把延音踏板（CC64）算進音長。開檔與從「我的曲子」開啟共用，不改原始位元組 */
export function parseMidiBytes(bytes: Uint8Array): ParsedMidi {
  if (bytes.length > MAX_MIDI_BYTES) throw new MidiFileError('tooLarge');
  let midi: MidiType;
  try {
    midi = new Midi(bytes);
  } catch {
    throw new MidiFileError('unreadable');
  }

  const notes: Note[] = [];
  const pedal: PedalEvent[] = [];
  let tracks = 0;
  let drumNotes = 0;
  const notesByProgram = new Map<number, number>();
  const pitched = midi.tracks.filter((t) => {
    if (!t.instrument.percussion && t.channel !== 9) return true;
    drumNotes += t.notes.length;
    return false;
  });
  const hands = handsFromTracks(
    pitched.map((t) => ({ name: t.name, program: t.instrument.number, notes: t.notes.map((n) => ({ pitch: n.midi, start: n.time })) })),
  );
  for (const [i, t] of pitched.entries()) {
    const hand = hands[i];
    if (t.notes.length > 0) {
      tracks++;
      notesByProgram.set(t.instrument.number, (notesByProgram.get(t.instrument.number) ?? 0) + t.notes.length);
    }
    for (const n of t.notes) {
      notes.push({ pitch: n.midi, start: n.time, duration: Math.max(0.03, n.duration), velocity: n.velocity, ...(hand && { hand }) });
    }
    pedal.push(...pedalFromTrack(t));
  }
  if (notes.length === 0) throw new MidiFileError(drumNotes > 0 ? 'drumsOnly' : 'empty');
  notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
  pedal.sort((a, b) => a.time - b.time);

  // 站內播放器不送 CC64，預覽、樂譜、瀑布、練習都看延長後的音長。檔案位元組保持原樣，下次開啟會再算一次。
  const sustained = applySustain(notes, pedal);
  let end = 0;
  for (const n of sustained) end = Math.max(end, n.start + n.duration);
  return { notes: sustained, duration: end + TAIL_SEC, tracks, drumNotes, timing: timingFromMidi(midi), pedal, ...guessSourceInstrument(notesByProgram) };
}
