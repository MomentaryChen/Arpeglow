/**
 * The part of the Web Audio API the player uses. react-native-audio-api's AudioContext matches it
 * (it follows the Web Audio spec), and unit tests pass a fake. Keeping the player on this interface
 * means it doesn't import any native module.
 */
export interface AudioParamLike {
  value: number;
  setValueAtTime(v: number, t: number): unknown;
  linearRampToValueAtTime(v: number, t: number): unknown;
  setTargetAtTime(v: number, t: number, tau: number): unknown;
  cancelScheduledValues(t: number): unknown;
}

export interface AudioNodeLike {
  connect(dest: AudioNodeLike): unknown;
  disconnect(): void;
}

export interface GainNodeLike extends AudioNodeLike {
  gain: AudioParamLike;
}

export interface AudioBufferLike {
  duration: number;
  sampleRate: number;
  getChannelData(ch: number): Float32Array;
}

export interface ScheduledSourceLike extends AudioNodeLike {
  start(when?: number, offset?: number): void;
  stop(when?: number): void;
  onended: ((e: unknown) => void) | null | undefined;
}

export interface BufferSourceLike extends ScheduledSourceLike {
  buffer: AudioBufferLike | null;
  playbackRate: AudioParamLike;
}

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

/** An AudioBuffer the app fills itself (the plucked-string voice renders its waveforms in JS) */
export interface PcmBufferLike extends AudioBufferLike {
  copyToChannel(source: Float32Array<ArrayBuffer>, channelNumber: number): void;
}

/** What the plucked-string voice needs: make buffers, play them through a gain */
export interface BufferContextLike {
  readonly currentTime: number;
  readonly sampleRate: number;
  createBuffer(numberOfChannels: number, length: number, sampleRate: number): PcmBufferLike;
  createBufferSource(): BufferSourceLike;
  createGain(): GainNodeLike;
}
