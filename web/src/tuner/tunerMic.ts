/**
 * 調音器的麥克風。跟練習頁的 micPitch 分開：調音不送 MIDI、不用鋼琴發聲（喇叭的聲音
 * 會被麥克風收回去），也要小數點的音分，不要收成半音。
 * 音高判斷在 midi-core 的 tunings（analyzeTunerFrame + TunerSmoother）；這裡只負責錄音。
 * 聲音留在瀏覽器裡，不上傳。
 */
import { useSyncExternalStore } from 'react';
import { analyzeTunerFrame, TunerSmoother } from '@arpeglow/midi-core/tunings';
import { getAudioContext } from '../transcribe/audio';

/** 48 kHz 約 85 ms：吉他 6 弦 E2（82 Hz）有七個週期，讀數才穩 */
const FFT = 4096;
/** 兩次分析的最短間隔 */
const HOP_MS = 40;

export type TunerMicStatus = 'off' | 'requesting' | 'on' | 'denied' | 'unsupported';

/** 開不了麥克風的原因；畫面上的說明在 messages.*.ts 的 micErrors */
export type TunerMicError = 'denied' | 'insecure' | 'notFound' | 'failed' | 'unsupported';

export interface TunerMicState {
  status: TunerMicStatus;
  error: TunerMicError | null;
  /** 平滑後的頻率；沒有聲音時是 null */
  hz: number | null;
  /** 最近一幀的音量（RMS） */
  rms: number;
  /** 正在聽到清楚的音（不是撥完弦後保留的讀數） */
  live: boolean;
  /** 正在播參考音：暫停分析，免得把喇叭的聲音當成你撥的弦 */
  paused: boolean;
}

const OFF: TunerMicState = { status: 'off', error: null, hz: null, rms: 0, live: false, paused: false };
let state: TunerMicState = OFF;
const listeners = new Set<() => void>();

function patch(next: Partial<TunerMicState>) {
  state = { ...state, ...next };
  for (const fn of listeners) fn();
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const getState = () => state;

export function useTunerMic(): TunerMicState {
  return useSyncExternalStore(subscribe, getState, getState);
}

const smoother = new TunerSmoother();

/** 一段取樣進來：估頻率、平滑、更新畫面。真的麥克風和開發用的假音都走這裡 */
function analyze(samples: Float32Array, sampleRate: number, nowMs: number) {
  if (state.paused) return;
  const frame = analyzeTunerFrame(samples, sampleRate);
  const r = smoother.push(frame, nowMs);
  if (r.hz !== state.hz || r.live !== state.live || Math.abs(r.rms - state.rms) > 0.002) {
    patch({ hz: r.hz, rms: r.rms, live: r.live });
  }
}

interface Live {
  stream: MediaStream;
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
  mute: GainNode;
  raf: number;
}
let live: Live | null = null;
let token = 0;

function onVisibility() {
  // 切到背景就關掉：不在畫面上時沒必要一直錄音
  if (document.hidden) stopTuner();
}

function fail(e: unknown) {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    patch({ status: 'denied', error: 'denied' });
  } else if (name === 'SecurityError') {
    patch({ status: 'denied', error: 'insecure' });
  } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    patch({ status: 'off', error: 'notFound' });
  } else {
    patch({ status: 'off', error: 'failed' });
  }
}

/** 使用者按「開啟麥克風」時呼叫 */
export async function startTuner() {
  if (live || state.status === 'requesting') return;
  if (tunerMockEnabled()) {
    smoother.reset();
    patch({ ...OFF, status: 'on', paused: state.paused });
    return;
  }
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    patch({ status: 'unsupported', error: 'unsupported' });
    return;
  }
  const my = ++token;
  patch({ status: 'requesting', error: null });
  let stream: MediaStream | null = null;
  try {
    const ctx = getAudioContext();
    await ctx.resume();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        // 回音消除、降噪、自動增益都會改動波形，調音要原始的聲音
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
    smoother.reset();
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
    const session: Live = { stream, source, analyser, mute, raf: 0 };
    live = session;
    let last = 0;
    const tick = (now: number) => {
      if (live !== session) return;
      session.raf = requestAnimationFrame(tick);
      if (now - last < HOP_MS) return;
      last = now;
      analyser.getFloatTimeDomainData(buf);
      analyze(buf, ctx.sampleRate, now);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', stopTuner);
    patch({ ...OFF, status: 'on', paused: state.paused });
    session.raf = requestAnimationFrame(tick);
  } catch (e) {
    stream?.getTracks().forEach((t) => t.stop());
    if (my !== token) return;
    teardown();
    fail(e);
  }
}

