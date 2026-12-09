/**
 * 試聽的速度、循環、移調。純計算，不碰音訊：音高不變，只拉長或縮短歌曲時間。
 */
import type { Note } from './note';

/** 播放列上的速度。1 是原速 */
export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25] as const;
export type PlaybackRate = (typeof PLAYBACK_RATES)[number];

/** A、B 至少要隔這麼久才循環，避免進度條卡在同一個點 */
export const MIN_LOOP_SEC = 0.2;

export function clampRate(rate: number): PlaybackRate {
  let best: PlaybackRate = 1;
  let dist = Infinity;
  for (const r of PLAYBACK_RATES) {
    const d = Math.abs(r - rate);
    if (d < dist) {
      dist = d;
      best = r;
    }
  }
  return best;
}

/** 歌曲播到第幾秒。elapsedCtx 是音訊時鐘經過的秒，rate 是播放速度 */
export function songPosition(startSong: number, elapsedCtx: number, rate: number, duration: number): number {
  const pos = startSong + elapsedCtx * rate;
  return Math.min(duration, Math.max(0, pos));
}

/** 歌曲時間換算成音訊時鐘上的時刻 */
export function songToCtx(startCtx: number, songT: number, startSong: number, rate: number): number {
  return startCtx + (songT - startSong) / rate;
}

/** 牆鐘上的預排長度，換成歌曲時間（慢放時歌曲時間走得比較少） */
export function songLookahead(wallSec: number, rate: number): number {
  return wallSec * rate;
}

/** 一個音在音訊時鐘上要響幾秒。取樣仍用原速播，音高不變 */
export function wallDuration(songSec: number, rate: number): number {
  return songSec / rate;
}

/** 有設 A 和 B、而且隔得夠開，才是一段循環。順序反了會對調 */
export function loopRange(a: number | null, b: number | null): { a: number; b: number } | null {
  if (a === null || b === null) return null;
  const start = Math.min(a, b);
  const end = Math.max(a, b);
  if (end - start < MIN_LOOP_SEC) return null;
  return { a: start, b: end };
}

/** 播到循環結尾就回到開頭 */
export function wrapLoop(position: number, loop: { a: number; b: number } | null): number {
  if (!loop || position < loop.b) return position;
  return loop.a;
}

export function clampSemitones(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(-12, Math.min(12, Math.round(n)));
}

function clampMidiPitch(pitch: number): number {
  return Math.max(0, Math.min(127, pitch));
}

/** 整首移調。0 個半音時回傳原本的陣列。超出音域的音停在 0 或 127 */
export function transposeNotes(notes: Note[], semitones: number): Note[] {
  const semi = clampSemitones(semitones);
  if (semi === 0) return notes;
  return notes.map((n) => ({ ...n, pitch: clampMidiPitch(Math.round(n.pitch + semi)) }));
}
