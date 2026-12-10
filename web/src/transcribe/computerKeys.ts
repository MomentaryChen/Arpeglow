/**
 * 用電腦鍵盤彈螢幕上的鋼琴（和常見音樂軟體的「鍵盤彈奏」同樣的排法）：
 *   中間一排 A S D F G H J K L ; ' 是白鍵，上一排 W E　T Y U　O P 是黑鍵，
 *   A = 目前八度的 C，一共 1.5 個八度（C 到下一個八度的 F）。Z / X 降 / 升八度。
 * 用 KeyboardEvent.code 判斷實體按鍵位置，注音等輸入法開著也能彈。
 * 音符經 screenPiano.ts 發聲並送進 midiHub()，所以亮鍵、錄音、跟彈練習都收得到。
 */
import { useSyncExternalStore } from 'react';
import { noteLabel } from '@arpeglow/midi-core/noteNames'; // pragma: allowlist secret
import { pressScreenKey, releaseScreenKey } from './screenPiano';

/** [KeyboardEvent.code, 鍵帽上的字, 相對於目前八度 C 的半音數] */
export const KEY_LAYOUT: readonly (readonly [string, string, number])[] = [
  ['KeyA', 'A', 0],
  ['KeyW', 'W', 1],
  ['KeyS', 'S', 2],
  ['KeyE', 'E', 3],
  ['KeyD', 'D', 4],
  ['KeyF', 'F', 5],
  ['KeyT', 'T', 6],
  ['KeyG', 'G', 7],
  ['KeyY', 'Y', 8],
  ['KeyH', 'H', 9],
  ['KeyU', 'U', 10],
  ['KeyJ', 'J', 11],
  ['KeyK', 'K', 12],
  ['KeyO', 'O', 13],
  ['KeyL', 'L', 14],
  ['KeyP', 'P', 15],
  ['Semicolon', ';', 16],
  ['Quote', "'", 17],
];

const OFFSET_BY_CODE = new Map(KEY_LAYOUT.map(([code, , off]) => [code, off]));
const SPAN = 17;
/** 八度範圍：最低 C1（A = 24），最高 C6（' = F7 仍在 88 鍵內） */
export const MIN_OCTAVE = -3;
export const MAX_OCTAVE = 2;
const STORAGE_KEY = 'yt2midi.computerKeys';

export interface ComputerKeysState {
  enabled: boolean;
  /** 0 = A 對應中央 C（C4 = 60） */
  octave: number;
}

export const basePitch = (octave: number) => 60 + 12 * octave;

/** 目前八度下，每個音高對應的鍵帽字 */
export function labelsFor(octave: number): Map<number, string> {
  const base = basePitch(octave);
  return new Map(KEY_LAYOUT.map(([, label, off]) => [base + off, label]));
}

/** 音名，例如 60 → C4 */
export const pitchName = (p: number) => noteLabel(p, { ascii: true });

export const rangeText = (octave: number) => `${pitchName(basePitch(octave))}–${pitchName(basePitch(octave) + SPAN)}`;

// ---------- 全站共用的狀態 ----------

function loadEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

let state: ComputerKeysState = { enabled: typeof localStorage === 'undefined' ? true : loadEnabled(), octave: 0 };
const listeners = new Set<() => void>();
function set(patch: Partial<ComputerKeysState>) {
  state = { ...state, ...patch };
  for (const fn of listeners) fn();
}
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const getState = () => state;

export function useComputerKeys(): ComputerKeysState {
  return useSyncExternalStore(subscribe, getState, getState);
}

export function setComputerKeysEnabled(enabled: boolean) {
  if (!enabled) releaseHeld();
  set({ enabled });
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
  } catch {}
}

export function shiftOctave(delta: number) {
  const octave = Math.min(MAX_OCTAVE, Math.max(MIN_OCTAVE, state.octave + delta));
  if (octave !== state.octave) set({ octave });
}

// ---------- 鍵盤事件（頁面上有鋼琴鍵盤時才掛上） ----------

/** 按著的電腦按鍵 → 它按下時的音高（換八度後放開，仍放開原本那個音） */
const held = new Map<string, number>();

function releaseHeld() {
  for (const p of held.values()) releaseScreenKey(p, 'keys');
  held.clear();
}

/** 正在輸入文字或操作表單時不攔截 */
function isTyping(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return t.isContentEditable || t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;
}

function onKeyDown(e: KeyboardEvent) {
  if (!state.enabled || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
  if (e.code === 'KeyZ' || e.code === 'KeyX') {
    e.preventDefault();
    if (!e.repeat) shiftOctave(e.code === 'KeyZ' ? -1 : 1);
    return;
  }
  const off = OFFSET_BY_CODE.get(e.code);
  if (off === undefined) return;
  e.preventDefault();
  if (e.repeat || held.has(e.code)) return;
  const pitch = basePitch(state.octave) + off;
  held.set(e.code, pitch);
  pressScreenKey(pitch, 'keys');
}

function onKeyUp(e: KeyboardEvent) {
  const pitch = held.get(e.code);
  if (pitch === undefined) return;
  held.delete(e.code);
  releaseScreenKey(pitch, 'keys');
}

let mounted = 0;

/** PianoKeyboard 掛上 / 卸下時呼叫；頁面上有好幾個鍵盤也只聽一次 */
export function attachComputerKeys(): () => void {
  if (mounted++ === 0) {
    addEventListener('keydown', onKeyDown);
    addEventListener('keyup', onKeyUp);
    addEventListener('blur', releaseHeld);
  }
  return () => {
    if (--mounted === 0) {
      removeEventListener('keydown', onKeyDown);
      removeEventListener('keyup', onKeyUp);
      removeEventListener('blur', releaseHeld);
      releaseHeld();
    }
  };
}
