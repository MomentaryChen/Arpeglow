/** 新增與編輯和弦譜 */
export default {
  back: '和弦譜',
  backToList: '回和弦譜清單',
  newSheet: '新增和弦譜',
  editSheet: '編輯和弦譜',
  save: '儲存',
  saveAndPlay: '儲存並跟彈',
  saved: '已儲存',
  errors: { empty: '先貼上或輸入和弦譜。', saveFailed: '存不進去這台裝置，請再試一次。' },

  // 有沒存的修改就離開
  unsaved: '還沒儲存',
  unsavedText: '離開的話這次的修改會不見。',
  keepEditing: '繼續編輯',
  discard: '不存了',

  notFound: '找不到這份和弦譜',
  notFoundText: '可能已經刪除了。',

  title: '標題',
  titleExample: '例如：小星星',
  titleLabel: '和弦譜標題',
  sheet: '和弦譜',
  sheetExample: '[C]一閃一閃[F]亮晶[C]晶\n| C | F G | C |',
  sheetLabel: '和弦譜原文',
  convertOffer: '這份譜的和弦是網路上常見的寫法（寫在歌詞上一行，或沒有加方括號）。要轉換成和弦譜格式嗎？預覽顯示的是轉換後的樣子。',
  convert: '轉換成和弦譜格式',
  keepOriginal: '保持原樣',
  help: '格式：[C]歌詞 把和弦放在字前面；| C | G | 是小節行；{key: G}、{tempo: 90}、{capo: 2} 寫資訊。',

  preview: '預覽',
  previewConverted: '預覽（轉換後的樣子，還沒套用）',
  previewEmpty: '輸入或貼上和弦譜，這裡會即時顯示和弦排在歌詞上方的樣子。',
  invalid: (list: readonly { chord: string; lineNo: number }[]) =>
    `有 ${list.length} 個看不懂的和弦：${list.map((x) => `第 ${x.lineNo} 行「${x.chord}」`).join('、')}。跟彈時會跳過。`,
  chordsUsed: (chords: readonly string[]) => (chords.length ? `用到 ${chords.length} 個和弦：${chords.join(' ')}` : '還沒有看得懂的和弦'),
};
