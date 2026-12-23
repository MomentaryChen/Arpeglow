/**
 * 試聽列的偏好，記在這個瀏覽器。移調也給「下載 MIDI」讀，下載的音高才跟聽到的一樣。
 */
import { clampRate, clampSemitones, type PlaybackRate } from '@arpeglow/midi-core/playback'; // pragma: allowlist secret

const RATE_KEY = 'yt2midi.playbackRate';
const TRANSPOSE_KEY = 'yt2midi.transpose';
const VOLUME_KEY = 'yt2midi.volume';
const METRO_KEY = 'yt2midi.metronome';
const COUNT_IN_KEY = 'yt2midi.countIn';
const LISTEN_HAND_KEY = 'yt2midi.listenHand';
const STAGE_ZOOM_KEY = 'yt2midi.stageZoom';
const FALL_SPEED_KEY = 'yt2midi.fallSpeed';
const FALL_EFFECTS_KEY = 'yt2midi.fallEffects';
const NOTE_NAMES_KEY = 'yt2midi.noteNames';
/** 跟彈的整頁畫面看五線譜、瀑布或兩個都要（跟試聽的檢視開關分開記） */
const FOCUS_FALL_KEY = 'yt2midi.focusWaterfall';

/** 試聽要聽哪隻手。沒記過是雙手 */
export type ListenHand = 'both' | 'right' | 'left';

/** 譜面和鍵盤的縮放。1 是原本大小，滿版練習時可以放大 */
export const STAGE_ZOOMS = [1, 1.25, 1.5, 2] as const;
export type StageZoom = (typeof STAGE_ZOOMS)[number];

export function clampStageZoom(n: number): StageZoom {
  if (!Number.isFinite(n)) return 1;
  let best: StageZoom = 1;
  for (const z of STAGE_ZOOMS) if (Math.abs(z - n) < Math.abs(best - n)) best = z;
  return best;
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* 無痕模式或配額滿了：這次還是用記憶體裡的值 */
  }
}

export function loadRate(): PlaybackRate {
  const raw = read(RATE_KEY);
  if (raw === null || raw === '') return 1;
  const n = Number(raw);
  return Number.isFinite(n) ? clampRate(n) : 1;
}

export function saveRate(rate: PlaybackRate) {
  write(RATE_KEY, String(rate));
}

export function loadTranspose(): number {
  return clampSemitones(Number(read(TRANSPOSE_KEY)));
}

export function saveTranspose(semitones: number) {
  write(TRANSPOSE_KEY, String(clampSemitones(semitones)));
}

/** 0–1，沒設過是 1（跟以前的音量一樣） */
export function loadVolume(): number {
  const raw = read(VOLUME_KEY);
  if (raw === null || raw === '') return 1;
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.min(1, Math.max(0, n));
}

export function saveVolume(volume: number) {
  write(VOLUME_KEY, String(Math.min(1, Math.max(0, volume))));
}

export function loadMetronome(): boolean {
  return read(METRO_KEY) === '1';
}

export function saveMetronome(on: boolean) {
  write(METRO_KEY, on ? '1' : '0');
}

export function loadCountIn(): boolean {
  return read(COUNT_IN_KEY) === '1';
}

export function saveCountIn(on: boolean) {
  write(COUNT_IN_KEY, on ? '1' : '0');
}

/** 沒有這個 key、或記了別的值，都是雙手 */
export function loadListenHand(): ListenHand {
  const raw = read(LISTEN_HAND_KEY);
  if (raw === 'right' || raw === 'left') return raw;
  return 'both';
}

export function saveListenHand(hand: ListenHand) {
  write(LISTEN_HAND_KEY, hand);
}

export function loadStageZoom(): StageZoom {
  const raw = read(STAGE_ZOOM_KEY);
  if (raw === null || raw === '') return 1;
  return clampStageZoom(Number(raw));
}

export function saveStageZoom(zoom: number) {
  write(STAGE_ZOOM_KEY, String(clampStageZoom(zoom)));
}

/**
 * 瀑布／TAB 捲軸的移動速度（倍率）。只改畫面：越大音符走得越快、間距越開、看得越細；不改播放快慢。
 * 1 = 每秒 FALL_BASE_PX px
 */
export const FALL_SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4] as const;
export type FallSpeed = (typeof FALL_SPEEDS)[number];
export const FALL_BASE_PX = 120;

export function clampFallSpeed(n: number): FallSpeed {
  if (!Number.isFinite(n)) return 1;
  let best: FallSpeed = 1;
  for (const z of FALL_SPEEDS) if (Math.abs(z - n) < Math.abs(best - n)) best = z;
  return best;
}

export function loadFallSpeed(): FallSpeed {
  const raw = read(FALL_SPEED_KEY);
  return raw === null ? 1 : clampFallSpeed(Number(raw));
}

export function saveFallSpeed(speed: number) {
  write(FALL_SPEED_KEY, String(clampFallSpeed(speed)));
}

/**
 * 瀑布的特效：沒記過是 auto（全特效，畫面太慢時自動改簡潔，自動改的不記）；
 * 使用者勾了「簡潔特效」記 simple，取消勾選記 full（之後也不再自動改）。
 */
export type FallEffects = 'auto' | 'full' | 'simple';

export function loadFallEffects(): FallEffects {
  const raw = read(FALL_EFFECTS_KEY);
  return raw === 'full' || raw === 'simple' ? raw : 'auto';
}

export function saveFallEffects(effects: FallEffects) {
  write(FALL_EFFECTS_KEY, effects);
}

/** 鋼琴鍵盤與瀑布上標音名：off（預設）、letter（C D E）、solfege（固定唱名 Do Re Mi） */
export type NoteNames = 'off' | 'letter' | 'solfege';

export function loadNoteNames(): NoteNames {
  const raw = read(NOTE_NAMES_KEY);
  return raw === 'letter' || raw === 'solfege' ? raw : 'off';
}

export function saveNoteNames(names: NoteNames) {
  write(NOTE_NAMES_KEY, names);
}

/** 跟彈的整頁畫面看什麼 */
export type PracticeView = 'staff' | 'fall' | 'both';
export const PRACTICE_VIEWS: [PracticeView, string][] = [
  ['staff', '五線譜'],
  ['fall', '瀑布'],
  ['both', '兩個都要'],
];

/** 沒記過是五線譜，之後照使用者上次的選擇。以前這個 key 只記要不要加瀑布（1 / 0），照舊讀得懂 */
export function loadPracticeView(): PracticeView {
  const v = read(FOCUS_FALL_KEY);
  return v === '1' ? 'both' : v === 'fall' ? 'fall' : 'staff';
}

export function savePracticeView(v: PracticeView) {
  write(FOCUS_FALL_KEY, v === 'both' ? '1' : v === 'fall' ? 'fall' : '0');
}
