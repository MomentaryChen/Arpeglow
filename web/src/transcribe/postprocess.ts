/**
 * Basic Pitch 的後處理（模型輸出 → 音符），從 @spotify/basic-pitch 的 outputToNotesPoly 移植。
 *
 * 為什麼不用套件內建的版本：它用 number[][] 實作，而且 melodia trick 每找一個音
 * 都要重新掃描整個矩陣兩次（O(矩陣大小 × 音符數)）。3 分鐘的鋼琴錄音要算 10–20 秒，
 * 而且卡住主執行緒，畫面完全凍結。
 *
 * 這裡改用平面的 Float32Array，melodia trick 改成「先把候選格子依能量排序一次，再依序取出」。
 * 迴圈中能量只會被歸零、不會改變數值，所以「目前剩餘的最大值」永遠是排序中下一個還沒被歸零的格子，
 * 結果與原版一致（數值完全相同的平手除外，取出順序可能不同）。
 */

import type { Note } from '@arpeglow/midi-core/note';
import type { NoteParams } from './sourcePresets';

export const N_PITCHES = 88;
const MIDI_OFFSET = 21;
const MAX_FREQ_IDX = N_PITCHES - 1;
const SAMPLE_RATE = 22050;
const FFT_HOP = 256;
const ANNOTATIONS_FPS = Math.floor(SAMPLE_RATE / FFT_HOP);
const ANNOT_N_FRAMES = ANNOTATIONS_FPS * 2;
const AUDIO_N_SAMPLES = SAMPLE_RATE * 2 - FFT_HOP;
// 與套件相同的時間校正（含原作者的 magic number）
const WINDOW_OFFSET = (FFT_HOP / SAMPLE_RATE) * (ANNOT_N_FRAMES - AUDIO_N_SAMPLES / FFT_HOP) + 0.0018;

export const frameToTime = (frame: number) =>
  (frame * FFT_HOP) / SAMPLE_RATE - WINDOW_OFFSET * Math.floor(frame / ANNOT_N_FRAMES);

/** 平面矩陣：第 t 個 frame、第 f 個音高在 data[t * 88 + f] */
export interface Activations {
  frames: Float32Array;
  onsets: Float32Array;
  nFrames: number;
}

export interface PostParams {
  onsetThreshold: number;
  frameThreshold: number;
  /** 以 frame 計的最短音長 */
  minNoteFrames: number;
  /** 從持續能量補抓沒有明顯起音的音（原版預設開啟） */
  melodiaTrick: boolean;
  energyTolerance?: number;
}

export interface FrameNote {
  startFrame: number;
  durationFrames: number;
  pitchMidi: number;
  amplitude: number;
}

/** 由 frame 能量的突增推測額外的起音點，與模型的 onset 取最大值 */
function inferOnsets(a: Activations, nDiff = 2): Float32Array {
  const { frames, onsets, nFrames } = a;
  const N = N_PITCHES;
  const diff = new Float32Array(nFrames * N);
  let diffMax = 0;
  let onsetMax = 0;
  for (let t = 0; t < nFrames; t++) {
    for (let f = 0; f < N; f++) {
      const idx = t * N + f;
      if (onsets[idx] > onsetMax) onsetMax = onsets[idx];
      if (t < nDiff) continue; // 前 nDiff 個 frame 設為 0
      let m = Infinity;
      for (let n = 1; n <= nDiff; n++) {
        const d = frames[idx] - frames[idx - n * N];
        if (d < m) m = d;
      }
      const v = m > 0 ? m : 0;
      diff[idx] = v;
      if (v > diffMax) diffMax = v;
    }
  }
  const out = new Float32Array(nFrames * N);
  const scale = diffMax > 0 ? onsetMax / diffMax : 0;
  for (let i = 0; i < out.length; i++) {
    const d = diff[i] * scale;
    out[i] = onsets[i] > d ? onsets[i] : d;
  }
  return out;
}

