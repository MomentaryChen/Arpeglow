// 這裡刻意不 import tfjs / basic-pitch：模型在 Web Worker（transcribe.worker.ts）裡跑，
// 主執行緒退回方案才動態 import ./inference，TranscribePage 的 chunk 因此不含 tfjs
import { DEFAULT_HARMONIC_PARAMS, frameToTime, suppressHarmonics, toFrameNotes, type Activations } from './postprocess';
import type { NoteParams } from './sourcePresets';
import { Midi } from '@tonejs/midi';
import { encodeMidi, planMidi, type MidiExportOptions } from '@arpeglow/midi-core/midiExport';
import type { Note } from '@arpeglow/midi-core/note';

export type { MidiExportOptions } from '@arpeglow/midi-core/midiExport';
// Note 定義在 @arpeglow/midi-core（與未來的 App 共用）；這裡轉出，既有的 import 不用改
export type { Note } from '@arpeglow/midi-core/note';

/** Basic Pitch 模型要求的取樣率（單聲道） */
export const MODEL_SAMPLE_RATE = 22050;
/** 模型輸出每秒幾個 frame：22050 / 256（FFT hop）取整數 */
export const FRAMES_PER_SECOND = Math.floor(MODEL_SAMPLE_RATE / 256);
/** 太長的音檔會吃光記憶體（尤其手機），原型先限制長度 */
export const MAX_DURATION_SEC = 10 * 60;

/** 模型的原始輸出。後處理參數改變時只要重跑 toNotes，不用重跑模型 */
export type RawOutput = Activations;

// 後處理參數與預設值放在 sourcePresets.ts（不 import tfjs、@tonejs/midi，node 測試載得起來）；這裡轉出，既有的 import 不用改
export { DEFAULT_PARAMS, SUPPRESS_HARMONICS_DEFAULT, type NoteParams } from './sourcePresets';

export interface DecodedAudio {
  /** 原始音訊（原取樣率），給「原音」試聽用 */
  original: AudioBuffer;
  /** 22050 Hz 單聲道，給模型用（runModel 會把它 transfer 給 worker，之後變成空陣列） */
  resampled: Float32Array;
  duration: number;
}

/** 解碼音檔並轉成模型需要的 22050 Hz 單聲道 */
export async function decodeAudio(file: File, ctx: AudioContext): Promise<DecodedAudio> {
  const original = await decodeOriginal(file, ctx);
  return { original, resampled: await resampleForModel(original), duration: original.duration };
}

/** 只解碼（給「原音」試聽）；超過長度上限就丟錯 */
export async function decodeOriginal(file: File, ctx: AudioContext): Promise<AudioBuffer> {
  const bytes = await file.arrayBuffer();
  let original: AudioBuffer;
  try {
    original = await ctx.decodeAudioData(bytes);
  } catch {
    throw new Error('瀏覽器無法解碼這個檔案，請改用 mp3、wav 或 m4a');
  }
  if (original.duration > MAX_DURATION_SEC) {
    throw new Error(`音檔長度 ${Math.round(original.duration / 60)} 分鐘，目前上限是 ${MAX_DURATION_SEC / 60} 分鐘`);
  }
  return original;
}

/** 轉成模型要的 22050 Hz 單聲道 */
export async function resampleForModel(original: AudioBuffer): Promise<Float32Array> {
  // OfflineAudioContext 設成單聲道 + 22050 Hz，render 時瀏覽器會自動混音與重新取樣
  const offline = new OfflineAudioContext(1, Math.ceil(original.duration * MODEL_SAMPLE_RATE), MODEL_SAMPLE_RATE);
  const src = offline.createBufferSource();
  src.buffer = original;
  src.connect(offline.destination);
  src.start();
  const rendered = await offline.startRendering();
  return rendered.getChannelData(0);
}

/* ---------- Worker 通訊協定（transcribe.worker.ts 也用這些型別） ---------- */

export type WorkerRequest =
  | { type: 'load' }
  | { type: 'run'; id: number; audio: Float32Array }
  /** 邊錄邊轉：開一個轉譜，之後依序送窗口（streamWindows.ts 切的），錄完送 stream-end */
  | { type: 'stream-open'; id: number }
  | { type: 'stream-window'; id: number; window: Float32Array }
  /** nSamples：整段的樣本數（22050 Hz），決定結果截在哪裡 */
  | { type: 'stream-end'; id: number; nSamples: number }
  | { type: 'cancel'; id: number };

