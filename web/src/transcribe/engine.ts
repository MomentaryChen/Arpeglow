import * as tf from '@tensorflow/tfjs';
import { BasicPitch, noteFramesToTime, outputToNotesPoly } from '@spotify/basic-pitch';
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
export interface RawOutput {
  frames: number[][];
  onsets: number[][];
}

export interface NoteParams {
  /** 音符起始的判定門檻（越高越保守） */
  onsetThreshold: number;
  /** 音符持續的判定門檻（越高音符越短、越少） */
  frameThreshold: number;
  /** 最短音長（毫秒） */
  minNoteMs: number;
}

export const DEFAULT_PARAMS: NoteParams = { onsetThreshold: 0.5, frameThreshold: 0.3, minNoteMs: 120 };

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

/** 載入模型（只載一次）。回傳 tfjs 實際使用的後端，webgl 才夠快 */
export async function loadModel(): Promise<{ model: BasicPitch; backend: string }> {
  await tf.ready();
  cachedModel ??= new BasicPitch(tf.loadGraphModel(MODEL_URL));
  try {
    await cachedModel.model;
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
  const frames: number[][] = [];
  const onsets: number[][] = [];
  await model.evaluateModel(
    audio,
    (f, o) => {
      if (signal.aborted) throw new DOMException('已取消', 'AbortError');
      // 不保留 contours（音高彎曲）：鋼琴用不到，而且它佔掉大部分記憶體
      frames.push(...f);
      onsets.push(...o);
    },
    onProgress,
  );
  onProgress(1);
  return { frames, onsets };
}

/** 把模型輸出轉成音符。參數調整時會重跑這一步 */
export function toNotes(raw: RawOutput, p: NoteParams): Note[] {
  const minFrames = Math.max(1, Math.round((p.minNoteMs / 1000) * FRAMES_PER_SECOND));
  const events = outputToNotesPoly(raw.frames, raw.onsets, p.onsetThreshold, p.frameThreshold, minFrames);
  return noteFramesToTime(events)
    .map((n) => ({
      pitch: n.pitchMidi,
      start: n.startTimeSeconds,
      duration: n.durationSeconds,
      velocity: Math.min(1, Math.max(0.05, n.amplitude)),
    }))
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
