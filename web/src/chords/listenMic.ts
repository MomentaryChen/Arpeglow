/**
 * 「聽我彈」的麥克風：只在練習模式、使用者按了才開；接在跟彈的 AudioContext 上
 * （跟節拍器、和弦聲同一個時鐘，起音時間才能直接跟拍子比）。
 *
 * 錄音走 AudioWorklet（listenCapture.worklet.js，把取樣連同 currentFrame 送回來）；
 * 瀏覽器沒有 AudioWorklet 時退回 AnalyserNode，每 20 ms 讀一次最新的波形，
 * 用 currentTime 推算新進來的是哪一段（時間比較不準，約差一個 render quantum）。
 * 起音偵測在主執行緒（listenOnset.ts，每秒約 188 次 1024 點 FFT）。
 *
 * 聲音只在這台裝置上即時分析：不錄成檔案、不存、不上傳。麥克風不接到喇叭。
 */
// 一定要是獨立的檔案（不要被內嵌成 data: 網址）：AudioWorklet 從同一個網站載入最穩
import captureUrl from './listenCapture.worklet.js?url&no-inline';
import { getMessages } from '../i18n';
import { listenMicMessages } from './listenMic.messages';
import { OnsetDetector, type Onset } from './listenOnset';

export type ListenMode = 'worklet' | 'analyser';

export interface ListenHandle {
  mode: ListenMode;
  stop(): void;
}

/** 要給使用者看的句子：listenMic.messages 的 errors[code]。noAudio 是音訊本身啟動不了（kind 算 unsupported） */
export type MicErrorCode = 'denied' | 'insecure' | 'notFound' | 'unsupported' | 'noAudio' | 'other';

/** message 是丟出當下的語言；會留在畫面上的請存 code，顯示時再查 */
export class MicError extends Error {
  readonly kind: Exclude<MicErrorCode, 'noAudio'>;
  constructor(readonly code: MicErrorCode) {
    super(getMessages(listenMicMessages).errors[code]);
    this.kind = code === 'noAudio' ? 'unsupported' : code;
  }
}

function toMicError(e: unknown): MicError {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') return new MicError('denied');
  if (name === 'SecurityError') return new MicError('insecure');
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return new MicError('notFound');
  return new MicError('other');
}

const loaded = new WeakSet<BaseAudioContext>();

/**
 * 開始聽。onOnset 收到的 time 是 AudioContext 的時間（秒），還沒減掉延遲。
 * 失敗時丟 MicError。呼叫端一定要在不用的時候 stop()（換到試聽、離開頁面、切到背景）。
 */
export async function startListening(
  ctx: AudioContext,
  onOnset: (o: Onset) => void,
  /** 選用：原始取樣也交一份出去（準備卡的「撥一根空弦」量音高、音量用）；不改起音偵測 */
  onSamples?: (samples: Float32Array, sampleRate: number) => void,
): Promise<ListenHandle> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) throw new MicError('unsupported');
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        // 回音消除、降噪、自動增益都會改動刷弦的起音，要原始的聲音
        echoCancellation: { ideal: false },
        noiseSuppression: { ideal: false },
        autoGainControl: { ideal: false },
        channelCount: { ideal: 1 },
      },
    });
  } catch (e) {
    throw toMicError(e);
  }
  const detector = new OnsetDetector(ctx.sampleRate);
  const source = ctx.createMediaStreamSource(stream);
  // 接到靜音輸出，圖才會持續被拉動；使用者聽不到麥克風本身
  const mute = ctx.createGain();
  mute.gain.value = 0;
  mute.connect(ctx.destination);
  let stopped = false;
  const cleanups: (() => void)[] = [];
  const stop = () => {
    if (stopped) return;
    stopped = true;
    for (const fn of cleanups) {
      try {
        fn();
      } catch {}
    }
    try {
      source.disconnect();
    } catch {}
    try {
      mute.disconnect();
    } catch {}
    stream.getTracks().forEach((t) => t.stop());
  };
  const feed = (samples: Float32Array, frame: number) => {
    if (stopped) return;
    for (const o of detector.push(samples, frame)) onOnset(o);
    onSamples?.(samples, ctx.sampleRate);
  };

  if (typeof AudioWorkletNode !== 'undefined' && ctx.audioWorklet) {
    try {
      if (!loaded.has(ctx)) {
        await ctx.audioWorklet.addModule(captureUrl);
        loaded.add(ctx);
      }
      const node = new AudioWorkletNode(ctx, 'arpeglow-capture', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
      node.port.onmessage = (e: MessageEvent<{ frame: number; samples: Float32Array }>) => feed(e.data.samples, e.data.frame);
      source.connect(node);
      node.connect(mute);
      cleanups.push(() => {
        node.port.onmessage = null;
        node.disconnect();
      });
      return { mode: 'worklet', stop };
    } catch (e) {
      console.warn('[chord-listen] AudioWorklet unavailable, using AnalyserNode', e);
    }
  }

  // 退回 AnalyserNode：每 20 ms 讀最新的 2048 個取樣，只取上次讀過之後新進來的部分
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0;
  source.connect(analyser);
  analyser.connect(mute);
  const buf = new Float32Array(analyser.fftSize);
  let lastEnd = -1;
  const timer = window.setInterval(() => {
    const end = Math.round(ctx.currentTime * ctx.sampleRate);
    if (end <= lastEnd) return;
    analyser.getFloatTimeDomainData(buf);
    const fresh = lastEnd < 0 ? buf.length : Math.min(buf.length, end - lastEnd);
    lastEnd = end;
    feed(buf.slice(buf.length - fresh), end - fresh);
  }, 20);
  cleanups.push(() => {
    window.clearInterval(timer);
    analyser.disconnect();
  });
  return { mode: 'analyser', stop };
}
