/**
 * Basic Pitch 模型的載入與推論（tfjs）。
 *
 * 平常在 Web Worker（transcribe.worker.ts）裡執行，不卡住畫面；
 * worker 不能用 WebGL 而主執行緒可以時，engine.ts 會改成在主執行緒動態 import 這個檔案。
 * 只能從這兩個地方載入：靜態 import 會把整個 tfjs 拉回 TranscribePage 的 chunk。
 */
import * as tf from '@tensorflow/tfjs'; // 由 vite.config.ts alias 到 ./tfjs-lite
// 直接載 inference，不經過套件的 index：index 還會帶進用不到的 toMidi 與 @tonejs/midi
import { BasicPitch } from '@spotify/basic-pitch/esm/inference.js';
import { type Activations } from './postprocess';
import { ActivationBuffer, expectedFrames } from './activations';
import { TranscribeError } from './transcribeError';
import { OVERLAP_TRIM_FRAMES, WINDOW_SAMPLES } from './streamWindows';

const MODEL_URL = '/models/basic-pitch/model.json';
/** Basic Pitch 模型要求的取樣率（單聲道） */
const MODEL_SAMPLE_RATE = 22050;

let cachedModel: BasicPitch | null = null;
let warmup: Promise<void> | null = null;

/**
 * 推論一次只跑一個：evaluate 的張量 scope 跨過 await，同時跑兩個會互相收掉對方的張量。
 * worker 本來就依序處理訊息；主執行緒退回方案時，邊錄邊轉的窗口和上傳的整段轉譜可能同時進來，靠這裡排隊。
 */
let lock: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const p = lock.then(fn);
  lock = p.catch(() => {});
  return p;
}

/** 載入模型（只載一次）。回傳 tfjs 實際使用的後端，webgl 才夠快 */
export async function loadModel(): Promise<string> {
  await tf.ready();
  if (!cachedModel) {
    const model = new BasicPitch(tf.loadGraphModel(MODEL_URL));
    cachedModel = model;
    warmup = (async () => {
      await model.model;
      // 第一次推論時 WebGL 要編譯 shader，要好幾秒。
      // 先用一段靜音跑一次，讓等待發生在「載入模型」階段，而不是轉譜進度跑到一半
      await evaluate(model, new Float32Array(MODEL_SAMPLE_RATE), () => {}, () => {});
    })();
  }
  try {
    await warmup;
  } catch (err) {
    console.error(err);
    cachedModel = null; // 下次重試
    throw new TranscribeError({ code: 'model' });
  }
  return tf.getBackend();
}

/**
 * 呼叫套件的 evaluateModel，並回收它沒有釋放的張量。
 *
 * evaluateModel 每處理一段 2 秒的音訊就產生好幾個張量（模型輸出、slice、reshape），但從不 dispose，
 * 加上切段前的整段輸入，全部留到推論結束（WebGL 時佔 GPU 記憶體，CPU 時佔 JS heap），
 * 10 分鐘的音檔累積上百 MB。percentCallback 剛好在每一段開始前被呼叫，
 * 在那裡結束上一段的 scope、開下一段的 scope，每段的張量就在讀回 JS 之後立即釋放。
 * 外層再包一個 scope 回收切段前的輸入張量。一次只跑一個推論（worker 依序處理），scope 不會混到別的工作。
 */
async function evaluate(
  model: BasicPitch,
  audio: Float32Array,
  onBatch: (frames: number[][], onsets: number[][]) => void,
  onProgress: (p: number) => void,
): Promise<void> {
  const engine = tf.engine();
  let batchScope = false;
  engine.startScope();
  try {
    await model.evaluateModel(
      audio,
      // 不保留 contours（音高彎曲）：鋼琴用不到
      (f, o) => onBatch(f, o),
      (p) => {
        if (batchScope) engine.endScope();
        engine.startScope();
        batchScope = true;
        onProgress(p);
      },
    );
  } finally {
    if (batchScope) engine.endScope();
    engine.endScope();
  }
}