export type WorkerResponse =
  | { type: 'loaded'; backend: string }
  | { type: 'load-error'; message: string }
  | { type: 'progress'; id: number; p: number }
  /** 邊錄邊轉：已經跑完幾個窗口 */
  | { type: 'stream-progress'; id: number; windows: number }
  | { type: 'result'; id: number; raw: RawOutput }
  | { type: 'error'; id: number; message: string }
  | { type: 'cancelled'; id: number };

/** 送出取消後等 worker 回應的時間；超過就直接 terminate（cpu 後端時迴圈可能不會讓出執行緒） */
const CANCEL_GRACE_MS = 1000;
/** worker 載入模型（含暖機）的上限；worker 內部若卡死（例如 tfjs 在 worker 裡的相容性問題）就改走主執行緒 */
const LOAD_TIMEOUT_MS = 60_000;

const abortError = () => new DOMException('已取消', 'AbortError');

interface Runner {
  backend: string;
  run(audio: Float32Array, onProgress: (p: number) => void, signal: AbortSignal): Promise<RawOutput>;
  /** 開一個邊錄邊轉的轉譜；onWindow 在每個窗口跑完時呼叫（參數是已完成的窗口數） */
  stream(onWindow: (windows: number) => void): Promise<RunnerStream>;
}

/** 一次邊錄邊轉（Runner 那一層） */
interface RunnerStream {
  /** 送一個窗口（會 transfer，呼叫後 window 變成空的） */
  push(window: Float32Array): void;
  /** 全部窗口都送完：等最後幾個跑完，回傳與 runModel 相同的結果 */
  finish(nSamples: number): Promise<RawOutput>;
  /** 中止並釋放（重複呼叫沒關係） */
  cancel(): void;
  /** 失敗時 reject（模型或 worker 出錯）；取消時以 AbortError reject */
  failed: Promise<never>;
}

/** 在 Web Worker 裡跑模型。取消時先請 worker 停下，停不下來就 terminate，下次再重建 */
class WorkerRunner implements Runner {
  backend = 'unknown';
  private worker: Worker | null = null;
  private ready: Promise<string> | null = null;
  private seq = 0;
  /** 已送出取消、但 worker 還沒確認停下的 run id */
  private cancelling: number | null = null;

