/** 和弦跟彈頁的「換一首」清單（ChordSongPicker）。第二行很窄，超出會被截掉 */
export default {
  untitled: '未命名的和弦譜',
  keyOf: (key: string) => `${key} 調`,
  capo: (fret: number) => `移調夾 ${fret}`,
  noChords: '還沒有和弦',
  /** 譜指定的樂器，跟現在拿的不同才寫 */
  sheetFor: (instrument: string) => `${instrument}譜`,
  demo: '示範曲',
  mine: '我的和弦譜',
  mineEmpty: '貼上自己的和弦譜，存好就會出現在這裡。',
  readFailed: '讀不到這台裝置上的和弦譜。示範曲還是可以彈。',
  paste: '貼上和弦譜',
  find: '找譜',
  all: '全部和弦譜',
};
