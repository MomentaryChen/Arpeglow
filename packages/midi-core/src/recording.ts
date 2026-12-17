/**
 * 錄下實體琴的彈奏（含力度與延音踏板），轉成音符與 MIDI 檔。純計算，可在 Node 測試。
 *
 * - 時間用 MIDIMessageEvent.timeStamp（毫秒，和 performance.now() 同一個時鐘），
 *   第 0 秒是第一個音（或第一次踩踏板）的時間，前面的空白不錄。
 * - notes 的長度是手指按住的時間；延音踏板另外記在 pedal，寫進 MIDI 檔的 CC64。
 * - 站內預覽不會播放 CC64，所以預覽用 applySustain 把踏板延住的部分算進音長。
 */
import type { Midi } from '@tonejs/midi';
import type { Note } from './note';
import type { MidiEvent } from './midiDevice';
import { encodeMidi, planMidi, PPQ } from './midiExport';
import { assumedTiming, secToBeat } from './timing';

export interface PedalEvent {
  /** 秒 */
  time: number;
  down: boolean;
  /** 0–127 */
  value: number;
}

export interface Recording {
  /** 依開始時間排序；長度是手指按住的時間 */
  notes: Note[];
  pedal: PedalEvent[];
  /** 最後一個音（或放開踏板）之後再留 1 秒 */
  duration: number;
}

/** 最後一個音放開後多留一點，讓餘音播完（和 midiFile.ts 一致） */
const TAIL_SEC = 1;
/** 太短的音（例如琴鍵彈跳）至少給這個長度，預覽和樂譜才看得到 */
const MIN_NOTE_SEC = 0.03;

export class Recorder {
  private t0: number | null = null;
  private open = new Map<number, { start: number; velocity: number }>();
  private notes: Note[] = [];
  private pedal: PedalEvent[] = [];
  private pedalDown = false;

  /** 錄到的音符數（含還按著的） */
  get count(): number {
    return this.notes.length + this.open.size;
  }

  /** 開始錄之後的經過時間（秒）；還沒彈第一個音時是 0 */
  elapsed(nowMs: number): number {
    return this.t0 === null ? 0 : Math.max(0, (nowMs - this.t0) / 1000);
  }

  /** 收到一個輸入事件；timeStampMs 是 MIDIMessageEvent.timeStamp */
  event(e: MidiEvent, timeStampMs: number) {
    if (e.type === 'cc') {
      // all notes off：把還按著的音收尾
      if (e.controller === 123 || e.controller === 120) for (const p of [...this.open.keys()]) this.close(p, this.sec(timeStampMs));
      return;
    }
    if (e.type === 'noteoff' && !this.open.has(e.pitch)) return;
    if (e.type === 'sustain' && e.down === this.pedalDown) return;
    if (this.t0 === null) {
      if (e.type !== 'noteon' && !(e.type === 'sustain' && e.down)) return; // 開始錄之前就按著的鍵 / 踏板不算
      this.t0 = timeStampMs;
    }
    const t = this.sec(timeStampMs);
    switch (e.type) {
      case 'noteon':
        if (this.open.has(e.pitch)) this.close(e.pitch, t); // 同一個鍵沒收到 note off 又按一次
        this.open.set(e.pitch, { start: t, velocity: e.velocity });
        break;
      case 'noteoff':
        this.close(e.pitch, t);
        break;
      case 'sustain':
        this.pedalDown = e.down;
        this.pedal.push({ time: t, down: e.down, value: e.value });
        break;
    }
  }

  /** 停止錄音：還按著的鍵在 stopMs 放開，踩著的踏板也放開 */
  stop(stopMs: number): Recording {
    const t = this.t0 === null ? 0 : this.sec(stopMs);
    for (const p of [...this.open.keys()]) this.close(p, t);
    if (this.pedalDown) {
      this.pedal.push({ time: t, down: false, value: 0 });
      this.pedalDown = false;
    }
    const notes = [...this.notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch);
    let end = 0;
    for (const n of notes) end = Math.max(end, n.start + n.duration);
    for (const p of this.pedal) end = Math.max(end, p.time);
    return { notes, pedal: [...this.pedal], duration: notes.length ? end + TAIL_SEC : 0 };
  }

  private sec(ms: number): number {
    return Math.max(0, (ms - (this.t0 ?? ms)) / 1000);
  }

  private close(pitch: number, t: number) {
    const o = this.open.get(pitch);
    if (!o) return;
    this.open.delete(pitch);
    this.notes.push({ pitch, start: o.start, duration: Math.max(MIN_NOTE_SEC, t - o.start), velocity: o.velocity });
  }
}

/** 延音踏板踩著的一段（秒） */
export interface PedalSpan {
  from: number;
  to: number;
}

/**
 * 踏板事件（依時間排序）→ 踩著的區間。連續踩下只算第一次、連續放開只算第一次；長度 0 的略過。
 * 最後沒放開的延到 end（預設 Infinity）。applySustain 與瀑布、對照圖的踏板條共用這一份。
 */
export function pedalSpans(pedal: readonly PedalEvent[], end = Infinity): PedalSpan[] {
  const spans: PedalSpan[] = [];
  let from: number | null = null;
  for (const p of pedal) {
    if (p.down && from === null) from = p.time;
    else if (!p.down && from !== null) {
      if (p.time > from) spans.push({ from, to: p.time });
      from = null;
    }
  }
  if (from !== null && end > from) spans.push({ from, to: end });
  return spans;
}

/**
 * 把延音踏板算進音長（站內預覽用）：放開琴鍵時踏板踩著，音就延到放開踏板為止，
 * 但同一個鍵再被按下時就停。notes 需依開始時間排序，回傳的順序不變。
 */
export function applySustain(notes: Note[], pedal: PedalEvent[]): Note[] {
  // 踏板踩著的區間
  const spans = pedalSpans(pedal);
  if (spans.length === 0) return notes;

  const nextSame = new Map<number, number>(); // 由後往前掃：同音高下一次開始的時間
  const out = new Array<Note>(notes.length);
  for (let i = notes.length - 1; i >= 0; i--) {
    const n = notes[i];
    const release = n.start + n.duration;
    const span = spans.find((s) => s.from <= release && release < s.to);
    let end = span ? span.to : release;
    const next = nextSame.get(n.pitch);
    if (next !== undefined) end = Math.min(end, Math.max(release, next));
    out[i] = end === release || !Number.isFinite(end) ? n : { ...n, duration: end - n.start };
    nextSame.set(n.pitch, n.start);
  }
  return out;
}

/**
 * 錄音 → MIDI 檔：音符照 midiExport.ts 的規則分左右手兩軌、不量化，
 * 延音踏板寫成 CC64，兩軌都寫（兩軌在不同聲道，踏板要對兩隻手都有效）。
 * bpm 只影響拍子格線（樂譜軟體裡的小節線），音符的實際時間不變。
 */
export function encodeRecording(rec: Recording, name: string, bpm: number, MidiClass: typeof Midi): Uint8Array<ArrayBuffer> {
  const plan = planMidi(rec.notes, { bpm });
  const timing = assumedTiming(bpm);
  const cc = rec.pedal.map((p) => ({ number: 64, ticks: Math.max(0, Math.round(secToBeat(timing, p.time) * PPQ)), value: p.value }));
  for (const t of plan.tracks) t.cc = cc;
  return encodeMidi(plan, name, MidiClass);
}
