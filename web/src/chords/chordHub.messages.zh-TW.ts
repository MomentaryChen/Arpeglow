export default {
  title: '練習',
  paste: '貼上和弦譜',
  openTab: '開 TAB 檔',
  find: '找譜',
  reading: '讀取中…',

  key: (k: string) => `${k} 調`,
  capo: (n: number) => `移調夾 ${n}`,
  bpm: (n: number) => `${n} 拍／分`,
  /** 譜是給另一把琴的：name 是樂器名稱 */
  madeFor: (name: string) => name,
  noChords: '（還沒有和弦）',
  /** 沒練過的譜，日期那一格；date 只有 unit 是 'date' 時才有 */
  edited: (unit: 'now' | 'minute' | 'hour' | 'yesterday' | 'day' | 'date', n: number, date: string) =>
    `編輯於 ${{ now: '剛剛', minute: `${n} 分鐘前`, hour: `${n} 小時前`, yesterday: '昨天', day: `${n} 天前`, date }[unit]}`,
  untitled: '未命名的和弦譜',
  listen: '試聽',
  edit: '編輯',
  listenTo: (title: string) => `試聽〈${title}〉`,
  editSheet: (title: string) => `編輯〈${title}〉`,
  removeSheet: (title: string) => `刪除〈${title}〉`,
  removeFile: (name: string) => `刪除 ${name}`,
  confirmFile: (name: string) => `從最近開過的檔案刪除「${name}」？`,
  confirmSong: (name: string) => `從我的曲子刪除「${name}」？兩種樂器的練習頁都會看不到這一首。`,
  deleted: (title: string) => `已刪除〈${title}〉`,
  undo: '復原',

  notPersistent: '這個瀏覽器不能把和弦譜存在裝置上（可能是隱私模式），重新整理後就會不見，也不能從清單開始跟彈。',
  errors: {
    list: '讀不到這台裝置上的和弦譜。',
    remove: '刪除失敗，請重新整理頁面再試一次。',
    pin: '釘選失敗，請重新整理頁面再試一次。',
  },

  demoText: { guitar: '三個和弦，跟著和弦譜刷一次，看看練習是什麼樣子。', ukulele: '一閃一閃亮晶晶：三個和弦，邊彈邊唱第一首歌。' },
  noSheets: '還沒有和弦譜',
  /** code：和弦譜的一小段，照原樣顯示 */
  whatIsASheet: <T,>(code: (sheet: string) => T) => ['和弦譜就是歌詞加上和弦，例如 ', code('[C]一閃一閃[F]亮晶晶'), '：和弦寫在它開始的那個字前面。從網路上複製、或自己寫一份貼進來，就能跟著練。'],
  addSheet: '新增和弦譜',

  chordsTitle: '和弦跟彈',
  chordsText: { guitar: '看著和弦圖按好，和弦譜跟著節拍往前走，照刷法刷。', ukulele: '看著四根弦的和弦圖按好，跟著刷法換和弦，邊彈邊唱。' },
  chordsDemo: '開始練示範曲',
  listenDemo: (title: string) => `試聽示範曲〈${title}〉`,
  tabTitle: 'TAB 指彈',
  tabText: { guitar: '看著指板和 TAB 彈，彈中就點亮光軌。可以開 Guitar Pro、MusicXML，或把錄音轉成譜。', ukulele: '想彈旋律？照 TAB 譜一個音一個音彈，彈中就亮。' },
  tabDemo: '先玩示範曲',
  tabOpen: '開自己的譜',
  drillsTitle: '小練習',
  drillsText: { guitar: '還沒決定彈哪首？先練兩分鐘的刷弦拍子，或在指板上找音。', ukulele: '唱歌前先練兩分鐘：把刷法拍穩，認四根弦上的音。' },
  drillsGo: '選一個練習',

  /** title：最近練過的一首，沒有是空字串。byName、byTitle 是兩個連結 */
  findHint: <T,>(title: string, byName: (text: string) => T, byTitle: (text: string) => T) =>
    title ? ['還沒有譜？', byName('用歌名找譜'), '，或', byTitle(`找〈${title}〉的譜`)] : ['還沒有譜？', byName('用歌名找譜')],
  records: <T,>(link: (text: string) => T) => [link('練習紀錄 →'), ' 看 TAB 指彈的成績和這裡的和弦跟彈摘要。'],
};
