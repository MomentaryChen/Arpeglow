/**
 * 吉他、烏克麗麗模式的轉譜（/transcribe）：鋼琴是鋼琴、吉他是吉他，彈吉他的人不用先換到鋼琴模式才能轉譜。
 * 純函式、不碰 localStorage，node 測試直接載得起來。
 */
import type { SourceInstrument } from '@arpeglow/midi-core/songLibrary';

export type StringKind = 'guitar' | 'ukulele';

/** 網站目前的樂器（InstrumentProfile.id）是不是弦樂器（吉他、烏克麗麗）；鋼琴回傳 null */
export function stringKindOf(profile: string): StringKind | null {
  return profile === 'guitar' || profile === 'ukulele' ? profile : null;
}

/**
 * 轉譜頁一打開時「影片裡的樂器」選哪個。
 * - 鋼琴模式：照舊用上次的選擇（yt2midi.transcribeSource，沒選過是鋼琴）。
 * - 吉他、烏克麗麗模式：一律從吉他開始，不讀也不寫那個 key，鋼琴模式記住的選擇不會被吉他模式改掉。
 *   烏克麗麗也用吉他的預設：同樣是撥弦、會衰減的音色，八度、十二度泛音一樣強；
 *   沒有烏克麗麗錄音可以量，另開一個來源樂器（存進我的曲子、會同步）不會比較準。
 */
export function initialSource(profile: string, stored: () => SourceInstrument): SourceInstrument {
  return stringKindOf(profile) ? 'guitar' : stored();
}

/** 換來源樂器時要不要記住：只有鋼琴模式記（吉他、烏克麗麗模式每次都從吉他開始） */
export function remembersSource(profile: string): boolean {
  return stringKindOf(profile) === null;
}

/** 存到我的曲子之後直接打開這一首：鋼琴到練習，吉他、烏克麗麗到 TAB 指彈 */
export function songHref(kind: StringKind | null, key: string): string {
  return `${kind ? '/tab' : '/midi'}?${new URLSearchParams({ song: key }).toString()}`;
}
