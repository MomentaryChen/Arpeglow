/**
 * A stand-in MIDI access (midi-core's AccessLike) until the native `@arpeglow/expo-midi` module
 * (CoreMIDI / android.media.midi) lands. It offers one input, a virtual piano (MidiPanel shows its translated name), whose notes
 * the app can play programmatically (the practice "demo player" uses it to play the expected notes,
 * which exercises the same MidiHub → practice path as a real piano), and one output that just
 * records what was sent. plug() / unplug() simulate hot-plugging.
 */
import type { AccessLike, InputLike, OutputLike } from '@arpeglow/midi-core/midiDevice';

export interface FakeMidiAccess extends AccessLike {
  /** Send raw bytes from the virtual piano, e.g. [0x90, 60, 100] */
  emit(data: number[], timeStamp?: number): void;
  noteOn(pitch: number, velocity?: number): void;
  noteOff(pitch: number): void;
  unplug(): void;
  plug(): void;
  /** what the app sent to the virtual output */
  readonly sent: { data: number[]; timestamp?: number }[];
}

export const FAKE_INPUT_ID = 'fake-in';
export const FAKE_OUTPUT_ID = 'fake-out';

export function createFakeMidiAccess(now: () => number = () => Date.now()): FakeMidiAccess {
  const input: InputLike = { id: FAKE_INPUT_ID, name: 'Virtual piano (demo)', manufacturer: 'Arpeglow', state: 'connected', type: 'input', onmidimessage: null };
  const sent: { data: number[]; timestamp?: number }[] = [];
  const output: OutputLike = {
    id: FAKE_OUTPUT_ID,
    name: 'Virtual synth (demo)',
    manufacturer: 'Arpeglow',
    state: 'connected',
    type: 'output',
    send(data, timestamp) {
      sent.push({ data: [...data], timestamp });
    },
  };
  const access: FakeMidiAccess = {
    inputs: new Map([[input.id, input]]),
    outputs: new Map([[output.id, output]]),
    onstatechange: null,
    sent,
    emit(data, timeStamp = now()) {
      if (input.state !== 'connected') return;
      input.onmidimessage?.({ data: new Uint8Array(data), timeStamp });
    },
    noteOn(pitch, velocity = 90) {
      access.emit([0x90, pitch, velocity]);
    },
    noteOff(pitch) {
      access.emit([0x80, pitch, 0]);
    },
    unplug() {
      input.state = 'disconnected';
      output.state = 'disconnected';
      access.onstatechange?.({});
    },
    plug() {
      input.state = 'connected';
      output.state = 'connected';
      access.onstatechange?.({});
    },
  };
  return access;
}
