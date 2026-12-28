/** 和弦模式的首頁 */
export default {
  brand: 'Arpeglow 琶光',
  lead: (instrument: string) => `用${instrument}跟著和弦譜彈：看和弦圖、跟著拍子刷`,

  demo: '示範曲',
  songTitle: (title: string) => `〈${title}〉`,
  demoText: '只用三個和弦，適合第一次跟彈。',
  startDemo: '開始跟彈',
  listenDemo: '試聽示範曲的和弦伴奏',

  mySheets: '我的和弦譜',
  addSheet: '＋ 新增和弦譜',
  notPersistent: '這台裝置現在存不了檔案：和弦譜只留到關掉 App 為止。',
  listFailed: '讀不到這台裝置上的和弦譜。',
  deleted: (title: string) => `已刪除「${title}」`,
  undo: '復原',
  noSheets: '還沒有和弦譜',
  whatIsASheet: '和弦譜就是歌詞加上和弦，例如 [C]一閃一閃[F]亮晶晶。從網路上複製、和弦寫在歌詞上一行的譜，貼上後可以一鍵轉換。',
  credit: 'Arpeglow 琶光 · FSL-1.1-ALv2。和弦譜只存在這台裝置上，不會上傳。',

  // 清單的一份譜
  keyOf: (key: string) => `${key} 調`,
  /** 接在列出的和弦後面：還有幾個沒列出來 */
  moreChords: (n: number) => ` …＋${n}`,
  /** when 是 midi-core 的 formatEdited()：「剛剛」「3 天前」「2026/12/1」 */
  edited: (when: string) => `${when}編輯`,
  // 四個並排的按鈕，手機上很窄；…Sheet 是給螢幕閱讀器的
  play: '跟彈',
  listen: '試聽',
  edit: '編輯',
  remove: '刪除',
  playSheet: (title: string) => `跟彈 ${title}`,
  listenSheet: (title: string) => `試聽 ${title}`,
  editSheet: (title: string) => `編輯 ${title}`,
  removeSheet: (title: string) => `刪除 ${title}`,
};
