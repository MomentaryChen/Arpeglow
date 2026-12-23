import { createContext, useContext, useSyncExternalStore } from 'react';
import { DEFAULT_TUNING_ID, tuningById, ukuleleOpen, ukuleleStringsOf, type TuningId, type UkuleleStrings } from '@arpeglow/midi-core/tunings';

/**
 * 烏克麗麗的 4 弦：高音 G（預設）或低音 G。
 *
 * 規則：烏克麗麗練習照「最後一次選的烏克麗麗定弦」，存在 yt2midi.ukuleleStrings（'low-g' / 'high-g'）。
 * - 調音器選了烏克麗麗定弦（'ukulele-low-g' / 'ukulele-standard'）→ 同時寫 yt2midi.tuning 與 yt2midi.ukuleleStrings；
 * - 調音器選吉他、半音階 → 只寫 yt2midi.tuning，烏克麗麗的 4 弦不變（以前會被悄悄改回高音 G）；
 * - /tab 的「4 弦」切換 → 寫 yt2midi.ukuleleStrings；調音器正好停在烏克麗麗定弦時也把 yt2midi.tuning 一起改，
 *   調音器是吉他、半音階或沒選過（預設吉他）時不動它；
 * - 舊資料（只有 yt2midi.tuning）：還沒有 yt2midi.ukuleleStrings 時，照 yt2midi.tuning 推（'ukulele-low-g' = 低音 G，其他 = 高音 G）；
 *   調音器要把它換成非烏克麗麗的定弦之前，先把推出來的值寫進 yt2midi.ukuleleStrings，所以不會遺失。
 * - 打開調音器時照現在的樂器（tuningIdFor）：存的定弦屬於另一把琴時換成這把琴的，只換畫面、不寫回去；
 * - TAB 檔自己寫了烏克麗麗定弦時照檔案（StringTuningOverride），兩個 key 都不寫。
 * 吉他、鋼琴不受影響。模組載入時不碰 window / localStorage，Node 測試可以直接 import。
 */
export const TUNING_KEY = 'yt2midi.tuning';
export const UKULELE_STRINGS_KEY = 'yt2midi.ukuleleStrings';

