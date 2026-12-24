export default {
  start: '錄下我的彈奏',
  stop: '停止錄音',
  ready: '準備錄音',
  readyHint: '開始彈吧，從第一個音開始計時',
  recording: '錄音中',
  /** 引號裡是 MidiDevicePanel 的選項名稱 */
  silentHint: '聽不到自己彈的音？確認上方「用電腦的鋼琴音色發聲」有勾選。',
  /** replaces：已經載入一首，錄完會被取代 */
  hint: (replaces: boolean) => `力度與延音踏板都會錄下來，錄完可以在這裡播放、看譜，並下載 .mid${replaces ? '；會取代目前載入的曲子' : ''}。`,
  empty: '沒有錄到任何音。',
};
