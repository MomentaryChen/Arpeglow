/** 和弦譜即時預覽：編輯頁與找譜頁共用 */
export default {
  // 譜裡寫的資訊，一格一項
  metaTitle: '歌名',
  metaArtist: '演出',
  metaKey: '調',
  metaCapo: '移調夾',
  metaTempo: '速度',
  metaTime: '拍號',
  metaBeatsPerChord: '每個和弦',
  beats: (n: number) => `${n} 拍`,
  beatsFromHere: (n: number) => `以下每個和弦 ${n} 拍`,
  empty: '在左邊輸入或貼上和弦譜，這裡會即時顯示和弦排在歌詞上方的樣子。',
  invalidCount: (n: number) => `有 ${n} 個看不懂的和弦`,
  invalidAt: (line: number, chord: string) => `第 ${line} 行的「${chord}」`,
  invalidHelp: '檢查拼法，例如 Am、G7、C/E、F#m；不是和弦的話拿掉方括號。看不懂的和弦跟彈時會跳過。',
  invalidChord: '看不懂的和弦',
  /** 接在和弦後面，給螢幕閱讀器 */
  invalidChordNote: '（看不懂的和弦）',
  chordCount: (n: number) => (n ? `用到 ${n} 個和弦` : '還沒有看得懂的和弦'),
  holdBar: '延續前一個和弦',
};
