/** A fake Web Audio context for unit tests: records what the player scheduled. */
import type { AudioBufferLike, AudioContextLike, BufferContextLike, PcmBufferLike, AudioNodeLike, AudioParamLike, BufferSourceLike, GainNodeLike, OscillatorLike } from '../audio/types';

class Param implements AudioParamLike {
  value = 1;
  events: [string, ...number[]][] = [];
  setValueAtTime(v: number, t: number) {
    this.events.push(['set', v, t]);
  }
  linearRampToValueAtTime(v: number, t: number) {
    this.events.push(['ramp', v, t]);
  }
  setTargetAtTime(v: number, t: number, tau: number) {
    this.events.push(['target', v, t, tau]);
  }
  cancelScheduledValues(t: number) {
    this.events.push(['cancel', t]);
  }
}

class Node implements AudioNodeLike {
  connected: AudioNodeLike[] = [];
  connect(d: AudioNodeLike) {
    this.connected.push(d);
    return d;
  }
  disconnect() {
    this.connected = [];
  }
}

class Source extends Node {
  onended: ((e: unknown) => void) | null | undefined = null;
  when = -1;
  offset: number | undefined;
  stopAt: number | undefined;
  stoppedEarly = false;
  constructor(
    readonly kind: 'buffer' | 'osc',
    private log: Source[],
  ) {
    super();
  }
  start(when = 0, offset?: number) {
    this.when = when;
    this.offset = offset;
    this.log.push(this);
  }
  stop(when?: number) {
    if (when === undefined) this.stoppedEarly = true;
    else this.stopAt = when;
  }
}

export class FakeBufferSource extends Source implements BufferSourceLike {
  buffer: AudioBufferLike | null = null;
  playbackRate = new Param();
}

export class FakeOscillator extends Source implements OscillatorLike {
  type = 'sine';
  frequency = new Param();
}

export class FakeContext implements AudioContextLike, BufferContextLike {
  currentTime = 0;
  sampleRate = 8000;
  /** how many buffers createBuffer made (the plucked-string voice renders into them) */
  buffersMade = 0;
  state = 'running';
  destination = new Node();
  /** every source that was started, in order */
  started: (FakeBufferSource | FakeOscillator)[] = [];
  async resume() {
    this.state = 'running';
  }
  createGain(): GainNodeLike {
    return Object.assign(new Node(), { gain: new Param() });
  }
  createBufferSource() {
    return new FakeBufferSource('buffer', this.started as Source[]);
  }
  createOscillator() {
    return new FakeOscillator('osc', this.started as Source[]);
  }
  createBuffer(_channels: number, length: number, sampleRate: number): PcmBufferLike {
    this.buffersMade++;
    const data = new Float32Array(length);
    return { duration: length / sampleRate, sampleRate, getChannelData: () => data, copyToChannel: (src) => data.set(src.subarray(0, length)) };
  }
}

/** Manual timers: tests call tick() instead of waiting */
export class FakeTimers {
  fns = new Map<number, () => void>();
  private id = 0;
  setInterval(fn: () => void) {
    this.fns.set(++this.id, fn);
    return this.id;
  }
  clearInterval(id: unknown) {
    this.fns.delete(id as number);
  }
  tick() {
    for (const fn of [...this.fns.values()]) fn();
  }
}

/** A sine buffer with `silence` seconds of silence at the start */
export function fakeBuffer(duration = 5, sampleRate = 1000, silence = 0.1): AudioBufferLike {
  const data = new Float32Array(Math.round(duration * sampleRate));
  for (let i = Math.round(silence * sampleRate); i < data.length; i++) data[i] = Math.sin(i) * 0.5;
  return { duration, sampleRate, getChannelData: () => data };
}