  /** 建立 worker 並載入模型（含暖機）。回傳 worker 裡 tfjs 實際使用的後端 */
  load(): Promise<string> {
    if (this.ready) return this.ready;
    const worker = new Worker(new URL('./transcribe.worker.ts', import.meta.url), { type: 'module' });
    this.worker = worker;
    const ready = new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        done();
        reject(new Error('轉譜 worker 載入逾時'));
      }, LOAD_TIMEOUT_MS);
      const done = () => {
        clearTimeout(timer);
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
      };
      const onMessage = (e: MessageEvent<WorkerResponse>) => {
        const msg = e.data;
        if (msg.type === 'loaded') resolve(msg.backend);
        else if (msg.type === 'load-error') reject(new Error(msg.message));
        else return;
        done();
      };
      const onError = (e: ErrorEvent) => {
        e.preventDefault();
        done();
        reject(new Error(`無法啟動轉譜 worker：${e.message || '未知錯誤'}`));
      };
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
    });
    this.ready = ready;
    ready.then(
      (backend) => (this.backend = backend),
      () => this.worker === worker && this.terminate(),
    );
    worker.postMessage({ type: 'load' } satisfies WorkerRequest);
    return ready;
  }

  terminate() {
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    this.cancelling = null;
  }

  async run(audio: Float32Array, onProgress: (p: number) => void, signal: AbortSignal): Promise<RawOutput> {
    // 上一次取消的工作還沒停下來：直接重建 worker，不要排在它後面等
    if (this.cancelling !== null) this.terminate();
    await this.load();
    if (signal.aborted) throw abortError();
    const worker = this.worker!;
    const id = ++this.seq;

    return new Promise<RawOutput>((resolve, reject) => {
      const cleanup = () => {
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        signal.removeEventListener('abort', onAbort);
      };
      const onMessage = (e: MessageEvent<WorkerResponse>) => {
        const msg = e.data;
        if (!('id' in msg) || msg.id !== id) return;
        if (msg.type === 'progress') return onProgress(msg.p);
        cleanup();
        if (msg.type === 'result') resolve(msg.raw);
        else if (msg.type === 'error') reject(new Error(msg.message));
        else reject(abortError());
      };
      const onError = (e: ErrorEvent) => {
        // 例如記憶體不足導致 worker 崩潰：重建 worker，下次重試
        e.preventDefault();
        cleanup();
        if (this.worker === worker) this.terminate();
        reject(new Error(`轉譜失敗：${e.message || 'worker 發生錯誤'}`));
      };
      const onAbort = () => {
        cleanup();
        reject(abortError());
        this.cancel(worker, id);
      };
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      signal.addEventListener('abort', onAbort, { once: true });

      // 音訊用 transfer 交給 worker（不複製，幾十 MB 也是瞬間完成），之後 audio 在主執行緒會變成空陣列。
      // 若瀏覽器不允許 transfer 這塊記憶體（例如 AudioBuffer 內部的資料），退回複製
      const msg: WorkerRequest = { type: 'run', id, audio };
      try {
        worker.postMessage(msg, [audio.buffer]);
      } catch {
        worker.postMessage(msg);
      }
    });
  }

  async stream(onWindow: (windows: number) => void): Promise<RunnerStream> {
    if (this.cancelling !== null) this.terminate();
    await this.load();
    const worker = this.worker!;
    const id = ++this.seq;
    let settled = false;
    let resolveResult!: (raw: RawOutput) => void;
    let rejectAll!: (e: Error) => void;
    const result = new Promise<RawOutput>((res, rej) => {
      resolveResult = res;
      rejectAll = rej;
    });
    result.catch(() => {});
    const failed = result.then(() => new Promise<never>(() => {}));
    failed.catch(() => {});

    const cleanup = () => {
      settled = true;
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
    };
    const onMessage = (e: MessageEvent<WorkerResponse>) => {
      const msg = e.data;
      if (!('id' in msg) || msg.id !== id) return;
      if (msg.type === 'stream-progress') return onWindow(msg.windows);
      if (msg.type === 'progress') return;
      cleanup();
      if (msg.type === 'result') resolveResult(msg.raw);
      else if (msg.type === 'error') rejectAll(new Error(msg.message));
      else rejectAll(abortError());
    };
    const onError = (e: ErrorEvent) => {
      e.preventDefault();
      cleanup();
      if (this.worker === worker) this.terminate();
      rejectAll(new Error(`轉譜失敗：${e.message || 'worker 發生錯誤'}`));
    };
    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.postMessage({ type: 'stream-open', id } satisfies WorkerRequest);

    return {
      failed,
      push: (window) => {
        if (settled || this.worker !== worker) return;
        const msg: WorkerRequest = { type: 'stream-window', id, window };
        try {
          worker.postMessage(msg, [window.buffer]);
        } catch {
          worker.postMessage(msg);
        }
      },
      finish: (nSamples) => {
        if (!settled && this.worker === worker) worker.postMessage({ type: 'stream-end', id, nSamples } satisfies WorkerRequest);
        return result;
      },
      cancel: () => {
        if (settled) return;
        cleanup();
        rejectAll(abortError());
        // worker 收到就丟掉這個轉譜，佇列裡剩下的窗口直接略過，最多等目前那一個窗口跑完。
        // 不走 this.cancel（停不下來就 terminate）：錄完改走整段轉譜時馬上就要用 worker，重建要重新載入模型
        if (this.worker === worker) worker.postMessage({ type: 'cancel', id } satisfies WorkerRequest);
      },
    };
  }

  private cancel(worker: Worker, id: number) {
    if (this.worker !== worker) return;
    this.cancelling = id;
    const onMessage = (e: MessageEvent<WorkerResponse>) => {
      const msg = e.data;
      if ('id' in msg && msg.id === id && msg.type !== 'progress') {
        worker.removeEventListener('message', onMessage);
        if (this.cancelling === id) this.cancelling = null;
      }
    };
    worker.addEventListener('message', onMessage);
    worker.postMessage({ type: 'cancel', id } satisfies WorkerRequest);
    setTimeout(() => {
      if (this.worker === worker && this.cancelling === id) this.terminate();
    }, CANCEL_GRACE_MS);
  }
}

