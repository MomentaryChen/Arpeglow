import * as tf from '@tensorflow/tfjs';
import { BasicPitch } from '@spotify/basic-pitch';
import { frameToTime, N_PITCHES, toFrameNotes, type Activations } from './postprocess';
import { Midi } from '@tonejs/midi';

/** Basic Pitch 模型要求的取樣率（單聲道） */
export const MODEL_SAMPLE_RATE = 22050;
/** 模型輸出每秒幾個 frame：22050 / 256（FFT hop）取整數 */
export const FRAMES_PER_SECOND = Math.floor(MODEL_SAMPLE_RATE / 256);
/** 太長的音檔會吃光記憶體（尤其手機），原型先限制長度 */
export const MAX_DURATION_SEC = 10 * 60;

const MODEL_URL = '/models/basic-pitch/model.json';

export interface Note {
  /** MIDI 音高，21 = A0、108 = C8 */
  pitch: number;
  start: number;
  duration: number;
  /** 0–1 */
  velocity: number;
}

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
}

/**
 * 預設值依實測調整（鋼琴取樣合成的已知樂譜 + 公有領域鋼琴錄音）：
 * 套件預設（起始 0.5、開 melodia）召回率很高，但多出的音幾乎和真音一樣多，大多是八度/十二度泛音；
 * 起始 0.7 + 關 melodia 在每組測試的 F1 都最高，召回率只降 0–2%（有殘響時降較多）。
 */
export const DEFAULT_PARAMS: NoteParams = { onsetThreshold: 0.7, frameThreshold: 0.3, minNoteMs: 120, melodiaTrick: false };

export interface DecodedAudio {
  /** 原始音訊（原取樣率），給「原音」試聽用 */
  original: AudioBuffer;
  /** 22050 Hz 單聲道，給模型用 */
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

let cachedModel: BasicPitch | null = null;
let warmup: Promise<void> | null = null;

/** 載入模型（只載一次）。回傳 tfjs 實際使用的後端，webgl 才夠快 */
export async function loadModel(): Promise<{ model: BasicPitch; backend: string }> {
  await tf.ready();
  if (!cachedModel) {
    const model = new BasicPitch(tf.loadGraphModel(MODEL_URL));
    cachedModel = model;
    warmup = (async () => {
      await model.model;
      // 第一次推論時 WebGL 要編譯 shader，會卡住畫面好幾秒。
      // 先用一段靜音跑一次，讓卡頓發生在「載入模型」階段，而不是轉譜進度跑到一半
      await model.evaluateModel(new Float32Array(MODEL_SAMPLE_RATE), () => {}, () => {});
    })();
  }
  try {
    await warmup;
  } catch {
    cachedModel = null; // 下次重試
    throw new Error('模型載入失敗，請檢查網路後重試');
  }
  return { model: cachedModel, backend: tf.getBackend() };
}

/** 跑模型。onProgress 回傳 0–1 */
export async function runModel(
  model: BasicPitch,
  audio: Float32Array,
  onProgress: (p: number) => void,
  signal: AbortSignal,
): Promise<RawOutput> {
  const frameRows: number[][] = [];
  const onsetRows: number[][] = [];
  await model.evaluateModel(
    audio,
    (f, o) => {
      if (signal.aborted) throw new DOMException('已取消', 'AbortError');
      // 不保留 contours（音高彎曲）：鋼琴用不到，而且它佔掉大部分記憶體
      for (const r of f) frameRows.push(r);
      for (const r of o) onsetRows.push(r);
    },
    onProgress,
  );
  onProgress(1);
  // 轉成平面 Float32Array：記憶體約為 number[][] 的 1/4，後處理也快得多
  const flatten = (rows: number[][]) => {
    const out = new Float32Array(rows.length * N_PITCHES);
    rows.forEach((r, t) => out.set(r, t * N_PITCHES));
    return out;
  };
  const raw = { frames: flatten(frameRows), onsets: flatten(onsetRows), nFrames: frameRows.length };
  return raw;
}

/** 把模型輸出轉成音符。參數調整時會重跑這一步 */
export function toNotes(raw: RawOutput, p: NoteParams): Note[] {
  const minFrames = Math.max(1, Math.round((p.minNoteMs / 1000) * FRAMES_PER_SECOND));
  const events = toFrameNotes(raw, {
    onsetThreshold: p.onsetThreshold,
    frameThreshold: p.frameThreshold,
    minNoteFrames: minFrames,
    melodiaTrick: p.melodiaTrick,
  });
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

/** 產生單軌鋼琴 MIDI 檔 */
export function toMidiFile(notes: Note[], name: string): Blob {
  const midi = new Midi();
  midi.header.name = name;
  const track = midi.addTrack();
  track.name = 'Piano';
  track.instrument.number = 0; // Acoustic Grand Piano
  for (const n of notes) {
    track.addNote({ midi: n.pitch, time: n.start, duration: n.duration, velocity: n.velocity });
  }
  return new Blob([new Uint8Array(midi.toArray())], { type: 'audio/midi' });
}