export function toFrameNotes(a: Activations, p: PostParams): FrameNote[] {
  const { frames, nFrames } = a;
  const N = N_PITCHES;
  const tol = p.energyTolerance ?? 11;
  const thr = p.frameThreshold;
  if (nFrames === 0) return [];
  const onsets = inferOnsets(a);
  const remaining = frames.slice();

  // 起音候選：時間軸上的局部最大值（argrelmax, order=1）且超過門檻
  const starts: number[] = []; // 依 (時間, 音高) 排序的平面索引
  for (let t = 0; t < nFrames; t++) {
    for (let f = 0; f < N; f++) {
      const v = onsets[t * N + f];
      if (v <= p.onsetThreshold) continue;
      if (t > 0 && !(v > onsets[(t - 1) * N + f])) continue;
      if (t < nFrames - 1 && !(v > onsets[(t + 1) * N + f])) continue;
      starts.push(t * N + f);
    }
  }

  const zero3 = (t: number, f: number) => {
    const base = t * N;
    remaining[base + f] = 0;
    if (f < MAX_FREQ_IDX) remaining[base + f + 1] = 0;
    if (f > 0) remaining[base + f - 1] = 0;
  };
  const meanAmp = (from: number, to: number, f: number) => {
    let s = 0;
    for (let t = from; t < to; t++) s += frames[t * N + f];
    return s / (to - from);
  };

  const notes: FrameNote[] = [];
  // 與原版相同：從最後一個起音往前處理
  for (let s = starts.length - 1; s >= 0; s--) {
    const start = Math.floor(starts[s] / N);
    const f = starts[s] % N;
    if (start >= nFrames - 1) continue;
    let i = start + 1;
    let k = 0;
    while (i < nFrames - 1 && k < tol) {
      if (remaining[i * N + f] < thr) k++;
      else k = 0;
      i++;
    }
    i -= k;
    if (i - start <= p.minNoteFrames) continue;
    for (let j = start; j < i; j++) zero3(j, f);
    notes.push({ startFrame: start, durationFrames: i - start, pitchMidi: f + MIDI_OFFSET, amplitude: meanAmp(start, i, f) });
  }

  if (p.melodiaTrick) {
    // 候選：所有超過門檻的格子，依能量由大到小
    const cand: number[] = [];
    for (let i = 0; i < remaining.length; i++) if (remaining[i] > thr) cand.push(i);
    const vals = remaining.slice();
    cand.sort((x, y) => vals[y] - vals[x]);

    for (const idx of cand) {
      if (remaining[idx] === 0) continue; // 已被前面的音吃掉
      const iMid = Math.floor(idx / N);
      const f = idx % N;
      remaining[idx] = 0;
      let i = iMid + 1;
      let k = 0;
      while (i < nFrames - 1 && k < tol) {
        if (remaining[i * N + f] < thr) k++;
        else k = 0;
        zero3(i, f);
        i++;
      }
      const iEnd = i - 1 - k;
      i = iMid - 1;
      k = 0;
      while (i > 0 && k < tol) {
        if (remaining[i * N + f] < thr) k++;
        else k = 0;
        zero3(i, f);
        i--;
      }
      const iStart = i + 1 + k;
      if (iEnd - iStart <= p.minNoteFrames) continue;
      notes.push({ startFrame: iStart, durationFrames: iEnd - iStart, pitchMidi: f + MIDI_OFFSET, amplitude: meanAmp(iStart, iEnd, f) });
    }
  }
  return notes;
}

export interface HarmonicParams {
  /** 起始時間差在幾個 frame 以內算「同時」（1 frame ≈ 11.6 ms） */
  maxOnsetFrames: number;
  /** 上方音的振幅 < 下方音 × ratio 才移除 */
  ratio: number;
  /** 視為泛音的音程（半音），預設八度與十二度 */
  intervals: readonly number[];
}

export const DEFAULT_HARMONIC_PARAMS: HarmonicParams = { maxOnsetFrames: 2, ratio: 0.6, intervals: [12, 19] };

/**
 * 泛音抑制：Basic Pitch 多抓的音大多是真音的八度、十二度泛音。
 * 規則：若音 h 與另一個音 f 幾乎同時開始（|起始差| ≤ maxOnsetFrames）、h 比 f 高 12 或 19 個半音、
 * 而且 h 的振幅（frame 活化的平均值）< f 的振幅 × ratio，就把 h 當成 f 的泛音移除。
 * 每個音都和「原始」清單比較（被移除的音仍可當基音），結果與處理順序無關。
 * 代價：真的同時彈、上方又比較輕的八度/十二度也會被移除（量測見 README）。
 */
export function suppressHarmonics(notes: FrameNote[], p: HarmonicParams = DEFAULT_HARMONIC_PARAMS): FrameNote[] {
  if (notes.length < 2) return notes;
  const byStart = notes.map((n, i) => i).sort((a, b) => notes[a].startFrame - notes[b].startFrame);
  const remove = new Uint8Array(notes.length);
  let lo = 0;
  for (let k = 0; k < byStart.length; k++) {
    const h = notes[byStart[k]];
    while (notes[byStart[lo]].startFrame < h.startFrame - p.maxOnsetFrames) lo++;
    for (let j = lo; j < byStart.length; j++) {
      const f = notes[byStart[j]];
      if (f.startFrame > h.startFrame + p.maxOnsetFrames) break;
      if (p.intervals.includes(h.pitchMidi - f.pitchMidi) && h.amplitude < f.amplitude * p.ratio) {
        remove[byStart[k]] = 1;
        break;
      }
    }
  }
  return notes.filter((_, i) => !remove[i]);
}

/** 把模型輸出轉成音符。參數調整時會重跑這一步 */
export function toNotes(raw: Activations, p: NoteParams): Note[] {
  const minFrames = Math.max(1, Math.round((p.minNoteMs / 1000) * ANNOTATIONS_FPS));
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
