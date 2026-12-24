/**
 * 用麥克風彈一個音（人聲、口哨、直笛、單音弦樂）。
 * 音高判斷在 midi-core 的 pitchInput；這裡只負責錄音，並把 note on / off
 * 送進 midiHub()（來源 'mic'）。內建鋼琴自己發聲，監聽實體琴的那段會跳過 'mic'。
 * 聲音留在瀏覽器裡，不上傳。
 */
import { useSyncExternalStore } from 'react';
import { estimatePitch, PitchTracker, type NoteEdge, type PitchFrame } from '@arpeglow/midi-core/pitchInput'; // pragma: allowlist secret
import { getAudioContext } from './audio';
import { midiHub } from './midiAccess';
import { loadPiano } from './piano';
import { Player } from './player';
import { getMessages } from '../i18n';
import { midiDevicePanelMessages } from './midiDevicePanel.messages';

const MONITOR_KEY = 'yt2midi.micMonitor';
/** 兩次分析的最短間隔。穩定時間約 70 ms，再密也不會更早送出 note on */
const HOP_MS = 32;
const FFT = 2048;

export type MicStatus = 'off' | 'requesting' | 'on' | 'denied' | 'unsupported';
/** 開不了的原因（準備卡顯示對應的說明用）；沒有錯誤是 null */
export type MicErrorKind = 'denied' | 'insecure' | 'notFound' | 'unsupported' | 'other';

/** 開不了的說明，用目前的語言：在 render 時呼叫 */
export const micErrorText = (kind: MicErrorKind): string => getMessages(midiDevicePanelMessages).micErrors[kind];

export interface MicPitchState {
  status: MicStatus;
  /** errorKind 的說明，失敗當下的語言。畫面上用 micErrorText(errorKind)，換語言時才會跟著換 */
  error: string | null;
  errorKind: MicErrorKind | null;
  /** 用內建鋼琴把偵測到的音彈出來 */
  monitor: boolean;
  /** 最近聽到的音；安靜時是 null */
  pitch: number | null;
  cents: number;
  rms: number;
  /** 已經送出 note on 的音 */
  held: number | null;
  /** 開麥克風以來送出 note on 的次數（每聽到一個新的音加一；準備卡的「聽到了」用） */
  onsets: number;
}

function loadMonitor(): boolean {
  try {
    return localStorage.getItem(MONITOR_KEY) !== '0';
  } catch {
    return true;
  }
}

let state: MicPitchState = {
  status: 'off',
  error: null,
  errorKind: null,
  monitor: typeof localStorage === 'undefined' ? true : loadMonitor(),
  pitch: null,
  cents: 0,
  rms: 0,
  held: null,
  onsets: 0,
};
const listeners = new Set<() => void>();

