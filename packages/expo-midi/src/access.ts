/**
 * A Web MIDI-shaped MIDIAccess built on a thin native bridge. Pure TS (no React Native imports), so it
 * runs in Node tests against a fake bridge. Structurally satisfies @arpeglow/midi-core's AccessLike,
 * InputLike and OutputLike.
 *
 * Semantics follow Web MIDI where they matter for MidiHub:
 * - Port objects are stable: a port that disconnects stays in the map with state 'disconnected' and is
 *   the same object when it comes back (MidiHub compares ports by identity).
 * - Port ids are stable across replug and app restarts (native side: CoreMIDI kMIDIPropertyUniqueID on
 *   iOS, a key built from the device's properties on Android).
 * - An input is opened when onmidimessage is set and closed when it is cleared, so ports nobody listens
 *   to never cross the bridge.
 * - An output is opened on first send(); messages sent while it is opening are queued.
 */
import { ClockSync, type ClockSyncOptions } from './clock';
import { MidiStreamParser, normalizeOutgoing } from './parser';

// ---------- native bridge contract ----------

export type PortType = 'input' | 'output';
export type PortState = 'connected' | 'disconnected';
export type PortConnection = 'open' | 'closed' | 'pending';

export interface NativePortInfo {
  id: string;
  name: string;
  manufacturer: string;
  type: PortType;
  /** Omitted = connected. A port missing from the list is treated as disconnected. */
  state?: PortState;
}

/** One native packet: bytes that arrived together, with the host time they arrived (native ms). */
export interface NativeMidiPacket {
  timestamp: number;
  data: number[];
}

export interface NativeMessagesEvent {
  id: string;
  packets: NativeMidiPacket[];
}

export interface Subscription {
  remove(): void;
}

/** What the Expo native module provides (see ExpoMidiModule.ts); tests use a fake. */
export interface NativeMidiBridge {
  /** Native host clock, ms (same clock as packet timestamps and send timestamps). Synchronous. */
  nowMs(): number;
  getPorts(): NativePortInfo[];
  openInput(id: string): Promise<void>;
  closeInput(id: string): Promise<void>;
  openOutput(id: string): Promise<void>;
  closeOutput(id: string): Promise<void>;
  /** Complete channel voice messages, concatenated. timestamp: native ms, 0 = now. Synchronous. */
  send(id: string, data: number[], timestamp: number): void;
  /** Drop messages scheduled on this output that haven't been sent yet. */
  flush(id: string): void;
  addListener(event: 'onMidiMessages', fn: (e: NativeMessagesEvent) => void): Subscription;
  addListener(event: 'onPortsChanged', fn: (e: unknown) => void): Subscription;
}

// ---------- Web MIDI-shaped objects ----------

export interface MIDIMessageEvent {
  /** One complete channel voice message. Never null here; typed nullable to match Web MIDI / midi-core. */
  data: Uint8Array | null;
  /** performance.now() clock, ms: when the bytes reached the host */
  timeStamp: number;
}

export interface MIDIConnectionEvent {
  port: MIDIPort;
}

interface Ctx {
  native: NativeMidiBridge;
  clock: ClockSync;
  jsNow: () => number;
  warn: (msg: string, err?: unknown) => void;
}

abstract class MIDIPort {
  abstract readonly type: PortType;
  name: string;
  manufacturer: string;
  state: PortState = 'connected';
  connection: PortConnection = 'closed';
  readonly version = '';
  onstatechange: ((e: MIDIConnectionEvent) => void) | null = null;

  constructor(
    readonly id: string,
    info: NativePortInfo,
    protected ctx: Ctx,
  ) {
    this.name = info.name;
    this.manufacturer = info.manufacturer;
  }

  /** Called by the access when the port list changes. Returns true if anything visible changed. */
  update(info: NativePortInfo | undefined): boolean {
    const state: PortState = info ? (info.state ?? 'connected') : 'disconnected';
    let changed = false;
    if (info && (info.name !== this.name || info.manufacturer !== this.manufacturer)) {
      this.name = info.name;
      this.manufacturer = info.manufacturer;
      changed = true;
    }
    if (state !== this.state) {
      this.state = state;
      changed = true;
      if (state === 'disconnected') this.onDisconnected();
      else this.onReconnected();
    }
    return changed;
  }

