/**
 * The part of the Web Audio API the player uses. react-native-audio-api's AudioContext matches it
 * (it follows the Web Audio spec), and unit tests pass a fake. Keeping the player on this interface
 * means it doesn't import any native module.
 *
 * The buffer / gain / source shapes live in @arpeglow/midi-core/audioTypes, shared with the
 * plucked-string voice and the strummer (web and app use the same code). Only the oscillator and
 * the full context are app-only.
 */
import type { AudioNodeLike, AudioParamLike, BufferSourceLike, GainNodeLike, ScheduledSourceLike } from '@arpeglow/midi-core/audioTypes';

export type {
  AudioBufferLike,
  AudioNodeLike,
  AudioParamLike,
  BufferContextLike,
  BufferSourceLike,
  GainNodeLike,
  PcmBufferLike,
  ScheduledSourceLike,
} from '@arpeglow/midi-core/audioTypes';

export interface OscillatorLike extends ScheduledSourceLike {
  type: string;
  frequency: AudioParamLike;
}

export interface AudioContextLike {
  readonly currentTime: number;
  readonly state: string;
  readonly destination: AudioNodeLike;
  resume(): Promise<unknown>;
  createGain(): GainNodeLike;
  createBufferSource(): BufferSourceLike;
  createOscillator(): OscillatorLike;
}
