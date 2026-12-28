/**
 * The app's single MidiHub (midi-core) and the one place that decides where MIDI access comes from.
 *
 * Today the access is the fake one (fakeAccess.ts). When the native module lands, register it once
 * at startup:
 *
 *   import { requestMIDIAccess } from '@arpeglow/expo-midi';
 *   setMidiAccessProvider(() => requestMIDIAccess());
 *
 * Everything downstream (device list, input selection, practice judging, the waterfall's key
 * highlights) only talks to the MidiHub, so nothing else changes. The on-screen keyboard feeds the
 * same hub with source 'screen' (see Engine.pressScreenKey).
 */
import { MidiHub, type AccessLike, type StorageLike } from '@arpeglow/midi-core/midiDevice';
import { createFakeMidiAccess, type FakeMidiAccess } from './fakeAccess';

export type MidiAccessProvider = () => Promise<AccessLike>;

/** In-memory storage for the remembered input / output (not persisted across launches yet) */
export class MemoryStorage implements StorageLike {
  private m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
}

let fake: FakeMidiAccess | null = null;
/** The fake access (created on first use); null once a real provider is registered */
export function fakeMidiAccess(): FakeMidiAccess | null {
  if (provider !== defaultProvider) return null;
  fake ??= createFakeMidiAccess();
  return fake;
}

const defaultProvider: MidiAccessProvider = () => Promise.resolve(fakeMidiAccess()!);
let provider: MidiAccessProvider = defaultProvider;

/** Swap the MIDI access (the native module); call before connectMidi() */
export function setMidiAccessProvider(p: MidiAccessProvider) {
  provider = p;
}

let shared: MidiHub | null = null;

export function midiHub(): MidiHub {
  shared ??= new MidiHub(new MemoryStorage(), 'idle');
  return shared;
}

/** Ask for MIDI access and attach it to the hub (idempotent). On failure the hub's error is the raw reason; MidiPanel puts it in a sentence */
export async function connectMidi(hub = midiHub(), p: MidiAccessProvider = provider): Promise<void> {
  const s = hub.getSnapshot().status;
  if (s === 'ready' || s === 'requesting' || s === 'unsupported') return;
  hub.setStatus('requesting');
  try {
    hub.attach(await p());
  } catch (e) {
    hub.setStatus('denied', `${(e as Error)?.message ?? e}`);
  }
}
