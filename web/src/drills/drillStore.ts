/** 小練習的紀錄（yt2midi.drills）：只存在這個瀏覽器，不同步、不送到伺服器。格式與規則在 midi-core 的 drillRecords.ts */
import { useSyncExternalStore } from 'react';
import type { MissMap } from '@arpeglow/midi-core/drillQuiz';
import { addResult, DRILLS_KEY, parseRecords, setMisses, type DrillRecords, type DrillResult } from '@arpeglow/midi-core/drillRecords';

let raw: string | null = null;
let cache: DrillRecords | null = null;
/** localStorage 寫不進去（無痕模式、配額滿了）時，這次開網頁先記在記憶體 */
let memory: string | null = null;
const listeners = new Set<() => void>();

function readRaw(): string | null {
  if (memory !== null) return memory;
  try {
    return localStorage.getItem(DRILLS_KEY);
  } catch {
    return null;
  }
}

export function currentRecords(): DrillRecords {
  const now = readRaw();
  // useSyncExternalStore 需要同一份資料回傳同一個物件
  if (!cache || now !== raw) {
    raw = now;
    cache = parseRecords(now);
  }
  return cache;
}

function write(rec: DrillRecords) {
  const text = JSON.stringify(rec);
  try {
    localStorage.setItem(DRILLS_KEY, text);
    memory = null;
  } catch {
    memory = text;
  }
  for (const fn of listeners) fn();
}

/** 記一次成績；misses 有給就一起更新那一級「還不熟的題」 */
export function saveResult(r: DrillResult, misses?: { key: string; map: MissMap }): { newBest: boolean; previous: DrillResult | undefined } {
  const out = addResult(currentRecords(), r);
  write(misses ? setMisses(out.records, misses.key, misses.map) : out.records);
  return { newBest: out.newBest, previous: out.previous };
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => (e.key === DRILLS_KEY || e.key === null) && fn();
  addEventListener('storage', onStorage);
  return () => {
    listeners.delete(fn);
    removeEventListener('storage', onStorage);
  };
}

export function useDrillRecords(): DrillRecords {
  return useSyncExternalStore(subscribe, currentRecords);
}