/** 主執行緒能不能用 WebGL（tfjs 在主執行緒 webgl1 / webgl2 都能用） */
function mainThreadHasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/** 退回方案：在主執行緒跑（推論期間畫面會卡住，但 webgl 比 worker 裡的 cpu 快很多） */
async function mainThreadRunner(): Promise<Runner> {
  const inference = await import('./inference');
  const backend = await inference.loadModel();
  return {
    backend,
    run: (audio, onProgress, signal) => inference.runModel(audio, onProgress, () => signal.aborted),
    // 主執行緒也逐個窗口跑：每個窗口只佔主執行緒一小段（webgl 約數十毫秒），中間會讓出執行緒
    async stream(onWindow) {
      const session = new inference.StreamSession();
      let chain: Promise<unknown> = Promise.resolve();
      let stopped = false;
      let fail!: (e: Error) => void;
      const failed = new Promise<never>((_, rej) => (fail = rej));
      failed.catch(() => {});
      const stop = (e: Error) => {
        if (stopped) return;
        stopped = true;
        fail(e);
      };
      return {
        failed,
        push(window) {
          chain = chain.then(async () => {
            if (stopped) return;
            try {
              onWindow(await session.run(window));
            } catch (e) {
              stop(e as Error);
            }
          });
        },
        async finish(nSamples) {
          await chain;
          if (stopped) return failed;
          stopped = true;
          return session.finish(nSamples);
        },
        cancel: () => stop(abortError()),
      };
    },
  };
}

/**
 * 選擇在哪裡跑模型：
 * 1. Worker 拿得到 WebGL（需要 OffscreenCanvas）→ 用 worker
 * 2. Worker 只能用 cpu、但主執行緒有 WebGL → 改在主執行緒跑（快很多，代價是推論時畫面會卡）
 * 3. 兩邊都沒有 WebGL → 還是用 worker 的 cpu，至少不會卡住畫面
 */
async function pickRunner(): Promise<Runner> {
  const canWorker = typeof Worker !== 'undefined';
  const mainGL = mainThreadHasWebGL();
  // 沒有 OffscreenCanvas 的瀏覽器，worker 一定只能用 cpu；主執行緒有 WebGL 就不必先載一次 worker
  if (canWorker && (typeof OffscreenCanvas !== 'undefined' || !mainGL)) {
    const runner = new WorkerRunner();
    try {
      const backend = await runner.load();
      if (backend === 'webgl' || !mainGL) return runner;
      console.info(`[transcribe] worker 只能用 ${backend}，改在主執行緒用 WebGL 執行`);
    } catch (err) {
      console.warn('[transcribe] worker 無法使用，改在主執行緒執行', err);
    }
    runner.terminate();
  }
  return mainThreadRunner();
}

let runner: Promise<Runner> | null = null;

/** 載入模型（只載一次）。回傳 tfjs 實際使用的後端，webgl 才夠快 */
export async function loadModel(): Promise<{ backend: string }> {
  if (!runner) {
    runner = pickRunner();
    runner.catch(() => (runner = null)); // 下次重試
  }
  const r = await runner;
  return { backend: r.backend };
}

/**
 * 跑模型。onProgress 回傳 0–1；signal abort 時立即以 AbortError 結束。
 * 注意：audio 會被 transfer 到 worker，呼叫後原本的陣列會變成空的。
 */
export async function runModel(
  audio: Float32Array,
  onProgress: (p: number) => void,
  signal: AbortSignal,
): Promise<RawOutput> {
  if (!runner) await loadModel();
  return (await runner!).run(audio, onProgress, signal);
}

