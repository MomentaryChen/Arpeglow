/**
 * 連接實體鋼琴 / 電子琴（Web MIDI API）。
 *
 * 分兩層：
 * - 純邏輯（可在 Node 測試）：parseMidiMessage（訊息解析）、KeyState（按鍵與延音踏板狀態）、
 *   panicMessages（全部放開）、MidiHub（裝置清單、熱插拔、選擇裝置並記住），MidiHub 透過注入的
 *   MIDIAccess 形狀物件與 storage 運作，測試時用假的。
 * - 瀏覽器：connectMidi() 只在使用者按下按鈕時呼叫 navigator.requestMIDIAccess（第一次會跳出權限詢問）。
 *
 * MIDI 訊息全部在瀏覽器裡處理，不會送到伺服器。
 */

// ---------- 訊息解析 ----------

export type MidiEvent =
  /** velocity 0–1；velocity 0 的 note on 會解析成 noteoff */
  | { type: 'noteon'; pitch: number; velocity: number; channel: number }
  | { type: 'noteoff'; pitch: number; channel: number }
  /** 延音踏板（CC64），value 0–127，≥ 64 視為踩下 */
  | { type: 'sustain'; down: boolean; value: number; channel: number }
  /** 其他 CC，例如 123 = all notes off */
  | { type: 'cc'; controller: number; value: number; channel: number };

/**
 * 解析一則 MIDI 訊息。只處理 note on/off 與 control change；其他（時鐘 0xF8、active sensing 0xFE、
 * sysex、pitch bend…）回傳 null，呼叫端直接略過，不要觸發畫面更新。
 */
export function parseMidiMessage(data: ArrayLike<number> | null | undefined): MidiEvent | null {
  if (!data || data.length < 3) return null;
  const status = data[0];
  if (status < 0x80 || status >= 0xf0) return null;
  const kind = status & 0xf0;
  const channel = status & 0x0f;
  const d1 = data[1] & 0x7f;
  const d2 = data[2] & 0x7f;
  if (kind === 0x90) {
    return d2 === 0 ? { type: 'noteoff', pitch: d1, channel } : { type: 'noteon', pitch: d1, velocity: d2 / 127, channel };
  }
  if (kind === 0x80) return { type: 'noteoff', pitch: d1, channel };
  if (kind === 0xb0) {
    if (d1 === 64) return { type: 'sustain', down: d2 >= 64, value: d2, channel };
    return { type: 'cc', controller: d1, value: d2, channel };
  }
  return null;
}

// ---------- 按鍵與踏板狀態 ----------

/**
 * 目前按住的鍵與延音踏板。held = 手指按著的鍵；sounding = 按著或被踏板延住、還在響的鍵。
 * 不分聲道（一般數位鋼琴只用一個聲道）。
 */
export class KeyState {
  readonly held = new Map<number, number>(); // pitch → velocity
  readonly sustained = new Set<number>();
  pedal = false;

  /** 套用一個事件；回傳 true 表示狀態有變 */
  apply(e: MidiEvent): boolean {
    switch (e.type) {
      case 'noteon':
        this.held.set(e.pitch, e.velocity);
        this.sustained.delete(e.pitch);
        return true;
      case 'noteoff':
        if (!this.held.delete(e.pitch)) return false;
        if (this.pedal) this.sustained.add(e.pitch);
        return true;
      case 'sustain':
        if (e.down === this.pedal) return false;
        this.pedal = e.down;
        if (!e.down) this.sustained.clear();
        return true;
      case 'cc':
        // 123 all notes off、120 all sound off：全部清掉
        if (e.controller === 123 || e.controller === 120) return this.reset();
        return false;
    }
  }

  /** 還在響的鍵（按著或被踏板延住） */
  sounding(): Set<number> {
    return new Set([...this.held.keys(), ...this.sustained]);
  }

  /** 裝置斷線或換裝置時清空；回傳 true 表示原本有東西 */
  reset(): boolean {
    const had = this.held.size > 0 || this.sustained.size > 0 || this.pedal;
    this.held.clear();
    this.sustained.clear();
    this.pedal = false;
    return had;
  }
}

/**
 * 用內建音色替實體琴發聲時：套用事件到 keys，回傳要發聲的音（note on，包括被踏板延住的鍵再按一次）
 * 和要停掉的音（放開琴鍵且沒踩踏板、放開踏板、all notes off）。
 */
export function liveTransitions(keys: KeyState, e: MidiEvent): { on: { pitch: number; velocity: number } | null; off: number[] } {
  const before = keys.sounding();
  keys.apply(e);
  const after = keys.sounding();
  return {
    on: e.type === 'noteon' ? { pitch: e.pitch, velocity: e.velocity } : null,
    off: [...before].filter((p) => !after.has(p)),
  };
}

// ---------- 輸出 ----------

export function noteOnMessage(pitch: number, velocity: number, channel = 0): number[] {
  return [0x90 | channel, pitch & 0x7f, Math.max(1, Math.min(127, Math.round(velocity * 127)))];
}

