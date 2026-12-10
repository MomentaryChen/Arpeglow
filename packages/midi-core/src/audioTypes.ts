/**
 * 撥弦音色（stringVoice）與刷弦排程（strummer）用到的那一小部分 Web Audio API，寫成結構型別。
 * 瀏覽器的 AudioContext / BaseAudioContext、App 的 react-native-audio-api（照 Web Audio 規格）都合得上，
 * 單元測試給假的。這個套件不載入 DOM 型別，所以不能直接寫 AudioContext。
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
  /**
   * 參數寫 never：只會被設成「不看參數」的函式。瀏覽器的 onended 收 Event、App 的收別的型別，
   * 寫 unknown 的話瀏覽器的 AudioBufferSourceNode 會對不上（函式參數是反向檢查）。
   */
  onended: ((e: never) => void) | null | undefined;
}

export interface BufferSourceLike extends ScheduledSourceLike {
  buffer: AudioBufferLike | null;
  playbackRate: AudioParamLike;
}

/** 自己填波形的 AudioBuffer（撥弦音色在 JS 裡算好波形） */
export interface PcmBufferLike extends AudioBufferLike {
  copyToChannel(source: Float32Array<ArrayBuffer>, channelNumber: number): void;
}

/** 撥弦音色需要的：做 buffer、透過 gain 播出來 */
export interface BufferContextLike {
  readonly currentTime: number;
  readonly sampleRate: number;
  createBuffer(numberOfChannels: number, length: number, sampleRate: number): PcmBufferLike;
  createBufferSource(): BufferSourceLike;
  createGain(): GainNodeLike;
}
