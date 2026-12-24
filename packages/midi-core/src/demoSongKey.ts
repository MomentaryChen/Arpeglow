/**
 * 內建示範曲的識別碼（hashBytes(demoMidiBytes())）與顯示的名稱。直接寫成常數，
 * 只要對識別碼的地方（練習紀錄頁）才不用載入 MIDI 解析器。demoSong.test.ts 會檢查跟算出來的一樣。
 */
export const DEMO_SONG_KEY = 'e94b828fdefccd3ca5a69ab3fdbc113f'; // pragma: allowlist secret
// eslint-disable-next-line arpeglow/han-text -- 跟檔案裡的 DEMO_NAME 一樣；顯示請改用 demoTitle()
export const DEMO_TITLE = '歡樂頌 Ode to Joy（示範）';