function patch(next: Partial<MicPitchState>) {
  state = { ...state, ...next };
  for (const fn of listeners) fn();
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const getState = () => state;

/** 現在的狀態（事件處理用，不訂閱） */
export function micPitchState(): MicPitchState {
  return state;
}

export function useMicPitch(): MicPitchState {
  return useSyncExternalStore(subscribe, getState, getState);
}

let player: Player | null = null;
function getPlayer(): Player {
  if (!player) {
    const ctx = getAudioContext();
    player = new Player(ctx);
    const mine = player;
    loadPiano(ctx).then(
      (piano) => {
        if (player === mine) mine.setPiano(piano);
      },
      () => {},
    );
  }
  return player;
}

interface Engine {
  tracker: PitchTracker;
  sounded: Set<number>;
}
let engine: Engine | null = null;

interface Live {
  stream: MediaStream;
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
  mute: GainNode;
  buf: Float32Array;
  raf: number;
}
let live: Live | null = null;
let token = 0;

/** 吉他、烏克麗麗用麥克風練節奏時暫停監聽的鋼琴聲：從喇叭放出來會被起音偵測聽成又刷了一下 */
let monitorSuppressed = false;
export function suppressMicMonitor(on: boolean) {
  monitorSuppressed = on;
  if (on && engine) {
    for (const pitch of engine.sounded) player?.liveOff(pitch);
    engine.sounded.clear();
  }
}

function applyEdges(eng: Engine, edges: NoteEdge[]) {
  const sound = state.monitor && !monitorSuppressed ? getPlayer() : null;
  const now = performance.now();
  let onsets = 0;
  for (const e of edges) {
    if (e.type === 'on') {
      onsets++;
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
  if (onsets) patch({ onsets: state.onsets + onsets });
}

function publish(eng: Engine) {
  const r = eng.tracker.reading();
  patch({ pitch: r.pitch, cents: r.cents, rms: r.rms, held: r.held });
}

function pushFrame(frame: PitchFrame) {
  const eng = engine ?? (engine = { tracker: new PitchTracker(), sounded: new Set() });
  applyEdges(eng, eng.tracker.push(frame));
  publish(eng);
}

function releaseAll() {
  if (!engine) return;
  applyEdges(engine, engine.tracker.reset());
  publish(engine);
}

function onVisibility() {
  if (document.hidden) releaseAll();
}

export function setMicMonitor(on: boolean) {
  patch({ monitor: on });
  try {
    localStorage.setItem(MONITOR_KEY, on ? '1' : '0');
  } catch {}
  if (!engine) return;
  if (!on) {
    for (const pitch of engine.sounded) player?.liveOff(pitch);
    engine.sounded.clear();
    return;
  }
  if (monitorSuppressed) return;
  const ctx = getAudioContext();
  const held = engine.tracker.reading().held;
  void ctx.resume().then(() => {
    if (!state.monitor || !engine || held == null || engine.tracker.reading().held !== held) return;
    getPlayer().liveOn(held, 0.7);
    engine.sounded.add(held);
  });
}

function failWith(status: MicStatus, errorKind: MicErrorKind) {
  patch({ status, error: micErrorText(errorKind), errorKind });
}

function fail(e: unknown) {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    failWith('denied', 'denied');
  } else if (name === 'SecurityError') {
    failWith('denied', 'insecure');
  } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    failWith('off', 'notFound');
  } else {
    failWith('off', 'other');
  }
}

/** 使用者按「開啟麥克風」時呼叫。這次點擊同時解除瀏覽器的自動播放限制 */
export async function startMic() {
  if (live || state.status === 'requesting') return;
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    failWith('unsupported', 'unsupported');
    return;
  }
  const my = ++token;
  patch({ status: 'requesting', error: null, errorKind: null });
  let stream: MediaStream | null = null;
  try {
    const ctx = getAudioContext();
    await ctx.resume();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: { ideal: false },
        noiseSuppression: { ideal: false },
        autoGainControl: { ideal: false },
        channelCount: { ideal: 1 },
      },
    });
    if (my !== token) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    releaseAll();
    engine = { tracker: new PitchTracker(), sounded: new Set() };
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = FFT;
    analyser.smoothingTimeConstant = 0;
    // 接到靜音輸出，圖才會持續被拉動；使用者聽不到麥克風本身
    const mute = ctx.createGain();
    mute.gain.value = 0;
    source.connect(analyser);
    analyser.connect(mute);
    mute.connect(ctx.destination);
    const buf = new Float32Array(analyser.fftSize);
    const session: Live = { stream, source, analyser, mute, buf, raf: 0 };
    live = session;
    let last = 0;
    const tick = (now: number) => {
      if (live !== session) return;
      session.raf = requestAnimationFrame(tick);
      if (now - last < HOP_MS) return;
      last = now;
      analyser.getFloatTimeDomainData(buf);
      const est = estimatePitch(buf, ctx.sampleRate);
      pushFrame({ hz: est.hz, confidence: est.confidence, rms: est.rms, nowMs: now });
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', stopMic);
    patch({ status: 'on', error: null, errorKind: null, pitch: null, cents: 0, rms: 0, held: null });
    session.raf = requestAnimationFrame(tick);
  } catch (e) {
    stream?.getTracks().forEach((t) => t.stop());
    // 這次嘗試已經過期（使用者關過，或又開了一次）：不要拆掉新的那一路
    if (my !== token) return;
    if (live) {
      cancelAnimationFrame(live.raf);
      live.source.disconnect();
      live.analyser.disconnect();
      live.mute.disconnect();
      live = null;
    }
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', stopMic);
    releaseAll();
    engine = null;
    fail(e);
  }
}

export function stopMic() {
  token++;
  if (live) {
    cancelAnimationFrame(live.raf);
    live.source.disconnect();
    live.analyser.disconnect();
    live.mute.disconnect();
    live.stream.getTracks().forEach((t) => t.stop());
    live = null;
  }
  document.removeEventListener('visibilitychange', onVisibility);
  window.removeEventListener('pagehide', stopMic);
  releaseAll();
  engine = null;
  if (state.status !== 'off' || state.pitch != null || state.held != null) {
    patch({ status: 'off', error: null, errorKind: null, pitch: null, cents: 0, rms: 0, held: null });
  }
}

/** 開發用：網址帶 ?micmock 時，不開麥克風也能餵音高。正式 build 這段會被拿掉 */
export function micMockEnabled(): boolean {
  return import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('micmock');
}

if (micMockEnabled()) {
  let timer: number | null = null;
  let release: number | null = null;
  const mock = {
    push(frame: { hz: number | null; rms?: number; confidence?: number; nowMs?: number }) {
      if (state.status !== 'on') patch({ status: 'on', error: null, errorKind: null });
      pushFrame({
        hz: frame.hz,
        rms: frame.rms ?? (frame.hz == null ? 0 : 0.08),
        confidence: frame.confidence ?? (frame.hz == null ? 0 : 0.95),
        nowMs: frame.nowMs ?? performance.now(),
      });
    },
    tone(hz: number, ms = 400) {
      if (timer != null) window.clearInterval(timer);
      if (release != null) window.clearTimeout(release);
      const t0 = performance.now();
      timer = window.setInterval(() => {
        const now = performance.now();
        if (now - t0 > ms) {
          if (timer != null) window.clearInterval(timer);
          timer = null;
          mock.push({ hz: null, rms: 0, confidence: 0, nowMs: now });
          release = window.setTimeout(() => {
            release = null;
            mock.push({ hz: null, rms: 0, confidence: 0, nowMs: performance.now() });
          }, 90);
          return;
        }
        mock.push({ hz, nowMs: now });
      }, 30);
    },
  };
  (window as unknown as { micMock: typeof mock }).micMock = mock;
}
