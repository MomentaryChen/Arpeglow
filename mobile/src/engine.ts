/**
 * The playback / practice engine behind the player screen. No React and no native imports, so it is
 * unit-tested with a fake audio context and a fake MIDI access.
 *
 * - Listen mode: the Player plays the song with piano samples; the position is the audio clock.
 * - Practice mode (midi-core `Practice`, the same rules as the web app's play-along): the position
 *   advances by itself (no sound) but stops at the next group of notes until they are played on the
 *   piano — a MIDI device through the MidiHub, the on-screen keyboard (source 'screen'),
 *   or microphone pitch (source 'mic'; whoever produces it has already sounded it).
 *   Guitar and ukulele rearrange the song into a melody or chords and are still judged by pitch.
 *   Port of web's PracticePanel.tsx `usePractice`, without React.
 *
 * The UI calls frame() once per display frame (it advances the practice clock) and reads `position`;
 * everything else changes rarely and is published through subscribe() / getSnapshot().
 */
import {
  arrangeForPractice,
  defaultMethod,
  isMethodFor,
  practiceHand,
  type InstrumentId,
  type PracticeMethod,
} from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import { KeyState, liveTransitions, type InputSource, type MidiHub } from '@arpeglow/midi-core/midiDevice'; // pragma: allowlist secret
import type { ParsedMidi } from '@arpeglow/midi-core/midiFile';
import { buildSteps, Practice, type Hand, type PracticeStats } from '@arpeglow/midi-core/practice';
import { Player, type Timers } from './audio/player';
import type { PianoSamples } from './audio/samples';
import type { AudioContextLike } from './audio/types';
import type { FakeMidiAccess } from './midi/fakeAccess';
import { indexNotes, type NoteIndex } from './waterfall/noteWindow';

export interface Song {
  name: string;
  parsed: ParsedMidi;
}

export type Mode = 'listen' | 'practice';

/** On-screen keys have no velocity: a medium-strong fixed one (same as web's SCREEN_VELOCITY) */
export const SCREEN_VELOCITY = 90;
export const SPEEDS = [0.5, 0.75, 1, 1.25] as const;
/** demo player: wait this long (song seconds at speed 1) at a step before "playing" it */
const DEMO_DELAY_SEC = 0.35;
const DEMO_HOLD_MS = 160;

export interface EngineSnapshot {
  mode: Mode;
  /** listen: the player is playing; practice: the clock is running */
  running: boolean;
  speed: number;
  hand: Hand;
  instrument: InstrumentId; // default 'piano'
  method: PracticeMethod; // default 'both'
  /** practice: a demo player plays the expected notes through the fake MIDI device */
  demoPlayer: boolean;
  /** bumped whenever practice state changes (hits, wrong keys, step) so the waterfall can redraw */
  practiceVersion: number;
  finished: boolean;
  stats: PracticeStats | null;
}

export interface EngineDeps {
  ctx: AudioContextLike;
  hub: MidiHub;
  now?: () => number;
  timers?: Timers;
  fake?: () => FakeMidiAccess | null;
}

export class Engine {
  readonly song: Song;
  readonly index: NoteIndex;
  readonly player: Player;
  private hub: MidiHub;
  private now: () => number;
  private fake: () => FakeMidiAccess | null;
  private practice: Practice | null = null;
  private practicePos = 0;
  private lastFrame: number | null = null;
  private deviceKeys = new KeyState();
  private screenHeld = new Set<number>();
  private demoOff: { at: number; pitch: number }[] = [];
  private waitingSince: number | null = null;
  private snap: EngineSnapshot;
  private listeners = new Set<() => void>();
  private unsubs: (() => void)[] = [];

  constructor(song: Song, deps: EngineDeps) {
    this.song = song;
    this.index = indexNotes(song.parsed.notes);
    this.hub = deps.hub;
    this.now = deps.now ?? (() => performance.now());
    this.fake = deps.fake ?? (() => null);
    this.player = new Player(deps.ctx, deps.timers);
    this.player.onEnded = () => this.emit({ running: false });
    this.snap = { mode: 'listen', running: false, speed: 1, hand: 'both', instrument: 'piano', method: 'both', demoPlayer: false, practiceVersion: 0, finished: false, stats: null };
    this.unsubs.push(this.hub.onInput((e, _t, source) => this.onInput(e, source)));
  }

