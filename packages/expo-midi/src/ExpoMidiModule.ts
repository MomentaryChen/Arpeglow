/**
 * The native module (ios/ExpoMidiModule.swift, android/.../ExpoMidiModule.kt). null when the app runs
 * without it (Expo Go, web, a build made before the module was added).
 */
import { NativeModule, requireOptionalNativeModule } from 'expo';
import type { NativeMessagesEvent, NativePortInfo } from './access';

type ExpoMidiEvents = {
  onMidiMessages: (e: NativeMessagesEvent) => void;
  onPortsChanged: (e: Record<string, never>) => void;
};

export declare class ExpoMidiNativeModule extends NativeModule<ExpoMidiEvents> {
  /** Whether this device can do MIDI at all (Android: android.software.midi feature). */
  isSupported(): boolean;
  /** Creates the client / registers device callbacks. Idempotent. */
  start(): Promise<void>;
  nowMs(): number;
  getPorts(): NativePortInfo[];
  openInput(id: string): Promise<void>;
  closeInput(id: string): Promise<void>;
  openOutput(id: string): Promise<void>;
  closeOutput(id: string): Promise<void>;
  send(id: string, data: number[], timestamp: number): void;
  flush(id: string): void;
  /** iOS only: presents CABTMIDICentralViewController; resolves when it is closed. */
  showBluetoothPairing(): Promise<void>;
}

export default requireOptionalNativeModule<ExpoMidiNativeModule>('ExpoMidi');
