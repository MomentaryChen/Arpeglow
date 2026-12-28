/** 新增與編輯和弦譜（/chords/edit） */
export default {
  practice: '練習',
  newSheet: '新增和弦譜',
  editSheet: '編輯和弦譜',
  notice: (synced: boolean) =>
    `只貼上你有權使用的和弦譜。${synced ? '和弦譜存在這台裝置上，並私人同步到你的帳號，只有你看得到。' : '和弦譜只存在這台裝置上，不會上傳。'}`,
  notPersistent: '這個瀏覽器不能把和弦譜存在裝置上（可能是隱私模式），重新整理後就會不見。',
  loading: '讀取和弦譜…',
  notFound: '找不到這份和弦譜',
  notFoundHint: '可能已經刪除了，或是存在別的瀏覽器、別的裝置上。',
  backToPractice: '回練習',
  leaveConfirm: '還沒儲存的修改會不見，確定要離開嗎？',
  replaceConfirm: '匯入會取代目前的內容，確定嗎？',

  songTitle: '歌名',
  songTitleExample: '例如：小星星',
  sheet: '和弦譜',
  sheetExample: '[C]一閃一閃[F]亮晶[C]晶\n| C | F G | C |',

  convertOffer: <T>(strong: (text: string) => T) => [
    strong('這份譜的和弦是網路上常見的寫法（寫在歌詞上一行，或沒有加方括號）。'),
    '要轉換成和弦譜格式嗎？右邊預覽顯示的是轉換後的樣子。',
  ],
  convert: '轉換成和弦譜格式',
  keepOriginal: '保持原樣',

  tools: '移調與檔案',
  transpose: '移調',
  semitoneDown: '降半音',
  semitoneUp: '升半音',
  // 兩個移調按鈕中間的字，短
  keyOf: (key: string) => `${key} 調`,
  keyMaybe: (keys: readonly string[]) => `可能是 ${keys.join(' 或 ')} 調`,
  keyUnknown: '調不確定',
  /** 移了幾個半音，接在調的後面 */
  shifted: (n: number) => `（${n > 0 ? `+${n}` : n}）`,
  importFile: '匯入檔案',
  exportFile: '匯出 .txt',

  /** 寫法說明：…Example 是示範的寫法，跟那個語言的歌詞一起換；<code> 由 code 包 */
  help: {
    title: '和弦譜怎麼寫？',
    inlineExample: '[C]一閃一閃[F]亮晶晶',
    inline: '和弦放在方括號裡，寫在它開始的那個字前面。',
    sharedExample: '鐘聲響起[C][G/B]',
    shared: <T>(code: (text: string) => T) => [
      '兩個和弦緊貼在一起（中間沒有字也沒有空白）＝同一小節，各彈一半；要各彈一整個就在中間加空白：',
      code('[C] [G/B]'),
      '。',
    ],
    bars: '小節行：以 | 開頭，| 分小節；一小節兩個和弦就各彈一半，空小節＝延續前一個和弦。',
    titleExample: '{title: 小星星}',
    info: '歌名、調、移調夾、速度（每分鐘幾拍）、拍號，放在任一行都可以。',
    beats: <T>(code: (text: string) => T) => [
      '歌詞行每個和弦幾拍（沒寫就是一小節）。寫在第一個和弦之前是整首的預設；寫在中間就從那一行起改，例如主歌前寫 ',
      code('{beats: 2}'),
      '、副歌前寫 ',
      code('{beats: 4}'),
      '。小節行照小節線，不受影響。',
    ],
    chordBeatsExample: '但偏[C:2]偏 雨漸[D:2]漸',
    chordBeats: '只改這一個和弦的拍數，寫在和弦後面、用冒號隔開。同一行的和弦長短不一樣時用。',
    verseExample: '主歌:',
    chorusExample: '副歌：',
    sections: '段落標籤，單獨一行。',
    commentExample: '# 輕一點',
    comments: '註解，不影響和弦。',
    convert: <T>(code: (text: string) => T) => [
      '從網路上複製的譜，和弦寫在歌詞上一行（也可以是小寫的 ',
      code('am em'),
      '、全形的 ',
      code('Ａｍ'),
      '）， 或直接寫在歌詞中間、沒有方括號（',
      code('C 晚風吹過 G 小小的窗'),
      '，至少兩行），貼上後可以一鍵轉換；',
      code('【主歌】'),
      '、',
      code('Verse 1'),
      ' 這種段落名稱、',
      code('Capo 2'),
      '、',
      code('拍號：3/4'),
      '、',
      code('BPM 72'),
      ' 這種說明也會一起轉。',
    ],
  },

  preview: '預覽',
  previewConverted: '轉換後的樣子（還沒套用）',

  errors: {
    tooLarge: '檔案太大了，和弦譜通常只有幾 KB。',
    saveFailed: '存不起來，請再試一次。',
  },
  saved: '已儲存在這台裝置上',
  unsaved: '有還沒儲存的修改',
  // 頁面下緣的三個按鈕，手機上並排
  cancel: '取消',
  save: '儲存',
  saveAndPlay: '儲存並練習',
};
