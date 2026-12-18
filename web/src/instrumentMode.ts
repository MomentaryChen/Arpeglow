import { useSyncExternalStore } from 'react';
import {
  DEFAULT_PROFILE_ID,
  getProfile,
  isProfileId,
  type InstrumentProfile,
  type ProfileId,
} from '@arpeglow/midi-core/instrumentProfiles';

/**
 * 使用者彈的樂器：整個網站的模式（導覽列、首頁都跟著換）。
 * 記在 localStorage；沒有這個 key 代表「還沒選過」，一律當鋼琴（網站原本的樣子），讀取時不寫入。
 * 以前 MIDI 練習頁自己的 yt2midi.practiceInstrument 已不再使用（只剩搬家提示會讀一次，見 practiceMove.ts）。
 * 模組載入時不碰 window / localStorage，Node 測試可以直接 import。
 */
export const INSTRUMENT_KEY = 'yt2midi.instrument';

type KV = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): KV | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** 讀出存下的樂器；沒選過、讀不到或不認得的值都回 null */
export function readStoredInstrument(storage: KV | null = defaultStorage()): ProfileId | null {
  try {
    const v = storage?.getItem(INSTRUMENT_KEY);
    return isProfileId(v) ? v : null;
  } catch {
    return null;
  }
}

export interface InstrumentState {
  profile: InstrumentProfile;
  /** 使用者是否明確選過（首頁「你彈什麼？」只對沒選過的人顯示） */
  chosen: boolean;
}

export function stateFrom(stored: ProfileId | null): InstrumentState {
  return { profile: getProfile(stored ?? DEFAULT_PROFILE_ID), chosen: stored !== null };
}

const listeners = new Set<() => void>();
let cache: { stored: ProfileId | null; state: InstrumentState } | null = null;
/** localStorage 存不進去（隱私模式等）時，這次瀏覽先記在記憶體 */
let sessionChoice: ProfileId | null = null;

export function currentInstrument(storage: KV | null = defaultStorage()): InstrumentState {
  const stored = readStoredInstrument(storage) ?? sessionChoice;
  // useSyncExternalStore 需要同一個值回傳同一個物件
  if (!cache || cache.stored !== stored) cache = { stored, state: stateFrom(stored) };
  return cache.state;
}

/** 選樂器（首頁的選擇或頂部選單）。存不進去（隱私模式等）時這次瀏覽仍會切換 */
export function setInstrument(id: ProfileId, storage: KV | null = defaultStorage()) {
  try {
    storage?.setItem(INSTRUMENT_KEY, id);
  } catch {}
  sessionChoice = readStoredInstrument(storage) === id ? null : id;
  listeners.forEach((l) => l());
}

/** 測試用：清掉記憶體裡的狀態 */
export function resetInstrumentMemory() {
  cache = null;
  sessionChoice = null;
}

export function subscribeInstrument(cb: () => void): () => void {
  listeners.add(cb);
  // 別的分頁改了樂器，這個分頁也跟著換
  const onStorage = (e: StorageEvent) => e.key === INSTRUMENT_KEY && cb();
  if (typeof addEventListener === 'function') addEventListener('storage', onStorage);
  return () => {
    listeners.delete(cb);
    if (typeof removeEventListener === 'function') removeEventListener('storage', onStorage);
  };
}

export function useInstrument(): InstrumentState {
  return useSyncExternalStore(subscribeInstrument, () => currentInstrument());
}