export function noteOffMessage(pitch: number, channel = 0): number[] {
  return [0x80 | channel, pitch & 0x7f, 0];
}

/**
 * 讓琴停下所有聲音：先對每個可能還按著的音逐一送 note off（不少數位鋼琴不理會 CC123），
 * 再送放開踏板（CC64 = 0）和 all notes off（CC123）。
 */
export function panicMessages(pitches: Iterable<number>, channel = 0): number[][] {
  const out: number[][] = [];
  for (const p of pitches) out.push(noteOffMessage(p, channel));
  out.push([0xb0 | channel, 64, 0], [0xb0 | channel, 123, 0]);
  return out;
}

// ---------- 裝置（注入 MIDIAccess 形狀的物件，測試用假的） ----------

/** Web MIDI 的 MIDIPort 裡我們用到的部分 */
export interface PortLike {
  id: string;
  name?: string | null;
  manufacturer?: string | null;
  state: string; // 'connected' | 'disconnected'
  type: string; // 'input' | 'output'
}
export interface InputLike extends PortLike {
  onmidimessage: ((e: { data: Uint8Array | null; timeStamp: number }) => void) | null;
}
export interface OutputLike extends PortLike {
  send(data: number[] | Uint8Array, timestamp?: number): void;
}
export interface AccessLike {
  inputs: { values(): IterableIterator<InputLike> };
  outputs: { values(): IterableIterator<OutputLike> };
  onstatechange: ((e: unknown) => void) | null;
}
export interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

export interface PortInfo {
  id: string;
  name: string;
}

export const INPUT_KEY = 'yt2midi.midiInput';
export const OUTPUT_KEY = 'yt2midi.midiOutput';

export type HubStatus =
  /** 瀏覽器沒有 Web MIDI（Safari、iPhone / iPad 上的所有瀏覽器） */
  | 'unsupported'
  /** 不是 HTTPS（或 localhost），瀏覽器不開放 Web MIDI */
  | 'insecure'
  /** 還沒要求權限 */
  | 'idle'
  | 'requesting'
  | 'ready'
  /** 使用者拒絕，或被瀏覽器 / 權限政策擋下 */
  | 'denied';

export interface HubSnapshot {
  status: HubStatus;
  error: string | null;
  inputs: PortInfo[];
  outputs: PortInfo[];
  inputId: string | null;
  outputId: string | null;
  /** 按著或被踏板延住的鍵 */
  sounding: Set<number>;
  pedal: boolean;
}

/** device = 實體琴（或開發用的模擬琴）；screen = 用滑鼠 / 觸控點螢幕上的鍵盤 */
export type InputSource = 'device' | 'screen';

export type InputListener = (e: MidiEvent, timeStamp: number, source: InputSource) => void;

const portInfo = (p: PortLike): PortInfo => ({ id: p.id, name: p.name || p.manufacturer || p.id });

/**
 * 管理 MIDI 連線：裝置清單（含熱插拔）、目前選的輸入 / 輸出（記在 storage）、輸入的按鍵狀態。
 * 一個頁面共用一個（見 midiHub()），換頁時連線不會斷。
 */
export class MidiHub {
  private access: AccessLike | null = null;
  private input: InputLike | null = null;
  private output: OutputLike | null = null;
  private keys = new KeyState();
  private listeners = new Set<() => void>();
  private inputListeners = new Set<InputListener>();
  private outputGoneListeners = new Set<() => void>();
  private snap: HubSnapshot;

  constructor(
    private storage: StorageLike | null,
    initial: HubStatus,
  ) {
    this.snap = { status: initial, error: null, inputs: [], outputs: [], inputId: null, outputId: null, sounding: new Set(), pedal: false };
  }

  getSnapshot = (): HubSnapshot => this.snap;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  /** 收到輸入裝置的事件（已解析，時鐘等訊息已略過） */
  onInput(fn: InputListener): () => void {
    this.inputListeners.add(fn);
    return () => this.inputListeners.delete(fn);
  }

  /** 輸出裝置被拔除或換掉（播放端要停掉排程） */
  onOutputGone(fn: () => void): () => void {
    this.outputGoneListeners.add(fn);
    return () => this.outputGoneListeners.delete(fn);
  }

  private emit(patch: Partial<HubSnapshot>) {
    this.snap = { ...this.snap, ...patch };
    for (const fn of this.listeners) fn();
  }

  setStatus(status: HubStatus, error: string | null = null) {
    this.emit({ status, error });
  }

  /** 拿到 MIDIAccess 之後呼叫 */
  attach(access: AccessLike) {
    this.access = access;
    access.onstatechange = () => this.refresh();
    this.snap = { ...this.snap, status: 'ready', error: null };
    this.refresh();
  }

  private connected<T extends PortLike>(it: { values(): IterableIterator<T> }): T[] {
    return [...it.values()].filter((p) => p.state !== 'disconnected');
  }

