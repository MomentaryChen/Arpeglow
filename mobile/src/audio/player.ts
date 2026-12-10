/**
 * Playback with piano samples: a port of web's transcribe/player.ts, plus a speed factor.
 *
 * Notes are scheduled in batches (every 100 ms, the next 0.4 s of audio) so a long song doesn't
 * create thousands of nodes at once. Until the samples are loaded (or if loading fails) a simple
 * synth voice is used. The audio clock (ctx.currentTime) is the playback clock, so the waterfall
 * reads `position` from here and stays in sync with what you hear.
 *
 * Not ported (yet): playing the original audio alongside, and sending notes to a MIDI output
 * (midi-core's MidiOutScheduler) — the mobile app has no MIDI output until the expo-midi module lands.
 */
import type { Note } from '@arpeglow/midi-core/note';
import { nearestSample, type PianoSamples } from './samples';
import type { AudioContextLike, AudioNodeLike, GainNodeLike, ScheduledSourceLike } from './types';

/** Audio seconds scheduled ahead */
const LOOKAHEAD_SEC = 0.4;
const TICK_MS = 100;
/** decay time constant after a key is released (s) */
const RELEASE_TAU = 0.12;
/** a key held on the on-screen keyboard rings at most this long (the samples last 4–14 s depending on the register, see web's piano.ts sampleTrim) */
const LIVE_MAX_SEC = 30;
export const MIN_SPEED = 0.25;
export const MAX_SPEED = 2;

export interface Timers {
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(id: unknown): void;
}

const realTimers: Timers = {
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (id) => clearInterval(id as ReturnType<typeof setInterval>),
};

interface Voice {
  g: GainNodeLike;
  node: ScheduledSourceLike;
}

export class Player {
  private master: GainNodeLike;
  private synthBus: GainNodeLike;
  private timer: unknown = null;
  private voices = new Set<ScheduledSourceLike>();
  private notes: Note[] = [];
  private nextIdx = 0;
  /** ctx time startCtx corresponds to song time startSong */
  private startCtx = 0;
  private startSong = 0;
  private duration = 0;
  private piano: PianoSamples | null = null;
  private live = new Map<number, Voice>();
  private rate = 1;
  playing = false;
  onEnded: (() => void) | null = null;

  constructor(
    private ctx: AudioContextLike,
    private timers: Timers = realTimers,
  ) {
    this.master = ctx.createGain();
    // no DynamicsCompressor in react-native-audio-api: leave headroom instead
    this.master.gain.value = 0.7;
    this.master.connect(ctx.destination);
    this.synthBus = ctx.createGain();
    this.synthBus.gain.value = 0.8;
    this.synthBus.connect(this.master);
  }

  setPiano(piano: PianoSamples | null) {
    this.piano = piano;
  }

  get speed(): number {
    return this.rate;
  }

  /** Playback speed (1 = as written). While playing, continues from the current position at the new speed. */
  setSpeed(speed: number) {
    const s = Math.min(MAX_SPEED, Math.max(MIN_SPEED, speed));
    if (s === this.rate) return;
    if (this.playing) {
      const pos = this.position;
      const { notes, duration } = this;
      this.stop(pos);
      this.rate = s;
      void this.play(notes, duration, pos);
    } else {
      this.rate = s;
    }
  }

  /** Song position (seconds) */
  get position(): number {
    if (!this.playing) return this.startSong;
    const t = this.startSong + Math.max(0, this.ctx.currentTime - this.startCtx) * this.rate;
    return Math.min(this.duration, t);
  }

  /** ctx time at which song time `t` sounds */
  private ctxTime(t: number): number {
    return this.startCtx + (t - this.startSong) / this.rate;
  }

  /** Start playing at `from` seconds; stops by itself at `duration`. notes must be sorted by start. */
  async play(notes: Note[], duration: number, from: number) {
    this.stop();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.notes = notes;
    this.duration = duration;
    this.startSong = Math.max(0, Math.min(from, duration));
    this.startCtx = this.ctx.currentTime + 0.05;
    // starting mid-song: skip notes that have ended (stragglers are skipped in schedule)
    this.nextIdx = notes.findIndex((n) => n.start + n.duration > this.startSong);
    if (this.nextIdx < 0) this.nextIdx = notes.length;
    this.playing = true;
    this.schedule();
    this.timer = this.timers.setInterval(() => this.schedule(), TICK_MS);
  }

