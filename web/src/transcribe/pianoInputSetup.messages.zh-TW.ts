export default {
  // ── 狀態燈（一行，手機上也要放得下） ──
  lightHint: '點一下換輸入：接上的琴、麥克風，或螢幕鍵盤（試玩）',
  lightNone: '輸入：選擇用什麼彈',
  /** device：連著的琴的名稱，沒有是 null；ready：已經有 MIDI 權限 */
  lightMidi: (device: string | null, live: boolean, ready: boolean) =>
    `輸入：${device ? `鋼琴：${device}` : '鋼琴（未連線）'}${live ? '' : ready ? '（沒有偵測到琴）' : '（按學或考時連線）'}`,
  /** heard：正在聽到的音 */
  lightMicOn: (heard: string | null) => `輸入：麥克風 · ${heard ?? '在聽'}`,
  lightMicOff: (denied: boolean) => `輸入：麥克風${denied ? '（沒有權限）' : '（按學或考時開啟）'}`,
  lightScreen: '輸入：螢幕鍵盤（試玩）',

  // ── 選擇用什麼彈 ──
  region: '用什麼彈',
  title: '用什麼彈？',
  keep: '不換',
  cancel: '取消',
  lead: '選一次就記在這台裝置；之後點練習區上面的「輸入」可以換。琴鍵與麥克風的聲音只在你的瀏覽器裡處理，不會上傳。',
  /** insecure：網址不是 HTTPS；不然是瀏覽器不支援 */
  noMidi: (insecure: boolean) =>
    `${
      insecure
        ? '這個網址不是 HTTPS，瀏覽器不讓網頁連接 MIDI 鋼琴。'
        : '這個瀏覽器不能連接 MIDI 鋼琴（不支援 Web MIDI）：Safari，以及 iPhone、iPad 上的所有瀏覽器都不支援。'
    }要接琴請改用電腦上的 Chrome 或 Firefox；也可以用下面的麥克風，或螢幕鍵盤試玩。`,

  midiTitle: '接上的鋼琴／電子琴',
  midiPlugIn: '先用 USB 或藍牙 MIDI 把琴接上電腦，再按連接。瀏覽器會詢問是否允許存取 MIDI 裝置（Firefox 會請你安裝一個網站權限附加元件）。',
  midiMissing: '沒有偵測到 MIDI 琴。用 USB 或藍牙 MIDI 把琴接上電腦，接好會自動出現，不用重新整理。',
  midiConnected: <T>(bold: (device: string) => T, device: string) => ['已連線：', bold(device), '，按一個鍵確認'],
  midiChange: '換一台：',
  midiPick: '選一台：',
  ownSound: '這台琴自己會出聲嗎？',
  ownSoundYes: '會（數位鋼琴），電腦不發聲，才不會聽到兩次',
  ownSoundNo: '不會，用電腦的鋼琴音色發聲',

  micTitle: '麥克風',
  micLead:
    '對著琴開麥克風，一次聽一個音：和弦要一個一個彈，只能「學（等待）」，不能考節奏。按下按鈕瀏覽器才會詢問權限；聲音只在這台裝置上即時分析，不錄音、不上傳。',
  micTest: '開啟麥克風並試音',
  /** heard：聽到的音，還沒有是「…」 */
  micHeard: <T>(bold: (heard: string) => T, heard: string) => ['在聽，彈一個音試試：', bold(heard)],

  screenTitle: '螢幕鍵盤／電腦鍵盤',
  screenLead: <T>(bold: (text: string) => T) => [
    '用滑鼠點下方的鍵盤，或用電腦鍵盤（A S D F…）。可以練，但這是',
    bold('試玩'),
    '：不記分數、段落熟練度與練習紀錄。',
  ],
  screenTry: '用螢幕鍵盤試玩',
};