  getSnapshot = (): EngineSnapshot => this.snap;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private emit(patch: Partial<EngineSnapshot>) {
    this.snap = { ...this.snap, ...patch };
    for (const fn of this.listeners) fn();
  }

  private bump() {
    const p = this.practice;
    this.emit({ practiceVersion: this.snap.practiceVersion + 1, finished: !!p?.finished, stats: p ? p.stats(this.now()) : null });
  }

  setPiano(piano: PianoSamples | null) {
    this.player.setPiano(piano);
  }

  get duration(): number {
    return this.song.parsed.duration;
  }

  /** Current song position (seconds) */
  get position(): number {
    return this.snap.mode === 'practice' ? this.practicePos : this.player.position;
  }

  /** The practice state (current step, hits, wrong keys), or null in listen mode */
  get currentPractice(): Practice | null {
    return this.practice;
  }

  /** Practice is stopped at a step, waiting for the player */
  get waiting(): boolean {
    const p = this.practice;
    return !!(p && p.current && this.snap.running && this.practicePos >= p.current.waitAt - 1e-6);
  }

  /** Called once per display frame with a monotonic time in ms. Advances the practice clock. */
  frame(nowMs: number): number {
    const last = this.lastFrame;
    this.lastFrame = nowMs;
    // demo player: release keys it pressed
    if (this.demoOff.length) {
      const fake = this.fake();
      this.demoOff = this.demoOff.filter((d) => {
        if (d.at > nowMs) return true;
        fake?.noteOff(d.pitch);
        return false;
      });
    }
    const p = this.practice;
    if (this.snap.mode !== 'practice' || !p || !this.snap.running) {
      this.waitingSince = null;
      return this.position;
    }
    const dt = last === null ? 0 : Math.min(0.1, Math.max(0, (nowMs - last) / 1000)) * this.snap.speed;
    let pos = p.advance(this.practicePos, dt);
    if (pos >= this.duration) {
      pos = this.duration;
      this.practicePos = pos;
      this.emit({ running: false });
      return pos;
    }
    this.practicePos = pos;
    if (this.waiting) {
      this.waitingSince ??= nowMs;
      if (this.snap.demoPlayer && nowMs - this.waitingSince >= (DEMO_DELAY_SEC / this.snap.speed) * 1000) this.demoPlay(nowMs);
    } else {
      this.waitingSince = null;
    }
    return pos;
  }

  private demoPlay(nowMs: number) {
    const fake = this.fake();
    const step = this.practice?.current;
    if (!fake || !step) return;
    this.waitingSince = null;
    for (const pitch of step.pitches) {
      if (this.practice?.hit.has(pitch)) continue;
      fake.noteOn(pitch, 80);
      this.demoOff.push({ at: nowMs + DEMO_HOLD_MS, pitch });
    }
  }

  // ---------- transport ----------

  /** Play / pause button */
  async toggle() {
    if (this.snap.mode === 'practice') {
      const p = this.practice;
      if (!p) return;
      if (!this.snap.running && p.finished && this.practicePos >= this.duration - 0.1) return this.restartPractice();
      this.lastFrame = null;
      this.emit({ running: !this.snap.running });
      return;
    }
    if (this.player.playing) {
      this.player.stop();
      this.emit({ running: false });
    } else {
      const from = this.player.position >= this.duration - 0.05 ? 0 : this.player.position;
      this.emit({ running: true });
      await this.player.play(this.song.parsed.notes, this.duration, from);
    }
  }

  /** Jump to `sec` (seek bar). Practice restarts its statistics from there, like the web app. */
  seek(sec: number) {
    const t = Math.max(0, Math.min(this.duration, sec));
    if (this.snap.mode === 'practice') {
      this.practice?.seek(t);
      this.practicePos = t;
      this.lastFrame = null;
      this.bump();
      return;
    }
    if (this.player.playing) void this.player.play(this.song.parsed.notes, this.duration, t);
    else this.player.stop(t);
    this.emit({});
  }

  setSpeed(speed: number) {
    this.player.setSpeed(speed);
    this.emit({ speed: this.player.speed });
  }