type KV = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): KV | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function read(storage: KV | null, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** 寫進去，再讀回來確認；存不進去回 false */
function write(storage: KV | null, key: string, value: string): boolean {
  try {
    storage?.setItem(key, value);
  } catch {}
  return read(storage, key) === value;
}

/** 調音器存的定弦 id；讀不到是 null */
export function readStoredTuning(storage: KV | null = defaultStorage()): string | null {
  return read(storage, TUNING_KEY);
}

/** 是不是烏克麗麗的定弦 id */
export function isUkuleleTuning(id: string | null | undefined): boolean {
  return id === 'ukulele-standard' || id === 'ukulele-low-g';
}

function asStrings(v: string | null): UkuleleStrings | null {
  return v === 'low-g' || v === 'high-g' ? v : null;
}

const listeners = new Set<() => void>();
/** localStorage 存不進去（隱私模式等）時，這次瀏覽先記在記憶體 */
let sessionTuning: string | null = null;
let sessionStrings: UkuleleStrings | null = null;

function notify() {
  listeners.forEach((l) => l());
}

/** 只讀不寫（useSyncExternalStore 的 snapshot 也用它） */
export function currentUkuleleStrings(storage: KV | null = defaultStorage()): UkuleleStrings {
  return sessionStrings ?? asStrings(read(storage, UKULELE_STRINGS_KEY)) ?? ukuleleStringsOf(sessionTuning ?? readStoredTuning(storage));
}

function rememberStrings(strings: UkuleleStrings, storage: KV | null) {
  sessionStrings = write(storage, UKULELE_STRINGS_KEY, strings) ? null : strings;
}

/**
 * 打開調音器（或在調音器換樂器）時先選哪一種定弦。只讀不寫，所以另一把琴的選擇不會被蓋掉。
 * - 吉他、烏克麗麗：存的是另一把琴的定弦，或沒選過 → 這把琴的弦（烏克麗麗照記住的高音 G / 低音 G）；
 * - 半音階不屬於哪把琴，照存的；鋼琴（或沒選過樂器）也照存的，沒有就是預設。
 */
export function tuningIdFor(instrument: string, storage: KV | null = defaultStorage()): TuningId {
  const stored = tuningById(sessionTuning ?? readStoredTuning(storage))?.id ?? null;
  if (stored === 'chromatic') return stored;
  if (instrument === 'ukulele') return currentUkuleleStrings(storage) === 'low-g' ? 'ukulele-low-g' : 'ukulele-standard';
  if (instrument === 'guitar') return 'guitar-standard';
  return stored ?? DEFAULT_TUNING_ID;
}

/** 寫入調音器的定弦（調音器用）；是烏克麗麗定弦時也記成烏克麗麗練習的 4 弦，其他定弦不動它 */
export function saveTuningId(id: string, storage: KV | null = defaultStorage()) {
  if (isUkuleleTuning(id)) {
    rememberStrings(ukuleleStringsOf(id), storage);
  } else if (sessionStrings === null && asStrings(read(storage, UKULELE_STRINGS_KEY)) === null) {
    // 舊資料搬家：在蓋掉 yt2midi.tuning 之前，先把它代表的烏克麗麗 4 弦記下來
    rememberStrings(currentUkuleleStrings(storage), storage);
  }
  sessionTuning = write(storage, TUNING_KEY, id) ? null : id;
  notify();
}

/**
 * /tab 的「4 弦」切換：記成烏克麗麗練習的 4 弦；
 * 調音器正好是烏克麗麗定弦時一起改，吉他、半音階或沒選過時不動調音器。
 */
export function setUkuleleStrings(strings: UkuleleStrings, storage: KV | null = defaultStorage()) {
  rememberStrings(strings, storage);
  if (isUkuleleTuning(sessionTuning ?? readStoredTuning(storage))) {
    const id = strings === 'low-g' ? 'ukulele-low-g' : 'ukulele-standard';
    sessionTuning = write(storage, TUNING_KEY, id) ? null : id;
  }
  notify();
}

/** 測試用：清掉記憶體裡的狀態 */
export function resetUkuleleStringsMemory() {
  sessionTuning = null;
  sessionStrings = null;
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  // 別的分頁（例如調音器）改了定弦，這個分頁也跟著換
  const onStorage = (e: StorageEvent) => (e.key === TUNING_KEY || e.key === UKULELE_STRINGS_KEY || e.key === null) && cb();
  if (typeof addEventListener === 'function') addEventListener('storage', onStorage);
  return () => {
    listeners.delete(cb);
    if (typeof removeEventListener === 'function') removeEventListener('storage', onStorage);
  };
}

/** 使用者設定的烏克麗麗 4 弦（不含 TAB 檔的覆寫） */
export function useUkuleleStrings(): UkuleleStrings {
  return useSyncExternalStore(subscribe, () => currentUkuleleStrings(), () => 'high-g' as UkuleleStrings);
}

/**
 * 這一段畫面要照的烏克麗麗 4 弦，蓋過使用者的設定（TAB 檔寫了低音 G 或高音 G 時）。null = 照設定。
 */
export const StringTuningOverride = createContext<UkuleleStrings | null>(null);

/** 這一段畫面實際用的烏克麗麗 4 弦：TAB 檔的定弦優先，沒有就照設定 */
export function useEffectiveUkuleleStrings(): UkuleleStrings {
  const override = useContext(StringTuningOverride);
  const setting = useUkuleleStrings();
  return override ?? setting;
}

/**
 * 這把琴的空弦音高，給指法、編曲、指板、TAB 捲軸、判定與播放用。
 * 烏克麗麗依 useEffectiveUkuleleStrings；吉他（與鋼琴）是 undefined，等於標準定弦。
 * 回傳的陣列是固定的常數，可以直接放進 useMemo 的相依。
 */
export function useStringOpen(instrument: string | null | undefined): readonly number[] | undefined {
  const strings = useEffectiveUkuleleStrings();
  return instrument === 'ukulele' ? ukuleleOpen(strings) : undefined;
}
