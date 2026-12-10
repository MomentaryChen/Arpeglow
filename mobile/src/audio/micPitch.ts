/**
 * Microphone pitch on the phone, the same rules as the web page.
 * react-native-audio-api delivers PCM; midi-core's pitchInput turns a steady
 * pitch into note on / off. This module sounds the built-in piano itself and
 * feeds MidiHub as source 'mic', so the engine does not sound it a second time.
 * Audio stays on the device.
 */
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { AudioRecorder } from 'react-native-audio-api';
import { estimatePitch, PitchTracker, type NoteEdge, type PitchFrame } from '@arpeglow/midi-core/pitchInput'; // pragma: allowlist secret
import { midiHub } from '../midi/hub';
import { playerContext, pianoSamples } from './context';
import { Player } from './player';

export type MicStatus = 'off' | 'starting' | 'on' | 'denied' | 'error';

export interface MicState {
  status: MicStatus;
  error: string | null;
  /** sound the built-in piano for the detected note */
  monitor: boolean;
  pitch: number | null;
  cents: number;
  held: number | null;
}

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export const pitchName = (p: number) => `${NAMES[((p % 12) + 12) % 12]}${Math.floor(p / 12) - 1}`;

export function centsText(cents: number): string {
  if (cents === 0) return '準';
  return cents > 0 ? `高 ${cents}` : `低 ${-cents}`;
}

let state: MicState = { status: 'off', error: null, monitor: true, pitch: null, cents: 0, held: null };
const listeners = new Set<() => void>();

function patch(next: Partial<MicState>) {
  state = { ...state, ...next };
  for (const fn of listeners) fn();
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export function useMic(): MicState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

let player: Player | null = null;
function getPlayer(): Player {
  if (!player) {
    player = new Player(playerContext());
    const mine = player;
    void pianoSamples().then((piano) => {
      if (player === mine && piano) mine.setPiano(piano);
    });
  }
  return player;
}

interface Engine {
  tracker: PitchTracker;
  sounded: Set<number>;
}

let engine: Engine | null = null;
let recorder: AudioRecorder | null = null;
let appSub: { remove(): void } | null = null;
let token = 0;

function applyEdges(eng: Engine, edges: NoteEdge[]) {
  const sound = state.monitor ? getPlayer() : null;
  const now = performance.now();
  for (const e of edges) {
    if (e.type === 'on') {
      if (sound) {
        sound.liveOn(e.pitch, e.velocity / 127);
        eng.sounded.add(e.pitch);
      }
      midiHub().handle([0x90, e.pitch, e.velocity], now, 'mic');
    } else {
      if (eng.sounded.delete(e.pitch)) player?.liveOff(e.pitch);
      midiHub().handle([0x80, e.pitch, 0], now, 'mic');
    }
  }
}

function publish(eng: Engine) {
  const r = eng.tracker.reading();
  if (r.pitch === state.pitch && r.cents === state.cents && r.held === state.held) return;
  patch({ pitch: r.pitch, cents: r.cents, held: r.held });
}

function pushFrame(frame: PitchFrame) {
  if (!engine) return;
  applyEdges(engine, engine.tracker.push(frame));
  publish(engine);
}

function releaseAll() {
  if (!engine) return;
  applyEdges(engine, engine.tracker.reset());
  publish(engine);
}

function denied(message: string): boolean {
  return /denied|permission|authorized|privacy|not allowed/i.test(message);
}

/** Open the microphone. The tap is the user gesture the OS uses for the permission prompt. */
export async function startMic() {
  if (state.status === 'on' || state.status === 'starting') return;
  const my = ++token;
  patch({ status: 'starting', error: null });
  releaseAll();
  engine = { tracker: new PitchTracker(), sounded: new Set() };
  const rec = new AudioRecorder({ iosVoiceProcessing: false, androidInputPreset: 'unprocessed' });
  recorder = rec;
  rec.onError((err) => {
    if (my !== token) return;
    const message = err.message || '麥克風中斷';
    // stopMic clears the error; put the message back so the button can show why it closed
    stopMic();
    patch({ status: denied(message) ? 'denied' : 'error', error: message });
  });
  const ready = rec.onAudioReady({ sampleRate: 16000, bufferLength: 1024, channelCount: 1 }, (event) => {
    if (my !== token || !engine) return;
    const channel = event.buffer.getChannelData(0);
    const data = event.numFrames > 0 && event.numFrames < channel.length ? channel.subarray(0, event.numFrames) : channel;
    if (data.length < 64) return;
    const est = estimatePitch(data, event.buffer.sampleRate);
    pushFrame({ hz: est.hz, confidence: est.confidence, rms: est.rms, nowMs: performance.now() });
  });
  if (ready.status === 'error') {
    if (my !== token) return;
    stopMic();
    patch({ status: 'error', error: ready.message || '無法聽麥克風' });
    return;
  }
  try {
    const started = await rec.start();
    if (my !== token) return;
    if (started.status === 'error') {
      const message = started.message || '無法開啟麥克風';
      stopMic();
      patch({ status: denied(message) ? 'denied' : 'error', error: message });
      return;
    }
  } catch (e) {
    if (my !== token) return;
    const message = e instanceof Error ? e.message : '無法開啟麥克風';
    stopMic();
    patch({ status: denied(message) ? 'denied' : 'error', error: message });
    return;
  }
  appSub = AppState.addEventListener('change', (next) => {
    if (next !== 'active') stopMic();
  });
  patch({ status: 'on', error: null, pitch: null, cents: 0, held: null });
}

export function stopMic() {
  token++;
  appSub?.remove();
  appSub = null;
  const rec = recorder;
  recorder = null;
  if (rec) {
    rec.clearOnAudioReady();
    rec.clearOnError();
    void rec.stop();
  }
  releaseAll();
  engine = null;
  player?.liveAllOff();
  if (state.status !== 'off' || state.pitch != null || state.held != null || state.error != null) {
    patch({ status: 'off', error: null, pitch: null, cents: 0, held: null });
  }
}

export function setMicMonitor(on: boolean) {
  patch({ monitor: on });
  if (!engine) return;
  if (!on) {
    for (const pitch of engine.sounded) player?.liveOff(pitch);
    engine.sounded.clear();
    return;
  }
  const held = engine.tracker.reading().held;
  if (held != null) {
    getPlayer().liveOn(held, 0.7);
    engine.sounded.add(held);
  }
}
