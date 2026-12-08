/**
 * @arpeglow/expo-midi — Web MIDI-shaped MIDI access for React Native (Expo).
 *
 *   const access = await requestMIDIAccess();
 *   hub.attach(access); // @arpeglow/midi-core MidiHub
 */
import { AppState, Platform } from 'react-native';
import { MIDIAccess, type CreateAccessOptions, type NativeMidiBridge } from './access';
import ExpoMidi from './ExpoMidiModule';

export { MIDIAccess, MIDIInput, MIDIOutput } from './access';
export type {
  CreateAccessOptions,
  MIDIConnectionEvent,
  MIDIMessageEvent,
  MIDIPort,
  NativeMidiBridge,
  NativeMidiPacket,
  NativeMessagesEvent,
  NativePortInfo,
  PortConnection,
  PortState,
  PortType,
} from './access';
export { ClockSync } from './clock';
export { MidiStreamParser, normalizeOutgoing } from './parser';

function domError(name: string, message: string): Error {
  const e = new Error(message);
  e.name = name;
  return e;
}

/** True when the native module is in this build and the device supports MIDI. */
export function isMIDISupported(): boolean {
  try {
    return !!ExpoMidi && ExpoMidi.isSupported();
  } catch {
    return false;
  }
}

let shared: Promise<MIDIAccess> | null = null;

/**
 * Same contract as navigator.requestMIDIAccess(): resolves with a MIDIAccess whose inputs / outputs
 * stay live. One shared access per app (calling it again returns the same object). No permission
 * prompt is involved for USB MIDI; SysEx is not supported (rejects with NotSupportedError).
 */
export function requestMIDIAccess(options: { sysex?: boolean; software?: boolean } & CreateAccessOptions = {}): Promise<MIDIAccess> {
  if (options.sysex) return Promise.reject(domError('NotSupportedError', 'SysEx is not supported by @arpeglow/expo-midi'));
  if (!shared) {
    shared = (async () => {
      if (!ExpoMidi) throw domError('NotSupportedError', 'The ExpoMidi native module is not in this build (Expo Go / web?)');
      if (!ExpoMidi.isSupported()) throw domError('NotSupportedError', 'This device does not support MIDI');
      await ExpoMidi.start();
      const access = new MIDIAccess(ExpoMidi as unknown as NativeMidiBridge, options);
      // the native clock and performance.now() can drift apart while the device sleeps
      AppState.addEventListener('change', (s) => {
        if (s === 'active') {
          access.clock.sync();
          access.refresh();
        }
      });
      return access;
    })();
    shared.catch(() => {
      shared = null;
    });
  }
  return shared;
}

/** Whether showBluetoothPairing() can show a pairing screen on this platform. */
export function canShowBluetoothPairing(): boolean {
  return Platform.OS === 'ios' && !!ExpoMidi;
}

/**
 * iOS: present Apple's Bluetooth MIDI pairing screen (CABTMIDICentralViewController). Bluetooth LE
 * MIDI devices only appear as ports after they have been connected there. Resolves when it is closed;
 * the new ports arrive through onstatechange.
 *
 * Android: not implemented yet (see README) — rejects with NotSupportedError.
 */
export async function showBluetoothPairing(): Promise<void> {
  if (!canShowBluetoothPairing() || !ExpoMidi) {
    throw domError('NotSupportedError', 'Bluetooth MIDI pairing is only available on iOS for now');
  }
  await ExpoMidi.showBluetoothPairing();
}
