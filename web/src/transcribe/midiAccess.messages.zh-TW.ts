export default {
  blocked: '沒有取得 MIDI 存取權限。請在瀏覽器的網站設定裡允許 MIDI 裝置，再重新整理頁面。',
  /** detail 是瀏覽器給的錯誤訊息，不翻譯 */
  failed: (detail: string) => `無法連接 MIDI 裝置：${detail}`,
};
