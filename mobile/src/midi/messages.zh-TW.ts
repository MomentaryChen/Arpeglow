/** 連接鋼琴（MidiPanel） */
export default {
  // 播放頁右上角的一行，位子很窄
  noDevice: '未選擇裝置',
  notConnected: '未連接',

  title: '連接鋼琴',
  connecting: '連接中…',
  connect: '連接 MIDI 裝置',
  /** detail 是系統給的原因，可能是英文 */
  connectFailed: (detail: string) => `無法連接 MIDI 裝置：${detail}`,
  noInputs: '沒有找到 MIDI 輸入裝置',
  /** 模擬裝置（fakeAccess.ts）的名稱 */
  fakePiano: '虛擬鋼琴（示範）',
  fakeNote:
    '目前是模擬裝置（虛擬鋼琴），用來測試流程；原生 MIDI 模組（CoreMIDI / Android MIDI）完成後會換成真的琴。沒有琴也可以直接按螢幕上的鍵盤。',
};
