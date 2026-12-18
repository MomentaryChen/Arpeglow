/**
 * 吉他、烏克麗麗的練習搬家提示。
 * 以前鋼琴練習頁（/midi）有「練習樂器」可以換成吉他、烏克麗麗，選過就記在 yt2midi.practiceInstrument。
 * 現在吉他、烏克麗麗在自己的模式練（TAB 指彈 /tab），/midi 只練鋼琴：這個 key 不再拿來決定樂器，
 * 只用來對以前選過吉他、烏克麗麗的人說一次「搬家了」。使用者切換或按「知道了」時把這個 key 刪掉，之後不再提示。
 * 模組載入時不碰 localStorage，Node 測試可以直接 import。
 */
export const OLD_PRACTICE_INSTRUMENT_KEY = 'yt2midi.practiceInstrument';

type KV = Pick<Storage, 'getItem' | 'removeItem'>;

function defaultStorage(): KV | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** 以前在 /midi 選過的吉他或烏克麗麗；沒選過、選的是鋼琴或讀不到都是 null */
export function movedInstrument(storage: KV | null = defaultStorage()): 'guitar' | 'ukulele' | null {
  try {
    const v = storage?.getItem(OLD_PRACTICE_INSTRUMENT_KEY);
    return v === 'guitar' || v === 'ukulele' ? v : null;
  } catch {
    return null;
  }
}

/** 提示處理完了（切換或知道了）：刪掉舊的 key，之後不再提示 */
export function dismissMoved(storage: KV | null = defaultStorage()) {
  try {
    storage?.removeItem(OLD_PRACTICE_INSTRUMENT_KEY);
  } catch {}
}
