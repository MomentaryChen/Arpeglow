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

const MODEL_URL = '/models/basic-pitch/model.json';
/** Basic Pitch 模型要求的取樣率（單聲道） */
const MODEL_SAMPLE_RATE = 22050;

let cachedModel: BasicPitch | null = null;
let warmup: Promise<void> | null = null;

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
    throw new Error('模型載入失敗，請檢查網路後重試');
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
    if (isAborted()) throw new DOMException('已取消', 'AbortError');
  };
  await evaluate(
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
  );
  onProgress(1);
  const n = frames.nRows;
  return { frames: frames.finish(), onsets: onsets.finish(), nFrames: n };
}