  /** 重新整理裝置清單；選的裝置不見了就放掉，記住的裝置插回來就自動接上 */
  private refresh() {
    if (!this.access) return;
    const ins = this.connected(this.access.inputs);
    const outs = this.connected(this.access.outputs);
    const wantIn = this.input?.id ?? this.storage?.getItem(INPUT_KEY) ?? null;
    const wantOut = this.output?.id ?? this.storage?.getItem(OUTPUT_KEY) ?? null;
    // 沒選過輸入：只有一個裝置時直接用它（大多數人只接一台琴）
    const nextIn = ins.find((p) => p.id === wantIn) ?? (wantIn === null && ins.length === 1 ? ins[0] : null);
    this.bindInput(nextIn);
    const nextOut = outs.find((p) => p.id === wantOut) ?? null;
    this.bindOutput(nextOut);
    this.emit({ inputs: ins.map(portInfo), outputs: outs.map(portInfo), inputId: this.input?.id ?? null, outputId: this.output?.id ?? null });
  }

  private bindInput(p: InputLike | null) {
    if (p === this.input) return;
    if (this.input) this.input.onmidimessage = null;
    this.input = p;
    if (this.keys.reset()) this.snap = { ...this.snap, sounding: new Set(), pedal: false };
    if (p) p.onmidimessage = (e) => this.handle(e.data, e.timeStamp);
  }

  private bindOutput(p: OutputLike | null) {
    if (p === this.output) return;
    const had = this.output !== null;
    this.output = p;
    if (had) for (const fn of this.outputGoneListeners) fn();
  }

  /** 使用者選輸入裝置；id null = 不使用 */
  selectInput(id: string | null) {
    this.storage?.setItem(INPUT_KEY, id ?? '');
    const p = id && this.access ? (this.connected(this.access.inputs).find((x) => x.id === id) ?? null) : null;
    this.bindInput(p);
    this.emit({ inputId: this.input?.id ?? null });
  }

  /** 使用者選輸出裝置；id null = 不輸出到琴 */
  selectOutput(id: string | null) {
    this.storage?.setItem(OUTPUT_KEY, id ?? '');
    const p = id && this.access ? (this.connected(this.access.outputs).find((x) => x.id === id) ?? null) : null;
    this.bindOutput(p);
    this.emit({ outputId: this.output?.id ?? null });
  }

  /** 目前的輸出裝置（播放時送音符用） */
  getOutput(): OutputLike | null {
    return this.output;
  }

  /** 處理一則輸入訊息（測試也直接呼叫） */
  handle(data: ArrayLike<number> | null, timeStamp: number, source: InputSource = 'device') {
    const e = parseMidiMessage(data);
    if (!e) return;
    const changed = this.keys.apply(e);
    for (const fn of this.inputListeners) fn(e, timeStamp, source);
    if (changed) this.emit({ sounding: this.keys.sounding(), pedal: this.keys.pedal });
  }
}

// ---------- 瀏覽器 ----------

/** 開發模式且網址帶 ?midimock：用 midiMock.ts 的假裝置（正式 build 時 import.meta.env.DEV 是 false，整段會被拿掉） */
function mockEnabled(): boolean {
  return import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('midimock');
}

function initialStatus(): HubStatus {
  if (mockEnabled()) return 'idle';
  if (typeof navigator === 'undefined' || typeof navigator.requestMIDIAccess !== 'function') {
    // 不是安全環境時有些瀏覽器根本不提供這個函式，要先判斷
    if (typeof window !== 'undefined' && window.isSecureContext === false) return 'insecure';
    return 'unsupported';
  }
  if (typeof window !== 'undefined' && window.isSecureContext === false) return 'insecure';
  return 'idle';
}

let shared: MidiHub | null = null;

/** 全站共用的 MidiHub */
export function midiHub(): MidiHub {
  if (!shared) {
    let storage: StorageLike | null = null;
    try {
      storage = typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
      /* 隱私模式等情況拿不到 localStorage */
    }
    shared = new MidiHub(storage, initialStatus());
  }
  return shared;
}

/** 要求 MIDI 權限並連線。只在使用者按下按鈕時呼叫（第一次會跳出瀏覽器的權限詢問） */
export async function connectMidi(hub = midiHub()): Promise<void> {
  const s = hub.getSnapshot().status;
  if (s === 'unsupported' || s === 'insecure' || s === 'ready' || s === 'requesting') return;
  hub.setStatus('requesting');
  try {
    const access = import.meta.env.DEV && mockEnabled()
      ? await (await import('./midiMock')).requestMockMidiAccess()
      : ((await navigator.requestMIDIAccess({ sysex: false })) as unknown as AccessLike);
    hub.attach(access);
  } catch (e) {
    const name = (e as DOMException)?.name;
    hub.setStatus(
      'denied',
      name === 'SecurityError' || name === 'NotAllowedError'
        ? '沒有取得 MIDI 存取權限。請在瀏覽器的網站設定裡允許 MIDI 裝置，再重新整理頁面。'
        : `無法連接 MIDI 裝置：${(e as Error)?.message ?? e}`,
    );
  }
}
