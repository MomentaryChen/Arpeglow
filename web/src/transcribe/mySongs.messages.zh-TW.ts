export default {
  title: '我的曲子',
  songs: (n: number) => `${n} 首`,
  /** key 是 midi-core songLibrary.ts 的 SongSource */
  sources: { file: 'MIDI 檔', recording: '我的錄音', transcription: '轉譜結果' },
  /** shown 是加了千分位的 n */
  notes: (n: number, shown: string) => `${shown} 音`,
  open: (name: string) => `開啟 ${name}`,
  pin: '釘選',
  unpin: '取消釘選',
  pinSong: (name: string) => `釘選 ${name}`,
  unpinSong: (name: string) => `取消釘選 ${name}`,
  remove: '從我的曲子刪除',
  removeSong: (name: string) => `刪除 ${name}`,
  empty: '開過的 MIDI 檔和錄音會存在這個瀏覽器裡，下次直接從這裡點開彈奏，不用再選一次檔案。',
  synced: '存在這個瀏覽器，並私人同步到你的帳號（只有你看得到）；換裝置登入同一個帳號也看得到。',
  localOnly: '只存在這個瀏覽器，不會上傳；清除瀏覽器資料或換瀏覽器就看不到。',

  exportBackup: '匯出備份',
  exportHint: '下載這個瀏覽器裡的曲子，檔案留在你的裝置上，不會上傳',
  importBackup: '匯入備份',
  importHint: '從備份檔把曲子放回這個瀏覽器',
  chooseBackup: '選擇曲子備份檔',
  exported: (n: number) => `已匯出 ${n} 首。`,
  exportUnavailable: '這個瀏覽器無法使用我的曲子，無法匯出。',
  exportFailed: '匯出失敗，請稍後再試。',
  importUnavailable: '這個瀏覽器無法使用我的曲子，無法匯入。',
  importFailed: '匯入失敗，請稍後再試。',
};