/** 跑模型。onProgress 回傳 0–1；isAborted() 為 true 時以 AbortError 中止 */
export async function runModel(
  audio: Float32Array,
  onProgress: (p: number) => void,
  isAborted: () => boolean,
): Promise<Activations> {
  await loadModel();
  const model = cachedModel!;
  // 直接寫進預先配置的 Float32Array，不先累積 number[][]（峰值記憶體見 activations.ts）
  const nFrames = expectedFrames(audio.length);
  const frames = new ActivationBuffer(nFrames);
  const onsets = new ActivationBuffer(nFrames);
  const checkAbort = () => {
    if (isAborted()) throw new DOMException('cancelled', 'AbortError');
  };
  await serial(() =>
    evaluate(
      model,
      audio,
      (f, o) => {
        checkAbort();
        frames.push(f);
        onsets.push(o);
      },
      (p) => {
        checkAbort();
        onProgress(p);
      },
    ),
  );
  onProgress(1);
  const n = frames.nRows;
  return { frames: frames.finish(), onsets: onsets.finish(), nFrames: n };
}

/** 模型的一個窗口：前後各去掉重疊的 frame 後的 frames / onsets（每列 88 個音高） */
export interface WindowRows {
  frames: number[][];
  onsets: number[][];
}

/** 只用到 GraphModel 的 execute（測試可以換成假的模型） */
type Executable = Pick<tf.GraphModel, 'execute'>;

/**
 * 跑一個模型窗口，做法與套件的 evaluateSingleFrame + unwrapOutput 相同
 * （輸入 [1, 43844, 1]，輸出 Identity_1 = frames、Identity_2 = onsets，前後各切掉 15 個 frame）。
 * 不經過 evaluateModel：它會把這一個窗口再補零、再切一次，結果就不是同一個窗口了。
 * 這一段產生的張量全部在讀回 JS 之後釋放。
 */
export async function modelWindow(graph: Executable, window: Float32Array): Promise<WindowRows> {
  if (window.length !== WINDOW_SAMPLES) throw new Error(`window must be ${WINDOW_SAMPLES} samples, got ${window.length}`);
  const engine = tf.engine();
  engine.startScope();
  try {
    const input = tf.tensor3d(window, [1, WINDOW_SAMPLES, 1]);
    const [f, o] = graph.execute(input, ['Identity_1', 'Identity_2']) as tf.Tensor3D[];
    const unwrap = (t: tf.Tensor3D) => {
      const [b, n, p] = t.shape;
      const keep = n - 2 * OVERLAP_TRIM_FRAMES;
      return t.slice([0, OVERLAP_TRIM_FRAMES, 0], [-1, keep, -1]).reshape([b * keep, p]) as tf.Tensor2D;
    };
    return { frames: await unwrap(f).array(), onsets: await unwrap(o).array() };
  } finally {
    engine.endScope();
  }
}

/** 用目前載入的模型跑一個窗口（與整段轉譜、其他窗口排隊，一次只跑一個） */
export async function runWindow(window: Float32Array): Promise<WindowRows> {
  await loadModel();
  const model = cachedModel!;
  return serial(async () => modelWindow(await model.model, window));
}

/**
 * 邊錄邊轉的一次轉譜：窗口依序進來（streamWindows.ts 切的），輸出依序寫進 ActivationBuffer；
 * 錄完後依總樣本數截斷，結果與 runModel 整段一次跑的相同。
 * run 要依窗口順序呼叫、一次一個（worker 依訊息順序處理；主執行緒由 engine.ts 串起來）。
 */
export class StreamSession {
  private frames: ActivationBuffer;
  private onsets: ActivationBuffer;
  private done = 0;

  constructor(
    private readonly runOne: (window: Float32Array) => Promise<WindowRows> = runWindow,
    /** 預估的 frame 數：先配一分鐘，不夠時 ActivationBuffer 會自己長大 */
    estimatedFrames = expectedFrames(60 * 22050),
  ) {
    this.frames = new ActivationBuffer(estimatedFrames);
    this.onsets = new ActivationBuffer(estimatedFrames);
  }

  /** 已經跑完的窗口數 */
  get windows(): number {
    return this.done;
  }

  async run(window: Float32Array): Promise<number> {
    const { frames, onsets } = await this.runOne(window);
    this.frames.push(frames);
    this.onsets.push(onsets);
    return ++this.done;
  }

  /** nSamples：整段的樣本數（22050 Hz）。之後這個物件不能再用 */
  finish(nSamples: number): Activations {
    const n = Math.min(this.frames.nRows, expectedFrames(nSamples));
    return { frames: this.frames.finish(n), onsets: this.onsets.finish(n), nFrames: n };
  }
}