  /** Stop; `at` sets the position afterwards (default: where it stopped) */
  stop(at?: number) {
    const pos = at ?? this.position;
    if (this.timer !== null) this.timers.clearInterval(this.timer);
    this.timer = null;
    for (const v of this.voices) {
      try {
        v.stop();
      } catch {
        /* not started */
      }
    }
    this.voices.clear();
    this.playing = false;
    this.startSong = pos;
  }

  /** A key on the on-screen keyboard went down: sound until liveOff */
  liveOn(pitch: number, velocity: number) {
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    this.liveOff(pitch);
    const v = this.voice(this.ctx.currentTime, pitch, velocity, LIVE_MAX_SEC, 0, this.master, false);
    if (v) this.live.set(pitch, v);
  }

  liveOff(pitch: number) {
    const v = this.live.get(pitch);
    if (!v) return;
    this.live.delete(pitch);
    const t = this.ctx.currentTime;
    v.g.gain.cancelScheduledValues(t);
    v.g.gain.setTargetAtTime(0, t, RELEASE_TAU);
    try {
      v.node.stop(t + RELEASE_TAU * 6);
    } catch {
      /* already stopped */
    }
  }

  liveAllOff() {
    for (const p of [...this.live.keys()]) this.liveOff(p);
  }

  /** Exposed for tests: schedule the notes due in the look-ahead window */
  schedule() {
    const pos = this.position;
    if (pos >= this.duration) {
      this.stop(this.duration);
      this.onEnded?.();
      return;
    }
    const horizon = pos + LOOKAHEAD_SEC * this.rate;
    while (this.nextIdx < this.notes.length && this.notes[this.nextIdx].start < horizon) {
      const n = this.notes[this.nextIdx++];
      const offset = Math.max(0, this.startSong - n.start); // > 0: started mid-note
      if (offset >= n.duration) continue; // don't re-attack notes that have ended
      const when = this.ctxTime(Math.max(n.start, this.startSong));
      // at a different speed the key is held for duration / speed; the sample itself plays at pitch
      this.voice(when, n.pitch, n.velocity, (n.duration - offset) / this.rate, offset, this.synthBus, true);
    }
  }

  private voice(when: number, pitch: number, velocity: number, held: number, offset: number, dest: AudioNodeLike, track: boolean): Voice | null {
    const g = this.ctx.createGain();
    let node: ScheduledSourceLike;
    if (this.piano) {
      const s = nearestSample(this.piano, pitch);
      const rate = 2 ** ((pitch - s.pitch) / 12);
      const at = s.offset + offset * rate;
      if (at >= s.buffer.duration) return null; // the sample has decayed already
      const src = this.ctx.createBufferSource();
      src.buffer = s.buffer;
      src.playbackRate.value = rate;
      g.gain.setValueAtTime(0.2 + 0.8 * velocity, when);
      g.gain.setTargetAtTime(0, when + held, RELEASE_TAU);
      src.connect(g);
      src.start(when, at);
      node = src;
    } else {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = 440 * 2 ** ((pitch - 69) / 12);
      const peak = (0.15 + 0.6 * velocity) * 0.45;
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(peak, when + 0.005);
      g.gain.setTargetAtTime(peak * 0.3, when + 0.01, 0.4);
      g.gain.setTargetAtTime(0, when + Math.max(0.05, held), 0.08);
      osc.connect(g);
      osc.start(when);
      node = osc;
    }
    g.connect(dest);
    node.stop(when + held + RELEASE_TAU * 6);
    if (track) this.voices.add(node);
    node.onended = () => {
      this.voices.delete(node);
      g.disconnect();
    };
    return { g, node };
  }

  dispose() {
    this.stop();
    this.liveAllOff();
    this.master.disconnect();
  }
}
