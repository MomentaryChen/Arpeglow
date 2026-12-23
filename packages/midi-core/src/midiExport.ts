/**
 * 轉譜結果 → MIDI 檔。這裡不直接 import @tonejs/midi（它的 main 是 UMD bundle，Node 的 ESM 拿不到具名匯出，測試會載入失敗），
 * 由呼叫端把 Midi 類別傳進來：engine.ts 的 toMidiFile 傳 import 進來的那個，測試用 require 取得。
 */
import type { Midi } from '@tonejs/midi';
import type { InstrumentId } from './instrument';
import type { Note } from './note';
import { quantizeNote, Q_PER_BEAT, splitHands } from './score';
import { assumedTiming, gridTiming, secToBeat } from './timing';

export interface MidiExportOptions {
  /** 寫進 MIDI 的速度：和樂譜顯示用的同一個（偵測值或使用者改過的值） */
  bpm: number;
  /** 拍點相位（秒，0 ≤ phase < 一拍），量化時決定格線的位置；沒有就假設第 0 秒是拍點 */
  phase?: number;
  /** 把音符對齊到十六分音符格線（與樂譜顯示相同的 score.ts quantizeNote） */
  quantize?: boolean;
  /**
   * 匯出成哪個樂器（預設鋼琴）。鋼琴分左右手兩軌；吉他、烏克麗麗是一軌，
   * notes 應該是已經編給這把琴的音（練習畫面上看到的那一份），這裡不再重編。
   */
  instrument?: InstrumentId;
}

/**
 * 吉他、烏克麗麗那一軌的名稱與 GM 音色（0 起算）。
 * 吉他用 25 Acoustic Guitar (steel)；GM 沒有烏克麗麗，用最接近的 24 Acoustic Guitar (nylon)。
 */
export const STRING_TRACK: Record<'guitar' | 'ukulele', { name: string; program: number }> = {
  guitar: { name: 'Guitar', program: 25 },
  ukulele: { name: 'Ukulele', program: 24 },
};

/** MIDI 的解析度（每個四分音符幾個 tick） */
export const PPQ = 480;

export interface PlannedNote {
  midi: number;
  ticks: number;
  durationTicks: number;
  velocity: number;
}

/** 控制變化（例如延音踏板 CC64），value 0–127 */
export interface PlannedCC {
  number: number;
  ticks: number;
  value: number;
}

export interface MidiPlan {
  bpm: number;
  /** program：GM 音色（0 起算），沒寫就是 0 Acoustic Grand Piano */
  tracks: { name: string; channel: number; program?: number; notes: PlannedNote[]; cc?: PlannedCC[] }[];
}

/**
 * 決定 MIDI 的內容（純計算）：
 * - 速度 opts.bpm、拍號 4/4。
 * - 鋼琴分兩軌：右手、左手，與樂譜的高低音譜表分法相同（score.ts 的 splitHands：原檔分軌看得出左右手就照分軌，否則依兩手的音域猜）。軌名寫明左右手，
 *   重新開啟時 trackHands.ts 認得出來，兩手不會變。
 * - 吉他、烏克麗麗（opts.instrument）只有一軌，音色見 STRING_TRACK。
 * - 未量化（預設）：音符時間與轉譜結果相同，秒換算成 tick（480 PPQ，120 BPM 時約 1 ms）。
 * - 量化：拍點格線從相位 phase 開始，每個音的開始/結束用 quantizeNote 對齊到十六分音符；
 *   tick 0 是第 0 秒或之前最近的拍點，所以檔案開頭可能多出不到一拍的空白。
 */
export function planMidi(notes: Note[], opts: MidiExportOptions = { bpm: 120 }): MidiPlan {
  const right: PlannedNote[] = [];
  const left: PlannedNote[] = [];
  const ticksPerQ = PPQ / Q_PER_BEAT;
  const grid = opts.quantize ? gridTiming(opts.bpm, opts.phase ?? 0) : null;
  const plain = assumedTiming(opts.bpm);
  const tick = (sec: number) => Math.max(0, Math.round(secToBeat(plain, sec) * PPQ));
  const strings = opts.instrument === 'guitar' || opts.instrument === 'ukulele' ? STRING_TRACK[opts.instrument] : null;
  // 弦樂器沒有左右手：全部放進同一軌（借用 right）
  const rightSet = strings ? new Set(notes) : new Set(splitHands(notes).treble);
  for (const n of notes) {
    let ticks: number;
    let durationTicks: number;
    if (grid) {
      const q = quantizeNote(n, grid);
      ticks = q.start * ticksPerQ;
      durationTicks = (q.end - q.start) * ticksPerQ;
    } else {
      ticks = tick(n.start);
      durationTicks = Math.max(1, tick(n.start + n.duration) - ticks);
    }
    (rightSet.has(n) ? right : left).push({ midi: n.pitch, ticks, durationTicks, velocity: n.velocity });
  }
  if (strings) {
    return { bpm: opts.bpm, tracks: [{ name: strings.name, channel: 0, program: strings.program, notes: right }] };
  }
  return {
    bpm: opts.bpm,
    tracks: [
      { name: 'Piano (right hand)', channel: 0, notes: right },
      { name: 'Piano (left hand)', channel: 1, notes: left },
    ],
  };
}

/** 把 planMidi 的結果寫成標準 MIDI 檔（format 1） */
export function encodeMidi(plan: MidiPlan, name: string, MidiClass: typeof Midi): Uint8Array<ArrayBuffer> {
  const midi = new MidiClass();
  midi.header.name = name;
  midi.header.setTempo(plan.bpm);
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [4, 4], measures: 0 });
  midi.header.update();
  for (const t of plan.tracks) {
    const track = midi.addTrack();
    track.name = t.name;
    track.channel = t.channel;
    track.instrument.number = t.program ?? 0; // 預設 Acoustic Grand Piano
    for (const n of t.notes) track.addNote(n);
    // @tonejs/midi 的 CC value 是 0–1（寫檔時乘回 127）；addCC 會改動傳入的物件，每次給新的
    for (const c of t.cc ?? []) track.addCC({ number: c.number, ticks: c.ticks, value: c.value / 127 });
  }
  return new Uint8Array(midi.toArray());
}