  protected abstract onDisconnected(): void;
  protected abstract onReconnected(): void;
  abstract open(): Promise<this>;
  abstract close(): Promise<this>;
}

export class MIDIInput extends MIDIPort {
  readonly type = 'input' as const;
  private handler: ((e: MIDIMessageEvent) => void) | null = null;
  private parser = new MidiStreamParser();

  get onmidimessage(): ((e: MIDIMessageEvent) => void) | null {
    return this.handler;
  }

  /** Setting a handler opens the port (as in Web MIDI); clearing it closes the port. */
  set onmidimessage(fn: ((e: MIDIMessageEvent) => void) | null) {
    this.handler = fn;
    if (fn) void this.open();
    else void this.close();
  }

  async open(): Promise<this> {
    if (this.state === 'disconnected') {
      this.connection = 'pending';
      return this;
    }
    if (this.connection === 'open') return this;
    this.connection = 'open';
    this.parser.reset();
    try {
      await this.ctx.native.openInput(this.id);
    } catch (e) {
      this.connection = 'closed';
      this.ctx.warn(`expo-midi: could not open input ${this.id}`, e);
    }
    return this;
  }

  async close(): Promise<this> {
    if (this.connection === 'closed') return this;
    const wasOpen = this.connection === 'open';
    this.connection = 'closed';
    this.parser.reset();
    if (wasOpen) {
      try {
        await this.ctx.native.closeInput(this.id);
      } catch (e) {
        this.ctx.warn(`expo-midi: could not close input ${this.id}`, e);
      }
    }
    return this;
  }

  /** Native packets for this port. */
  deliver(packets: NativeMidiPacket[]): void {
    if (this.connection !== 'open' || !this.handler) return;
    for (const p of packets) {
      const timeStamp = this.ctx.clock.toJs(p.timestamp);
      this.parser.push(p.data, (data) => this.handler?.({ data, timeStamp }));
    }
  }

  protected onDisconnected(): void {
    this.parser.reset();
    // native closed it; reopen when it comes back if someone is still listening
    if (this.connection === 'open') this.connection = 'pending';
  }

  protected onReconnected(): void {
    if (this.connection === 'pending' && this.handler) {
      this.connection = 'closed';
      void this.open();
    }
  }
}

interface Queued {
  data: number[];
  timestamp: number;
}

export class MIDIOutput extends MIDIPort {
  readonly type = 'output' as const;
  private queue: Queued[] = [];
  private opening: Promise<this> | null = null;

  /**
   * Send MIDI bytes (one or more messages, running status allowed). timestamp: performance.now() ms;
   * omitted or in the past = send now. SysEx, system common and real-time bytes are dropped.
   */
  send(data: number[] | Uint8Array, timestamp?: number): void {
    if (this.state === 'disconnected') throw new Error(`MIDI output ${this.id} is disconnected`);
    const bytes = normalizeOutgoing(data);
    if (bytes.length === 0) return;
    const ts = timestamp === undefined || timestamp <= this.ctx.jsNow() ? 0 : this.ctx.clock.toNative(timestamp);
    if (this.connection === 'open') {
      this.ctx.native.send(this.id, bytes, ts);
      return;
    }
    this.queue.push({ data: bytes, timestamp: ts });
    void this.open();
  }

  /** Drop scheduled messages that haven't been sent yet (queued here and on the native side). */
  clear(): void {
    this.queue = [];
    if (this.connection === 'open') {
      try {
        this.ctx.native.flush(this.id);
      } catch (e) {
        this.ctx.warn(`expo-midi: flush failed on ${this.id}`, e);
      }
    }
  }

  open(): Promise<this> {
    if (this.connection === 'open') return Promise.resolve(this);
    if (this.opening) return this.opening;
    if (this.state === 'disconnected') return Promise.resolve(this);
    this.connection = 'pending';
    this.opening = this.ctx.native.openOutput(this.id).then(
      () => {
        this.opening = null;
        if (this.connection !== 'pending') return this; // closed or disconnected meanwhile
        this.connection = 'open';
        const q = this.queue;
        this.queue = [];
        for (const m of q) this.ctx.native.send(this.id, m.data, m.timestamp);
        return this;
      },
      (e) => {
        this.opening = null;
        this.connection = 'closed';
        this.queue = [];
        this.ctx.warn(`expo-midi: could not open output ${this.id}`, e);
        return this;
      },
    );
    return this.opening;
  }

