import type { Note } from './note';

/**
 * 曲子的識別碼：同一首曲子的練習分數靠它歸在一起（存在伺服器的 practice_sessions.song_key）。
 *
 * 用「來源」算，不用轉出來的音：
 * - 匯入的 MIDI 檔、轉譜的音檔 → 檔案內容
 * - 自己錄的彈奏 → 錄到的音
 * 轉譜時調參數會讓音改變，但來源一樣，紀錄就不會被拆成好幾首。
 *
 * 純 JS 的 128-bit 雜湊（四條 32-bit 乘法雜湊，cyrb128 的作法），不用 crypto.subtle：
 * 那只在 HTTPS / localhost 可用，而且是非同步的。不需要防偽造，只要不同曲子幾乎不會撞在一起。
 */
export function hashBytes(bytes: Uint8Array): string {
  let h1 = 1779033703 ^ bytes.length;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < bytes.length; i++) {
    const k = bytes[i];
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1, h2, h3, h4].map((h) => (h >>> 0).toString(16).padStart(8, '0')).join('');
}

/** 檔案內容（瀏覽器的 File / Blob 直接傳進來即可；這個套件不依賴 DOM） */
export async function fileSongKey(file: { arrayBuffer(): Promise<ArrayBuffer> }): Promise<string> {
  return hashBytes(new Uint8Array(await file.arrayBuffer()));
}

/** 錄音：用音高與時間（取到毫秒）算 */
export function notesSongKey(notes: Note[]): string {
  const s = notes.map((n) => `${n.pitch},${Math.round(n.start * 1000)},${Math.round(n.duration * 1000)}`).join(';');
  return hashBytes(new TextEncoder().encode(s));
}
