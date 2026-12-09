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

/** 錯音循環從這一組的 waitAt 往前這麼多秒開始，讓人聽得到前一個音怎麼接過來 */
export const MISS_LOOP_LEAD_SEC = 0.5;

/**
 * 剛彈錯的那一拍要循環的範圍（歌曲秒）。
 * 起點在 waitAt 前面一點（曲子開頭則從 0）。
 * 有下一組時，停在下一組開始和這個音結束比較早的那個：長音不要把後面的拍子也圈進去。
 * 沒有下一組就停在這個音結束。長度至少 MIN_LOOP_SEC，而且不超出曲子。
 */
export function loopAroundMiss(waitAt: number, nextStepAt: number | null, noteEnd: number, duration: number): { a: number; b: number } {
  const dur = Number.isFinite(duration) ? Math.max(0, duration) : 0;
  const at = Number.isFinite(waitAt) ? Math.max(0, waitAt) : 0;
  let a = Math.max(0, at - MISS_LOOP_LEAD_SEC);
  const sounded = Math.max(at, Number.isFinite(noteEnd) ? noteEnd : at);
  const next = nextStepAt != null && Number.isFinite(nextStepAt) && nextStepAt > at ? nextStepAt : null;
  let b = next == null ? sounded : Math.min(next, sounded);
  if (b < a + MIN_LOOP_SEC) b = a + MIN_LOOP_SEC;
  if (dur > 0 && b > dur) {
    b = dur;
    if (b - a < MIN_LOOP_SEC) a = Math.max(0, b - MIN_LOOP_SEC);
  }
  if (dur >= MIN_LOOP_SEC && b - a < MIN_LOOP_SEC) {
    b = Math.min(dur, a + MIN_LOOP_SEC);
    if (b - a < MIN_LOOP_SEC) a = Math.max(0, b - MIN_LOOP_SEC);
  }
  return { a, b };
}

/** 這一組裡這些音最晚結束的時間。notes 不必排序。沒有對到的音就回 waitAt。 */
export function stepNoteEnd(
  notes: readonly Pick<Note, 'pitch' | 'start' | 'duration'>[],
  step: { time: number; waitAt: number; pitches: readonly number[] },
): number {
  const want = new Set(step.pitches);
  let end = step.waitAt;
  for (const n of notes) {
    if (n.start < step.time - 1e-3 || n.start > step.waitAt + 1e-3) continue;
    if (!want.has(n.pitch)) continue;
    end = Math.max(end, n.start + n.duration);
  }
  return end;
}
