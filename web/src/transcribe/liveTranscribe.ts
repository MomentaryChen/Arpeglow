/**
 * 錄 YouTube 影片聲音時「邊錄邊轉」：錄音一開始就載入模型，錄音中把聲音一段一段餵給模型，
 * 錄完只剩最後一兩個窗口（約 2 秒的聲音）要跑，不用從頭轉一遍。
 *
 * 流程：擷取到的聲音軌 → AudioWorklet（ytCaptureTap.worklet.js，瀏覽器混成單聲道，原取樣率）
 * → Resampler（22050 Hz，含抗混疊濾波）→ WindowStream（與套件 evaluateModel 相同的窗口）
 * → ModelStream（worker 裡逐窗口推論）。結果與整段一次轉的相同（只差在重新取樣的實作）。
 *
 * 這只是加速：AudioWorklet 不能用、AudioContext 起不來、中間掉了聲音、模型出錯、
 * 長度跟錄音檔對不上，錄完都改走原本的整段轉譜（MediaRecorder 的錄音檔照樣錄）。
 * 聲音只放在記憶體：只留還沒湊成窗口的一小段，窗口交給 worker 後就不再持有，不存檔也不上傳。
 * AudioContext 用全站共用的那一個（預設取樣率；Firefox 不允許把不同取樣率的聲音軌接進 AudioContext），用完不關。
 */
/* eslint-disable arpeglow/han-text -- 這個檔案的中文都只寫進 console */
import tapUrl from './ytCaptureTap.worklet.js?url&no-inline';
import { getAudioContext } from './audio';
import { ModelStream, type RawOutput } from './engine';
import { MODEL_SAMPLE_RATE, Resampler, windowCount, windowsToSeconds, WindowStream } from './streamWindows';
import { estimateLag, shiftActivations } from './liveAlign';
import { FRAMES_PER_SECOND } from './engine';

/** AudioContext 恢復、載入 worklet 最多等多久；超過就不邊錄邊轉（錄音照常開始） */
const SETUP_TIMEOUT_MS = 2000;
/** 停止錄音時等 worklet 把最後一段送回來的上限 */
const FLUSH_TIMEOUT_MS = 1000;
/** 邊錄邊轉收到的長度與錄音檔解碼後的長度最多差多少秒；差更多代表中間掉了聲音，改走整段轉譜 */
const MAX_LENGTH_DRIFT_SEC = 1;
/** 擷取中掉的聲音（以靜音補上）合計超過這個長度，就不用邊錄邊轉的結果 */
const MAX_GAP_SEC = 0.25;
/** 對齊時間軸用：保留開頭與結尾各幾秒（22050 Hz）跟錄音檔比對 */
const ALIGN_HEAD_SEC = 10;
const ALIGN_TAIL_SEC = 10;
/** 兩邊起點最多可能差多少秒 */
const ALIGN_MAX_LAG_SEC = 0.5;
/** 結尾的位移跟開頭差超過這麼多樣本（約 2 個 frame），代表中間掉了聲音，改走整段轉譜 */
const ALIGN_MAX_DRIFT_SAMPLES = 512;
/** 開頭或結尾對不出來（例如是靜音）時，只能看長度：長度差要在這之內 */
const UNVERIFIED_LENGTH_DRIFT_SEC = 0.3;
/** 錄音中 AudioContext 的時間比實際時間慢了超過這麼多秒，代表聲音在掉，提早停止邊錄邊轉 */
const MAX_CLOCK_LAG_SEC = 0.25;
/** 保持 AudioContext 有輸出的直流訊號（-120 dB，聽不到）。見 keepAlive 的說明 */
const KEEP_ALIVE_LEVEL = 1e-6;

export interface LiveStatus {
  /** 模型載好、開始轉了 */
  ready: boolean;
  /** 前面幾秒已經轉好 */
  transcribedSec: number;
}

export interface LiveTranscription {
  /** 狀態改變時呼叫（窗口跑完、模型載好） */
  onStatus: ((s: LiveStatus) => void) | null;
  /** 錄音停止：不再收新的聲音（等 worklet 把手上剩下的送回來） */
  stop(): Promise<void>;
  /**
   * 錄完後取得結果。original：錄音檔解碼後的聲音，用來確認長度（中間沒有掉聲音）與對齊時間軸。
   * 回傳 null 代表沒辦法用邊錄邊轉的結果，請改走整段轉譜。signal abort 時以 AbortError 結束。
   */
  finish(original: AudioBuffer, signal: AbortSignal, onProgress: (p: number) => void): Promise<RawOutput | null>;
  /** 丟掉（離開頁面、取消）；重複呼叫沒關係 */
  discard(): void;
}

