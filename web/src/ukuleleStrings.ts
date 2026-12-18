import { createContext, useContext, useSyncExternalStore } from 'react';
import { ukuleleOpen, ukuleleStringsOf, type UkuleleStrings } from '@arpeglow/midi-core/tunings';

/**
 * 烏克麗麗的 4 弦：高音 G（預設）或低音 G。
 *
 * 規則（只有一個來源）：沿用調音器的 yt2midi.tuning，不另外開 key。
 * - 值是 'ukulele-low-g' → 烏克麗麗練習（TAB 捲軸、指板、編曲、跟彈判定、和弦聲）用低音 G；
 * - 其他值（'ukulele-standard'、吉他、半音階、沒選過）→ 高音 G。
 * - /tab 的「4 弦」切換寫回同一個 key（'ukulele-low-g' / 'ukulele-standard'），所以調音器打開時也會是同一種定弦。
 * - TAB 檔自己寫了烏克麗麗定弦時照檔案（StringTuningOverride），不寫回這個 key。
 * 吉他、鋼琴不受影響。模組載入時不碰 window / localStorage，Node 測試可以直接 import。
 */
export const TUNING_KEY = 'yt2midi.tuning';

type KV = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): KV | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** 調音器存的定弦 id；讀不到是 null */
export function readStoredTuning(storage: KV | null = defaultStorage()): string | null {
  try {
    return storage?.getItem(TUNING_KEY) ?? null;
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();
/** localStorage 存不進去（隱私模式等）時，這次瀏覽先記在記憶體 */
let sessionTuning: string | null = null;

/** 寫入調音器的定弦（調音器與 /tab 的切換共用），並通知這個分頁裡用到的地方 */
export function saveTuningId(id: string, storage: KV | null = defaultStorage()) {
  try {
    storage?.setItem(TUNING_KEY, id);
  } catch {}
  sessionTuning = readStoredTuning(storage) === id ? null : id;
  listeners.forEach((l) => l());
}

export function currentUkuleleStrings(storage: KV | null = defaultStorage()): UkuleleStrings {
  return ukuleleStringsOf(sessionTuning ?? readStoredTuning(storage));
}

/** 切換烏克麗麗 4 弦（寫回調音器的選擇） */
export function setUkuleleStrings(strings: UkuleleStrings, storage: KV | null = defaultStorage()) {
  saveTuningId(strings === 'low-g' ? 'ukulele-low-g' : 'ukulele-standard', storage);
}

/** 測試用：清掉記憶體裡的狀態 */
export function resetUkuleleStringsMemory() {
  sessionTuning = null;
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  // 別的分頁（例如調音器）改了定弦，這個分頁也跟著換
  const onStorage = (e: StorageEvent) => e.key === TUNING_KEY && cb();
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
