/** 音檔轉 MIDI 的試聽播放器（ListenPlayer.tsx） */
export default {
  listen: '試聽',
  play: '播放',
  pause: '暫停',
  position: '播放位置',
  mix: '播放內容',
  mixHint: '兩個都勾可以疊在一起比對',
  mixResult: '轉譜結果',
  mixOriginal: '原音',
  volume: '音量',
  fullScore: '全譜',
  soundLoading: '鋼琴音色載入中，先用簡易音色…',
  soundFailed: '鋼琴音色載入失敗，改用簡易音色',
  loadingStaff: '載入五線譜…',
  loadingScore: '載入樂譜…',
  /** 太高或太低、這把琴彈不到的音 */
  folded: (instrument: string) => `有些音超出${instrument}的音域，TAB 上移了八度；播放和下載的是轉出來的音高。`,
  /** 全譜上的標題 */
  scoreTitle: (title: string, instrument: string) => `${title}（${instrument}）`,
};