  async close(): Promise<this> {
    const wasOpen = this.connection === 'open';
    this.connection = 'closed';
    this.queue = [];
    if (wasOpen) {
      try {
        await this.ctx.native.closeOutput(this.id);
      } catch (e) {
        this.ctx.warn(`expo-midi: could not close output ${this.id}`, e);
      }
    }
    return this;
  }

  protected onDisconnected(): void {
    // native dropped the connection; the next send after reconnecting opens it again
    this.connection = 'closed';
    this.queue = [];
  }

  protected onReconnected(): void {}
}

export interface CreateAccessOptions {
  /** JS clock, ms. Default performance.now(). */
  now?: () => number;
  clock?: ClockSyncOptions;
  warn?: (msg: string, err?: unknown) => void;
}

export class MIDIAccess {
  readonly inputs = new Map<string, MIDIInput>();
  readonly outputs = new Map<string, MIDIOutput>();
  readonly sysexEnabled = false;
  /**
   * Called with a MIDIConnectionEvent for every port that appears, disappears or changes. The parameter
   * is typed `any` so this object also fits midi-core's AccessLike (`(e: unknown) => void`).
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onstatechange: ((e: MIDIConnectionEvent | any) => void) | null = null;
  readonly clock: ClockSync;
  private ctx: Ctx;
  private subs: Subscription[] = [];

  constructor(native: NativeMidiBridge, opts: CreateAccessOptions = {}) {
    const jsNow = opts.now ?? (() => performance.now());
    this.clock = new ClockSync(jsNow, () => native.nowMs(), opts.clock);
    this.ctx = { native, clock: this.clock, jsNow, warn: opts.warn ?? ((m, e) => console.warn(m, e)) };
    this.clock.sync();
    this.subs.push(native.addListener('onMidiMessages', (e) => this.inputs.get(e.id)?.deliver(e.packets)));
    this.subs.push(native.addListener('onPortsChanged', () => this.refresh()));
    this.refresh();
  }

  /** Re-read the port list from native and fire statechange for every port that changed. */
  refresh(): void {
    const infos = this.ctx.native.getPorts();
    const seen = { input: new Map<string, NativePortInfo>(), output: new Map<string, NativePortInfo>() };
    for (const i of infos) seen[i.type]?.set(i.id, i);
    const changed: MIDIPort[] = [];
    const sync = <P extends MIDIPort>(map: Map<string, P>, found: Map<string, NativePortInfo>, make: (id: string, i: NativePortInfo) => P) => {
      for (const [id, port] of map) if (port.update(found.get(id))) changed.push(port);
      for (const [id, info] of found) {
        if (map.has(id)) continue;
        const port = make(id, info);
        port.state = info.state ?? 'connected';
        map.set(id, port);
        changed.push(port);
      }
    };
    sync(this.inputs, seen.input, (id, i) => new MIDIInput(id, i, this.ctx));
    sync(this.outputs, seen.output, (id, i) => new MIDIOutput(id, i, this.ctx));
    for (const port of changed) {
      const e = { port };
      port.onstatechange?.(e);
      this.onstatechange?.(e);
    }
    // A device unplugged and plugged back before JS saw the first notification (app frozen in the
    // background, notifications coalesced) looks unchanged here, but native has dropped its open port.
    // Re-assert every open port; both natives treat opening an open port as a no-op.
    const reassert = (port: MIDIPort, open: (id: string) => Promise<void>) => {
      if (port.connection !== 'open' || port.state !== 'connected' || changed.includes(port)) return;
      open(port.id).catch((err) => this.ctx.warn(`expo-midi: could not reopen ${port.id}`, err));
    };
    for (const p of this.inputs.values()) reassert(p, (id) => this.ctx.native.openInput(id));
    for (const p of this.outputs.values()) reassert(p, (id) => this.ctx.native.openOutput(id));
  }

  /** Stop listening to native events and close every port. The object is unusable afterwards. */
  dispose(): void {
    for (const s of this.subs) s.remove();
    this.subs = [];
    for (const p of this.inputs.values()) {
      p.onmidimessage = null;
    }
    for (const p of this.outputs.values()) void p.close();
  }
}

export type { MIDIPort };
