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
import { N_PITCHES, type Activations } from './postprocess';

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
      await model.evaluateModel(new Float32Array(MODEL_SAMPLE_RATE), () => {}, () => {});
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

/** 跑模型。onProgress 回傳 0–1；isAborted() 為 true 時以 AbortError 中止 */
export async function runModel(
  audio: Float32Array,
  onProgress: (p: number) => void,
  isAborted: () => boolean,
): Promise<Activations> {
  await loadModel();
  const model = cachedModel!;
  const frameRows: number[][] = [];
  const onsetRows: number[][] = [];
  const checkAbort = () => {
    if (isAborted()) throw new DOMException('已取消', 'AbortError');
  };
  await model.evaluateModel(
    audio,
    (f, o) => {
      checkAbort();
      // 不保留 contours（音高彎曲）：鋼琴用不到，而且它佔掉大部分記憶體
      for (const r of f) frameRows.push(r);
      for (const r of o) onsetRows.push(r);
    },
    (p) => {
      checkAbort();
      onProgress(p);
    },
  );
  onProgress(1);
  // 轉成平面 Float32Array：記憶體約為 number[][] 的 1/4，後處理也快得多
  const flatten = (rows: number[][]) => {
    const out = new Float32Array(rows.length * N_PITCHES);
    rows.forEach((r, t) => out.set(r, t * N_PITCHES));
    return out;
  };
  return { frames: flatten(frameRows), onsets: flatten(onsetRows), nFrames: frameRows.length };
}
