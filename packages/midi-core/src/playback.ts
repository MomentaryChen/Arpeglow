/**
 * 預覽播放的速度與 A–B 循環。純計算，沒有 DOM，網頁和測試都能用。
 *
 * 速度只改歌曲時間走多快，不改音高：牆鐘走 dt 秒，歌曲走 dt × 速度；
 * 排一個在歌曲裡 dt 秒後才開始的音，牆鐘要等 dt ÷ 速度。
 */

/** 跟手機版同一組檔位。0.5 = 一半速度，1 = 原速，1.25 = 快四分之一 */
export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25] as const;
export type PlaybackRate = (typeof PLAYBACK_RATES)[number];

const RATE_LIST: readonly number[] = PLAYBACK_RATES;

/** 不在檔位裡（或不是有限數）就回到原速 */
export function clampPlaybackRate(rate: number): PlaybackRate {
  return RATE_LIST.includes(rate) ? (rate as PlaybackRate) : 1;
}

/**
 * 牆鐘走過 dt 秒時，歌曲時間走幾秒。
 * 速度 0.5 時，等下一個音會感覺慢一倍。
 */
export function scaleDt(dt: number, rate: number): number {
  if (!Number.isFinite(dt)) return 0;
  return dt * clampPlaybackRate(rate);
}

/**
 * 歌曲時間差換成牆鐘時間差（排程用：音符的開始時間、按住的長度都除以速度）。
 * dt 用什麼單位，結果就是什麼單位。
 */
export function songToWall(songDelta: number, rate: number): number {
  if (!Number.isFinite(songDelta)) return 0;
  return songDelta / clampPlaybackRate(rate);
}

/** A、B 至少要隔開這麼久才循環，避免長度幾乎是零的循環把播放卡死 */
export const LOOP_MIN_GAP_SEC = 0.2;

export interface LoopSpan {
  /** 循環起點（秒） */
  a: number;
  /** 循環終點（秒）：播放走到這裡就跳回 a */
  b: number;
}

/**
 * 有設 A 也有設 B，而且 B 比 A 晚超過 {@link LOOP_MIN_GAP_SEC} 秒，才算一段循環。
 * 只設一邊、前後顛倒、靠得太近、或不是有限數，都回傳 null（不循環）。
 */
export function activeLoop(a: number | null, b: number | null): LoopSpan | null {
  if (a === null || b === null) return null;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (!(b > a + LOOP_MIN_GAP_SEC)) return null;
  return { a, b };
}