const loaded = new WeakSet<BaseAudioContext>();

function timeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    );
  });
}

/**
 * 接上擷取到的聲音軌並開始載入模型。要在錄音器 start() 之前呼叫，回傳後立刻 start（兩邊的時間軸才對得齊）。
 * 這個瀏覽器做不到時回傳 null（照常錄音，錄完整段轉譜）。
 */
export async function startLiveTranscription(tracks: MediaStreamTrack[]): Promise<LiveTranscription | null> {
  if (typeof AudioWorkletNode === 'undefined') return null;
  let ctx: AudioContext;
  try {
    ctx = getAudioContext();
    if (!ctx.audioWorklet) return null;
    if (ctx.state !== 'running') await timeout(ctx.resume(), SETUP_TIMEOUT_MS);
    if (ctx.state !== 'running') return null;
    if (!loaded.has(ctx)) {
      await timeout(ctx.audioWorklet.addModule(tapUrl), SETUP_TIMEOUT_MS);
      loaded.add(ctx);
    }
  } catch (e) {
    console.warn('[yt-capture] 無法邊錄邊轉，錄完後整段轉譜', e);
    return null;
  }

  // 錄音一開始就載入模型（worker + WebGL 暖機），錄完時通常早已載好
  const model = new ModelStream();
  const resampler = new Resampler(ctx.sampleRate, MODEL_SAMPLE_RATE);
  const windows = new WindowStream();
  let inputSamples = 0;
  /** 開頭幾秒的 22050 Hz 聲音，錄完時跟錄音檔比對起點 */
  let head: Float32Array | null = new Float32Array(ALIGN_HEAD_SEC * MODEL_SAMPLE_RATE);
  let headLen = 0;
  /** 最後幾秒（環狀），錄完時跟錄音檔的結尾比對，確認中間沒有掉聲音 */
  let tail: Float32Array | null = new Float32Array((ALIGN_TAIL_SEC + 2 * ALIGN_MAX_LAG_SEC) * MODEL_SAMPLE_RATE);
  /** 已經重新取樣好的總樣本數 */
  let modelSamples = 0;
  const keep = (x: Float32Array) => {
    if (head && headLen < head.length) {
      const n = Math.min(x.length, head.length - headLen);
      head.set(x.subarray(0, n), headLen);
      headLen += n;
    }
    if (tail) {
      const src = x.length > tail.length ? x.subarray(x.length - tail.length) : x;
      const start = (modelSamples + x.length - src.length) % tail.length;
      const first = Math.min(src.length, tail.length - start);
      tail.set(src.subarray(0, first), start);
      tail.set(src.subarray(first), 0);
    }
    modelSamples += x.length;
  };
  /** 從環狀緩衝取出第 from 個樣本起的 n 個（必須還在緩衝裡） */
  const tailSlice = (from: number, n: number): Float32Array | null => {
    if (!tail || from < modelSamples - tail.length || from + n > modelSamples || n <= 0) return null;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = tail[(from + i) % tail.length];
    return out;
  };
  let broken = false;
  /** worklet 補上靜音的總長度（秒） */
  let gapSec = 0;
  let stopped = false;
  let discarded = false;
  let onFlushed: (() => void) | null = null;

  let source: MediaStreamAudioSourceNode;
  let node: AudioWorkletNode;
  let mute: GainNode;
  let keepAlive: ConstantSourceNode;
  try {
    source = ctx.createMediaStreamSource(new MediaStream(tracks));
    // channelCount 1 + explicit：由瀏覽器混成單聲道，與整段轉譜時 OfflineAudioContext 的混音方式相同
    node = new AudioWorkletNode(ctx, 'arpeglow-yt-tap', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 1,
      channelCountMode: 'explicit',
      channelInterpretation: 'speakers',
    });
    mute = ctx.createGain();
    mute.gain.value = 0;
    // Chrome 的 AudioContext 輸出一直是全靜音時，約 30 秒後會改用計時器驅動的假輸出裝置，
    // 忙碌時它跑得比實際時間慢，MediaStreamSource 收進來的聲音就會被丟掉（實測一分鐘掉 1–8 秒）。
    // 錄音期間送一個聽不到的直流訊號到喇叭，讓它維持真的輸出
    keepAlive = ctx.createConstantSource();
    keepAlive.offset.value = KEEP_ALIVE_LEVEL;
  } catch (e) {
    console.warn('[yt-capture] 無法邊錄邊轉，錄完後整段轉譜', e);
    model.cancel();
    return null;
  }

  const live: LiveTranscription = {
    onStatus: null,
    stop,
    finish,
    discard,
  };
  const status = (): LiveStatus => ({
    ready: model.ready,
    transcribedSec: Math.min(windowsToSeconds(model.windowsDone), inputSamples / ctx.sampleRate),
  });
  model.onChange = () => {
    if (!discarded && !stopped) live.onStatus?.(status());
  };

  const feed = (samples: Float32Array) => {
    if (stopped || discarded || broken) return;
    inputSamples += samples.length;
    const x = resampler.push(samples);
    keep(x);
    for (const w of windows.push(x)) model.push(w);
  };

  node.port.onmessage = (e: MessageEvent<{ samples?: Float32Array; gap?: number; flushed?: boolean }>) => {
    const m = e.data;
    if (m.samples) feed(m.samples);
    if (m.gap) {
      // 中間掉了聲音（例如音訊執行緒來不及跑）：worklet 已補上靜音；掉太多就錄完改走整段轉譜（錄音檔沒有掉）
      gapSec += Math.abs(m.gap) / ctx.sampleRate;
      if (m.gap < 0 || gapSec > MAX_GAP_SEC) markBroken(`擷取的聲音掉了 ${gapSec.toFixed(2)} 秒`);
    }
    if (m.flushed) onFlushed?.();
  };

  /** 錄音中出了問題：不再餵模型（錄完改走整段轉譜），worker 裡已經累積的先丟掉 */
  function markBroken(why: string) {
    if (broken) return;
    broken = true;
    console.warn(`[yt-capture] ${why}，錄完後整段轉譜`);
    model.cancel();
  }

  // AudioContext 的時間跟實際時間比：慢下來代表收進來的聲音在掉
  const wall0 = performance.now();
  const ctx0 = ctx.currentTime;
  const clockCheck = setInterval(() => {
    const lag = (performance.now() - wall0) / 1000 - (ctx.currentTime - ctx0);
    if (lag > MAX_CLOCK_LAG_SEC) markBroken(`AudioContext 比實際時間慢了 ${lag.toFixed(2)} 秒`);
  }, 1000);

  function disconnect() {
    clearInterval(clockCheck);
    node.port.onmessage = null;
    try {
      keepAlive.stop();
    } catch {}
    for (const n of [source, node, mute, keepAlive]) {
      try {
        n.disconnect();
      } catch {}
    }
  }

  let stopping: Promise<void> | null = null;
  function stop(): Promise<void> {
    if (discarded) return Promise.resolve();
    stopping ??= (async () => {
      await timeout(
        new Promise<void>((resolve) => {
          onFlushed = resolve;
          node.port.postMessage('flush');
        }),
        FLUSH_TIMEOUT_MS,
      ).catch(() => (broken = true));
      stopped = true;
      disconnect();
    })();
    return stopping;
  }

  async function finish(original: AudioBuffer, signal: AbortSignal, onProgress: (p: number) => void): Promise<RawOutput | null> {
    if (discarded) return null;
    await stop();
    const recordedSec = original.duration;
    const capturedSec = inputSamples / ctx.sampleRate;
    const lengthDrift = Math.abs(capturedSec - recordedSec);
    const fallback = (why: string) => {
      console.warn(`[yt-capture] ${why}，改為整段轉譜`);
      discard();
      return null;
    };
    if (broken || model.failed) return fallback('邊錄邊轉沒有完成');
    if (lengthDrift > MAX_LENGTH_DRIFT_SEC)
      return fallback(`邊錄邊轉收到 ${capturedSec.toFixed(2)} 秒、錄音檔 ${recordedSec.toFixed(2)} 秒`);
    // 補完最後的重新取樣與結尾的窗口（不滿的部分補 0）
    const last = resampler.flush();
    keep(last);
    for (const w of windows.push(last)) model.push(w);
    for (const w of windows.finish()) model.push(w);
    // 模型跑最後幾個窗口的同時，比對開頭與結尾的時間軸
    const align = alignment(original);
    if (align.drift !== null && Math.abs(align.drift) > ALIGN_MAX_DRIFT_SAMPLES)
      return fallback(`邊錄邊轉的結尾比開頭多偏了 ${((align.drift / MODEL_SAMPLE_RATE) * 1000).toFixed(0)} ms`);
    if (align.drift === null && lengthDrift > UNVERIFIED_LENGTH_DRIFT_SEC)
      return fallback(`邊錄邊轉收到 ${capturedSec.toFixed(2)} 秒、錄音檔 ${recordedSec.toFixed(2)} 秒`);
    const shift = align.shift;
    const total = windowCount(windows.nSamples);
    const report = () => onProgress(Math.min(1, model.windowsDone / total));
    model.onChange = report;
    report();
    try {
      return shiftActivations(await model.finish(windows.nSamples, signal), shift);
    } catch (e) {
      if ((e as Error).name === 'AbortError' || signal.aborted) throw e;
      console.warn('[yt-capture] 邊錄邊轉失敗，改為整段轉譜', e);
      return null;
    } finally {
      discarded = true;
      model.onChange = null;
    }
  }

  /** original 第 fromSec 秒起 n 秒的聲音，混成單聲道並轉成 22050 Hz */
  function originalSegment(original: AudioBuffer, fromSec: number, secs: number): Float32Array {
    const rate = original.sampleRate;
    const from = Math.max(0, Math.floor(fromSec * rate));
    const n = Math.max(0, Math.min(original.length - from, Math.ceil(secs * rate)));
    const mono = new Float32Array(n);
    for (let c = 0; c < original.numberOfChannels; c++) {
      const ch = original.getChannelData(c);
      for (let i = 0; i < n; i++) mono[i] += ch[from + i] / original.numberOfChannels;
    }
    const r = new Resampler(rate, MODEL_SAMPLE_RATE);
    const a = r.push(mono);
    const b = r.flush();
    const out = new Float32Array(a.length + b.length);
    out.set(a);
    out.set(b, a.length);
    return out;
  }

  /**
   * 比對開頭與結尾：shift = 邊錄邊轉比錄音檔晚幾個 frame（找不到時 0）；
   * drift = 結尾的位移減開頭的位移（樣本數），不是 0 代表中間掉了聲音；對不出來時 null。
   */
  function alignment(original: AudioBuffer): { shift: number; drift: number | null } {
    const maxLag = Math.round(ALIGN_MAX_LAG_SEC * MODEL_SAMPLE_RATE);
    const live = head!.subarray(0, headLen);
    const headFound = estimateLag(live, originalSegment(original, 0, ALIGN_HEAD_SEC + ALIGN_MAX_LAG_SEC), maxLag);
    head = null;
    const headLag = headFound?.lag ?? 0;

    // 結尾：錄音檔最後 ALIGN_TAIL_SEC 秒（避開最後 0.3 秒），對照邊錄邊轉同一段（依開頭的位移）
    let drift: number | null = null;
    const tailFrom = original.duration - ALIGN_TAIL_SEC;
    if (headFound && tailFrom > ALIGN_HEAD_SEC / 2) {
      const ref = originalSegment(original, tailFrom, ALIGN_TAIL_SEC - 0.3);
      const seg = tailSlice(Math.round(tailFrom * MODEL_SAMPLE_RATE) + headLag, ref.length);
      const tailFound = seg && estimateLag(seg, ref, maxLag);
      if (tailFound) drift = tailFound.lag;
    }
    tail = null;

    const frames = Math.round((headLag / MODEL_SAMPLE_RATE) * FRAMES_PER_SECOND);
    console.info(
      `[yt-capture] 邊錄邊轉比錄音檔晚 ${((headLag / MODEL_SAMPLE_RATE) * 1000).toFixed(1)} ms` +
        `（${headFound ? `相似度 ${headFound.score.toFixed(2)}` : '開頭對不出來'}），移動 ${frames} 個 frame；` +
        `結尾${drift === null ? '對不出來' : `再偏 ${((drift / MODEL_SAMPLE_RATE) * 1000).toFixed(1)} ms`}`,
    );
    return { shift: frames, drift };
  }

  function discard() {
    if (discarded) return;
    head = null;
    tail = null;
    discarded = true;
    stopped = true;
    disconnect();
    model.cancel();
  }

  // 最後才接上：從這裡開始收聲音，呼叫端緊接著讓錄音器 start()
  source.connect(node);
  node.connect(mute);
  mute.connect(ctx.destination);
  keepAlive.connect(ctx.destination);
  keepAlive.start();
  return live;
}
