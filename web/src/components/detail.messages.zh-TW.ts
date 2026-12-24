export default {
  linksTitle: 'MIDI 與下載連結',
  linksText: (total: number, midi: number) => `從影片說明擷取，共 ${total} 個${midi > 0 ? `（${midi} 個 MIDI）` : ''}。點了會先做安全檢查再前往。`,
  trusted: '此網站聲明採自由授權 / 公有領域政策',
  otherLinks: (n: number) => `其他連結（${n}）`,
  noMidiLinks: '影片說明裡沒有看起來像 MIDI 或下載的連結，可以看看下方的其他連結。',
  noLinks: '影片說明中沒有找到連結，MIDI 可能放在留言區或作者的頻道首頁。',

  beta: 'Beta',
  /** 有連結時的一行小字，後面接 Beta 標記 */
  captureAlt: <T>(link: (text: string) => T) => ['找不到能用的 MIDI？', link('錄下影片聲音轉成 MIDI')],
  capture: '錄下這部影片的聲音，轉成 MIDI',
  /** mic：這個瀏覽器只能用麥克風錄 */
  captureText: (mic: boolean) =>
    `在你的瀏覽器裡錄音與轉譜，不會上傳；僅供個人練習。Beta 功能：要播完整首影片才能轉，轉出的音符可能比原曲少。${mic ? '這個瀏覽器會改用麥克風錄下喇叭播出的聲音。' : ''}`,
  cannotCapture: <T>(link: (text: string) => T) => [
    '這個瀏覽器不能錄音（需要 https 與麥克風或分頁錄音功能）；可以改用桌機版 Chrome、Edge，或 ',
    link('上傳音檔'),
    ' 轉譜。',
  ],

  rights: '以上連結擷取自影片說明，屬於第三方公開資訊。本站不儲存任何檔案，也不保證其授權狀態；下載或使用前請自行確認。',
  madeForKids: '這是 YouTube 標示「為兒童打造」的影片，本站不記錄與它相關的互動。',
};
