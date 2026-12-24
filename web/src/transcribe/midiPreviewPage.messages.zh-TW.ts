export default {
  /** 錄音的檔名，不含副檔名。stamp 是 20261207-1530 */
  recordingName: (stamp: string) => `Arpeglow-錄音-${stamp}`,

  /** 載入失敗、曲庫的訊息 */
  demoFailed: '示範曲載入失敗，請改開自己的 MIDI 檔。',
  libraryFull: (max: number) => `我的曲子已經存滿 ${max} 首，這首沒有存進去；刪掉一些舊的再開一次就會存。`,
  notSaved: '這首沒有存進我的曲子（瀏覽器的儲存空間可能不足）。',
  songGone: '找不到這首曲子，可能已經在別的分頁刪除了。',
  songMissing: '找不到這首曲子：可能已經刪除，或還沒同步到這台裝置。',
  openFailed: (reason: string) => `無法開啟這首曲子：${reason}`,
  pinFailed: '釘選失敗，請重新整理頁面再試一次。',
  deleteFailed: '刪除失敗，請重新整理頁面再試一次。',
  confirmDelete: (name: string) => `從我的曲子刪除「${name}」？`,

  demoSongs: '示範曲',
  demoDetail: '內建，右手旋律加左手伴奏',
  mySongs: '我的曲子',
  mySongsEmpty: '開過的 MIDI 檔和錄音會留在這裡，下次點一下就能練。',
  /** key 是 midi-core songLibrary.ts 的 SongSource */
  sources: { file: 'MIDI 檔', recording: '我的錄音', transcription: '轉譜結果' },
  /** 這幾句的 shown 是加了千分位的數字 */
  notes: (n: number, shown: string) => `${shown} 個音符`,
  lessonInfo: (n: number, teaches: string) => `入門課程第 ${n} 課：${teaches}`,
  recordingInfo: (n: number, shown: string, time: string, bpm: number) => `${shown} 個音符，${time}，你的錄音，速度 ${bpm} BPM`,
  songInfo: (n: number, shown: string, time: string, tracks: number, drums: number, drumsShown: string) =>
    `${shown} 個音符，${time}，${tracks} 軌${drums > 0 ? `，略過鼓組 ${drumsShown} 個音` : ''}`,

  /** 以前在這頁練吉他、烏克麗麗的人看到的提示 */
  movedLabel: '練習搬家了',
  moved: {
    guitar: <T>(strong: (text: string) => T) => [
      strong('吉他的練習搬到吉他模式了。'),
      '這一頁只練鋼琴；吉他的跟彈（指板、TAB 捲軸、示範曲和我的曲子）在「TAB 指彈」。',
    ],
    ukulele: <T>(strong: (text: string) => T) => [
      strong('烏克麗麗的練習搬到烏克麗麗模式了。'),
      '這一頁只練鋼琴；烏克麗麗的跟彈（指板、TAB 捲軸、示範曲和我的曲子）在「TAB 指彈」。',
    ],
  },
  movedGo: (instrument: string) => `換到${instrument}模式，去 TAB 指彈`,
  movedOk: '知道了',

  changeSong: '換一首',
  downloadRecording: '下載 .mid',
  openFile: '開 MIDI 檔',
  toLibrary: '回曲庫',
  chooseInput: '你要用什麼彈',
  devices: '接琴與錄音',
  devicesHint: '在琴上彈、開麥克風哼一個音、用電腦鍵盤，或用滑鼠按住下面的琴鍵（可以按著滑過去），鍵盤會跟著亮。',
};
