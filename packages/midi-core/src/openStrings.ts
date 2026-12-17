/**
 * 弦樂器的標準空弦音高（MIDI）。順序跟 instrument.ts 一樣：index 0 是指板圖最上面那一列（朝向自己的那根）。
 *
 * 獨立成沒有 import 的小檔案：instrumentProfiles 只需要這兩組數字，
 * 不用把 instrument.ts（指法計算，連帶 practice / score / timing）拉進網頁首頁的入口 JS。
 */

/** 吉他標準調音，6 弦 E2 起 */
export const GUITAR_OPEN: readonly number[] = [40, 45, 50, 55, 59, 64];

/** 烏克麗麗標準高音 G（re-entrant）。4 弦 G4 比 3 弦 C4 高。 */
export const UKULELE_OPEN: readonly number[] = [67, 60, 64, 69];
