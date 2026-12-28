/** 秒 → 「1:05」。獨立成一個檔案：只要這個函式的頁面（轉譜頁）才不會連 MidiPreview（練習畫面）一起下載 */
export function fmtTime(sec: number) {
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
