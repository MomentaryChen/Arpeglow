/**
 * AI 校正用的「候選音」：模型有聽到一點、但沒過目前門檻的音。
 * AI 只能從這份清單補音，不能自己填音高或時間，所以每個補上的音都有聲音上的依據。
 */
import type { Note } from '@arpeglow/midi-core/note';
import { frameToTime, N_PITCHES, toNotes, type Activations } from './postprocess';
import type { NoteParams } from './sourcePresets';

export interface Candidate extends Note {
  /** 起音強度 0–1：模型在起始附近（±2 frame）的 onset 活化最大值 */
  onset: number;
}

/** 候選音的門檻：比預設寬。數值依 web/scripts/note-eval 的上限分析選出 */
export const CANDIDATE_THRESHOLDS: Pick<NoteParams, 'onsetThreshold' | 'frameThreshold' | 'minNoteMs'> = {
  onsetThreshold: 0.5,
  frameThreshold: 0.3,
  minNoteMs: 60,
};

/** 同音高、起始差在這個範圍內就算同一個音（與評估的 ±50 ms 相同） */
export const SAME_ONSET_SEC = 0.05;

/** 起始時間 → 最近的 frame（frameToTime 單調遞增，用二分搜尋反查） */
function timeToFrame(sec: number, nFrames: number): number {
  let lo = 0;
  let hi = nFrames - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frameToTime(mid) < sec - 1e-6) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** 某個音起始附近的 onset 活化最大值；現有的音與候選音用同一個算法，AI 才能互相比較 */
export function onsetStrength(raw: Activations, note: Note): number {
  const f = note.pitch - 21;
  if (f < 0 || f >= N_PITCHES || raw.nFrames === 0) return 0;
  const t = timeToFrame(note.start, raw.nFrames);
  let max = 0;
  for (let i = Math.max(0, t - 2); i <= Math.min(raw.nFrames - 1, t + 2); i++) max = Math.max(max, raw.onsets[i * N_PITCHES + f]);
  return max;
}

/**
 * 用較寬的門檻重跑後處理，取出 base 裡沒有的音。
 * 寬門檻的結果不是 base 的超集合（多出的起音會把原本的音切短），所以只拿「新的起始」，base 的音一律不動。
 */
export function findCandidates(raw: Activations, base: Note[], params: NoteParams, thresholds = CANDIDATE_THRESHOLDS): Candidate[] {
  const loose = toNotes(raw, { ...params, ...thresholds, suppressHarmonics: false });
  const starts = new Map<number, number[]>();
  for (const n of base) starts.set(n.pitch, [...(starts.get(n.pitch) ?? []), n.start]);
  return loose
    .filter((n) => !starts.get(n.pitch)?.some((s) => Math.abs(s - n.start) <= SAME_ONSET_SEC))
    .map((n) => ({ ...n, onset: onsetStrength(raw, n) }));
}
