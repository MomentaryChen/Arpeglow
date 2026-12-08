// 這裡刻意不 import tfjs / basic-pitch：模型在 Web Worker（transcribe.worker.ts）裡跑，
// 主執行緒退回方案才動態 import ./inference，TranscribePage 的 chunk 因此不含 tfjs
import { DEFAULT_HARMONIC_PARAMS, frameToTime, suppressHarmonics, toFrameNotes, type Activations } from './postprocess';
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

export interface NoteParams {
  /** 音符起始的判定門檻（越高越保守） */
  onsetThreshold: number;
  /** 音符持續的判定門檻（越高音符越短、越少） */
  frameThreshold: number;
  /** 最短音長（毫秒） */
  minNoteMs: number;
  /** 補抓沒有明顯起音的音 */
  melodiaTrick: boolean;
  /** 移除疑似八度/十二度泛音（postprocess.ts 的 suppressHarmonics） */
  suppressHarmonics: boolean;
}

/** 泛音抑制預設是否開啟（依合成樂譜的量測決定，見 README） */
export const SUPPRESS_HARMONICS_DEFAULT = false;

/**
 * 預設值依實測調整（鋼琴取樣合成的已知樂譜 + 公有領域鋼琴錄音）：
 * 套件預設（起始 0.5、開 melodia）召回率很高，但多出的音幾乎和真音一樣多，大多是八度/十二度泛音；
 * 起始 0.7 + 關 melodia 在每組測試的 F1 都最高，召回率只降 0–2%（有殘響時降較多）。
 */
export const DEFAULT_PARAMS: NoteParams = {
  onsetThreshold: 0.7,
  frameThreshold: 0.3,
  minNoteMs: 120,
  melodiaTrick: false,
  suppressHarmonics: SUPPRESS_HARMONICS_DEFAULT,
};

export interface DecodedAudio {
  /** 原始音訊（原取樣率），給「原音」試聽用 */
  original: AudioBuffer;
  /** 22050 Hz 單聲道，給模型用（runModel 會把它 transfer 給 worker，之後變成空陣列） */
  resampled: Float32Array;
  duration: number;
}

/** 解碼音檔並轉成模型需要的 22050 Hz 單聲道 */
export async function decodeAudio(file: File, ctx: AudioContext): Promise<DecodedAudio> {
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
  // OfflineAudioContext 設成單聲道 + 22050 Hz，render 時瀏覽器會自動混音與重新取樣
  const offline = new OfflineAudioContext(1, Math.ceil(original.duration * MODEL_SAMPLE_RATE), MODEL_SAMPLE_RATE);
  const src = offline.createBufferSource();
  src.buffer = original;
  src.connect(offline.destination);
  src.start();
  const rendered = await offline.startRendering();
  return { original, resampled: rendered.getChannelData(0), duration: original.duration };
}

/* ---------- Worker 通訊協定（transcribe.worker.ts 也用這些型別） ---------- */

export type WorkerRequest =
  | { type: 'load' }
  | { type: 'run'; id: number; audio: Float32Array }
  | { type: 'cancel'; id: number };

export type WorkerResponse =
  | { type: 'loaded'; backend: string }
  | { type: 'load-error'; message: string }
  | { type: 'progress'; id: number; p: number }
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

/** 把模型輸出轉成音符。參數調整時會重跑這一步 */
export function toNotes(raw: RawOutput, p: NoteParams): Note[] {
  const minFrames = Math.max(1, Math.round((p.minNoteMs / 1000) * FRAMES_PER_SECOND));
  let events = toFrameNotes(raw, {
    onsetThreshold: p.onsetThreshold,
    frameThreshold: p.frameThreshold,
    minNoteFrames: minFrames,
    melodiaTrick: p.melodiaTrick,
  });
  if (p.suppressHarmonics) events = suppressHarmonics(events, DEFAULT_HARMONIC_PARAMS);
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