  // ---------- practice ----------

  startPractice(method: PracticeMethod = this.snap.method) {
    const instrument = this.snap.instrument;
    if (!isMethodFor(instrument, method)) method = defaultMethod(instrument);
    const hand = practiceHand(instrument, method);
    const from = this.position;
    this.player.stop();
    const start = from >= this.duration - 0.1 ? 0 : from;
    const notes = this.song.parsed.notes;
    const arranged = arrangeForPractice(notes, instrument, method);
    const p =
      instrument === 'piano'
        ? new Practice(buildSteps(arranged, hand), hand, notes)
        : new Practice(buildSteps(arranged, 'both'), 'both', arranged);
    p.seek(start);
    this.practice = p;
    this.practicePos = start;
    this.lastFrame = null;
    this.waitingSince = null;
    this.emit({ mode: 'practice', hand, method, running: true });
    this.bump();
  }

  stopPractice() {
    const pos = this.practicePos;
    this.practice = null;
    this.player.stop(pos);
    this.emit({ mode: 'listen', running: false, finished: false, stats: null });
  }

  restartPractice() {
    this.practicePos = 0;
    this.startPractice(this.snap.method);
  }

  chooseHand(hand: Hand) {
    if (this.snap.instrument !== 'piano') return;
    if (this.snap.mode === 'practice') this.startPractice(hand);
    else this.emit({ hand, method: hand });
  }

  chooseInstrument(id: InstrumentId) {
    const method = isMethodFor(id, this.snap.method) ? this.snap.method : defaultMethod(id);
    this.emit({ instrument: id, method, hand: practiceHand(id, method) });
    if (this.snap.mode === 'practice') this.startPractice(method);
  }

  chooseMethod(method: PracticeMethod) {
    if (!isMethodFor(this.snap.instrument, method)) return;
    this.emit({ method, hand: practiceHand(this.snap.instrument, method) });
    if (this.snap.mode === 'practice') this.startPractice(method);
  }

  setDemoPlayer(on: boolean) {
    this.emit({ demoPlayer: on });
  }

  // ---------- keys ----------

  /** On-screen key down: sound it and feed the hub as source 'screen' */
  pressScreenKey(pitch: number) {
    if (this.screenHeld.has(pitch)) return;
    this.screenHeld.add(pitch);
    this.player.liveOn(pitch, SCREEN_VELOCITY / 127);
    this.hub.handle([0x90, pitch, SCREEN_VELOCITY], this.now(), 'screen');
  }

  releaseScreenKey(pitch: number) {
    if (!this.screenHeld.delete(pitch)) return;
    this.player.liveOff(pitch);
    this.hub.handle([0x80, pitch, 0], this.now(), 'screen');
  }

  /** Keys held on the MIDI device or the screen (from the hub) */
  get liveKeys(): Set<number> {
    return this.hub.getSnapshot().sounding;
  }

  private onInput(e: Parameters<Parameters<MidiHub['onInput']>[0]>[0], source: InputSource) {
    // a MIDI device: sound it with the built-in piano (screen and mic already did)
    if (source === 'device') {
      const { on, off } = liveTransitions(this.deviceKeys, e);
      for (const p of off) this.player.liveOff(p);
      if (on) this.player.liveOn(on.pitch, on.velocity);
    }
    const p = this.practice;
    if (!p) return;
    if (e.type === 'noteon') {
      const step = p.current;
      const r = p.press(e.pitch, this.now());
      if (r === 'ignored') return;
      // finished the group before the play line got there: jump to it
      if (r === 'step' && step && step.waitAt > this.practicePos) this.practicePos = step.waitAt;
      if (r !== 'wrong' && !p.finished && !this.snap.running) {
        this.lastFrame = null;
        this.emit({ running: true });
      }
      this.bump();
    } else if (e.type === 'noteoff') {
      if (p.release(e.pitch)) this.bump();
    }
  }

  dispose() {
    for (const u of this.unsubs) u();
    this.unsubs = [];
    for (const p of [...this.screenHeld]) this.releaseScreenKey(p);
    const fake = this.fake();
    for (const d of this.demoOff) fake?.noteOff(d.pitch);
    this.demoOff = [];
    this.player.dispose();
    this.listeners.clear();
  }
}