function teardown() {
  if (live) {
    cancelAnimationFrame(live.raf);
    live.source.disconnect();
    live.analyser.disconnect();
    live.mute.disconnect();
    live.stream.getTracks().forEach((t) => t.stop());
    live = null;
  }
  document.removeEventListener('visibilitychange', onVisibility);
  window.removeEventListener('pagehide', stopTuner);
  smoother.reset();
}

/** 關掉麥克風。離開調音頁時一定要呼叫 */
export function stopTuner() {
  token++;
  stopMockTone();
  teardown();
  // 參考音還在播的話，暫停照舊（計時器會恢復）；重新開麥克風也不會聽到它
  if (state !== OFF) patch({ ...OFF, paused: state.paused });
}

// ───────────────────── 播參考音時暫停聆聽 ─────────────────────

let pauseTimer: number | null = null;

/**
 * 從現在起 ms 毫秒內不分析麥克風（播參考音用）。讀數清掉、平滑器重來，
 * 時間到自動恢復（麥克風沒開、沒有幀進來也一樣會恢復）。再呼叫一次會改成新的結束時間。
 */
export function pauseListening(ms: number) {
  if (pauseTimer != null) window.clearTimeout(pauseTimer);
  smoother.reset();
  pauseTimer = window.setTimeout(resumeListening, Math.max(0, ms));
  patch({ paused: true, hz: null, live: false, rms: 0 });
}

/** 馬上恢復分析（參考音提早停、換定弦、離開頁面） */
export function resumeListening() {
  if (pauseTimer != null) window.clearTimeout(pauseTimer);
  pauseTimer = null;
  if (!state.paused) return;
  // 暫停前後的讀數不要接在一起
  smoother.reset();
  patch({ paused: false, hz: null, live: false });
}

/**
 * 開發用：網址帶 ?micmock 時（跟練習頁的 micMock 同一個開關），不開麥克風也能測。
 * 在 console 呼叫 tunerMock.tone(82.41)：合成一段像撥弦的聲音（有泛音、會漸弱），
 * 走跟真的麥克風一樣的 analyzeTunerFrame，所以也測得到低音弦的偵測。正式 build 這段會被拿掉。
 */
export function tunerMockEnabled(): boolean {
  return import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('micmock');
}

let mockTimer: number | null = null;
function stopMockTone() {
  if (mockTimer != null) window.clearInterval(mockTimer);
  mockTimer = null;
}

if (tunerMockEnabled()) {
  const RATE = 48000;
  const HARMONICS = [0.5, 1, 0.8, 0.5, 0.4, 0.3, 0.2];
  const mock = {
    /** 合成撥弦 ms 毫秒（含漸弱），amp 是起音的大小；之後送安靜的幀 */
    tone(hz: number, ms = 1500, amp = 0.15) {
      stopMockTone();
      if (state.status !== 'on') patch({ ...OFF, status: 'on', paused: state.paused });
      const t0 = performance.now();
      const buf = new Float32Array(FFT);
      mockTimer = window.setInterval(() => {
        const now = performance.now();
        const elapsed = (now - t0) / 1000;
        const gain = elapsed * 1000 > ms ? 0 : amp * Math.exp(-1.2 * elapsed);
        const offset = Math.round(elapsed * RATE);
        for (let i = 0; i < FFT; i++) {
          let s = 0;
          for (const [k, g] of HARMONICS.entries()) s += g * Math.sin((2 * Math.PI * hz * (k + 1) * (offset + i)) / RATE + 0.7 * k);
          buf[i] = (gain * s) / 2;
        }
        analyze(buf, RATE, now);
        // 安靜下來、讀數也清掉以後就停
        if (gain === 0 && state.hz == null) stopMockTone();
      }, HOP_MS);
    },
    stop: stopMockTone,
  };
  (window as unknown as { tunerMock: typeof mock }).tunerMock = mock;
}