/**
 * 邊錄邊轉的模型端：窗口（streamWindows.ts 切好的）依序 push 進來，模型一邊跑；
 * 錄完呼叫 finish 等最後幾個窗口跑完，拿到與 runModel 整段一次跑相同的 RawOutput。
 * 開啟時就開始載入模型（錄音一開始就呼叫，等錄完時模型早已載好）；模型還沒好之前送進來的窗口先排隊。
 * 出錯（模型載不到、worker 當掉）時 failed 變成 true，finish 會 reject，呼叫端改走整段轉譜。
 */
export class ModelStream {
  /** 已經跑完的窗口數 */
  windowsDone = 0;
  failed = false;
  /** 模型載好、開始跑窗口了 */
  ready = false;
  /** 狀態改變時呼叫（窗口跑完、模型載好、失敗） */
  onChange: (() => void) | null = null;
  private queue: Float32Array[] = [];
  private inner: RunnerStream | null = null;
  private closed = false;
  private readonly opened: Promise<RunnerStream | null>;

  constructor() {
    this.opened = (async () => {
      try {
        await loadModel();
        const s = await (await runner!).stream((n) => {
          this.windowsDone = n;
          this.onChange?.();
        });
        if (this.closed) {
          s.cancel();
          return null;
        }
        s.failed.catch(() => this.fail());
        this.inner = s;
        this.ready = true;
        for (const w of this.queue) s.push(w);
        this.queue = [];
        this.onChange?.();
        return s;
      } catch (e) {
        console.warn('[transcribe] 邊錄邊轉無法開始，錄完後改為整段轉譜', e);
        this.fail();
        return null;
      }
    })();
  }

  private fail() {
    if (this.failed) return;
    this.failed = true;
    this.queue = [];
    this.onChange?.();
  }

  /** 送一個窗口（會 transfer 給 worker） */
  push(window: Float32Array) {
    if (this.closed || this.failed) return;
    if (this.inner) this.inner.push(window);
    else this.queue.push(window);
  }

  /** 全部窗口送完後呼叫；signal abort 時以 AbortError 結束並釋放 */
  async finish(nSamples: number, signal: AbortSignal): Promise<RawOutput> {
    const onAbort = () => this.cancel();
    signal.addEventListener('abort', onAbort, { once: true });
    try {
      const s = await Promise.race([this.opened, abortPromise(signal)]);
      if (signal.aborted) throw abortError();
      if (!s || this.failed) throw new Error('邊錄邊轉失敗');
      this.closed = true;
      return await Promise.race([s.finish(nSamples), abortPromise(signal)]);
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  }

  /** 中止並釋放（離開頁面、改走整段轉譜時） */
  cancel() {
    this.closed = true;
    this.queue = [];
    this.inner?.cancel();
  }
}

function abortPromise(signal: AbortSignal): Promise<never> {
  return new Promise<never>((_, reject) => {
    if (signal.aborted) reject(abortError());
    else signal.addEventListener('abort', () => reject(abortError()), { once: true });
  });
}

/** 把模型輸出轉成音符。參數調整時會重跑這一步 */
export function toNotes(raw: RawOutput, p: NoteParams): Note[] {
  const minFrames = Math.max(1, Math.round((p.minNoteMs / 1000) * FRAMES_PER_SECOND));
  let events = toFrameNotes(raw, {
    onsetThreshold: p.onsetThreshold,
    frameThreshold: p.frameThreshold,
    minNoteFrames: minFrames,
    melodiaTrick: p.melodiaTrick,
  });
  if (p.suppressHarmonics) events = suppressHarmonics(events, p.harmonic ?? DEFAULT_HARMONIC_PARAMS);
  return events
    .map((n) => {
      const start = frameToTime(n.startFrame);
      return {
        pitch: n.pitchMidi,
        start,
        duration: frameToTime(n.startFrame + n.durationFrames) - start,
        velocity: Math.min(1, Math.max(0.05, n.amplitude)),
      };
    })
    .sort((a, b) => a.start - b.start || a.pitch - b.pitch);
}

/** 產生鋼琴 MIDI 檔：寫入速度、分左右手兩軌、可選擇量化（規則見 midiExport.ts） */
export function toMidiFile(notes: Note[], name: string, opts: MidiExportOptions = { bpm: 120 }): Blob {
  return new Blob([encodeMidi(planMidi(notes, opts), name, Midi)], { type: 'audio/midi' });
}
