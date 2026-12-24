/** 練習頁（/chords）的字。兩列譜共用的在 components/songShelf/shelfText.ts */
type Kind = 'guitar' | 'ukulele';

export const hubText = {
  title: '練習',
  paste: '貼上和弦譜',
  openTab: '開 TAB 檔',
  find: '找譜',
  reading: '讀取中…',

  key: (k: string) => `${k} 調`,
  capo: (n: number) => `移調夾 ${n}`,
  bpm: (n: number) => `${n} 拍／分`,
  madeFor: { guitar: '吉他', ukulele: '烏克麗麗' } satisfies Record<Kind, string>,
  noChords: '（還沒有和弦）',
  edited: (when: string) => `編輯於 ${when}`,
  untitled: '未命名的和弦譜',
  tools: { listen: '試聽', edit: '編輯' },
  listenTo: (title: string) => `試聽〈${title}〉`,
  editSheet: (title: string) => `編輯〈${title}〉`,
  removeSheet: (title: string) => `刪除〈${title}〉`,
  removeFile: (name: string) => `刪除 ${name}`,
  confirmFile: (name: string) => `從最近開過的檔案刪除「${name}」？`,
  confirmSong: (name: string) => `從我的曲子刪除「${name}」？兩種樂器的練習頁都會看不到這一首。`,
  deleteFailed: '刪除失敗，請重新整理頁面再試一次。',
  pinFailed: '釘選失敗，請重新整理頁面再試一次。',
  deleted: (title: string) => `已刪除〈${title}〉`,
  undo: '復原',

  notPersistent: '這個瀏覽器不能把和弦譜存在裝置上（可能是隱私模式），重新整理後就會不見，也不能從清單開始跟彈。',
  listFailed: '讀不到這台裝置上的和弦譜。',

  demo: '小星星',
  demoText: { guitar: '三個和弦，跟著和弦譜刷一次，看看練習是什麼樣子。', ukulele: '一閃一閃亮晶晶：三個和弦，邊彈邊唱第一首歌。' } satisfies Record<Kind, string>,
  demoLyric: '一閃一閃亮晶晶',
  noSheets: '還沒有和弦譜',
  whatIsASheet: ['和弦譜就是歌詞加上和弦，例如 ', '[C]一閃一閃[F]亮晶晶', '：和弦寫在它開始的那個字前面。從網路上複製、或自己寫一份貼進來，就能跟著練。'],
  addSheet: '新增和弦譜',

  chords: {
    title: '和弦跟彈',
    text: { guitar: '看著和弦圖按好，和弦譜跟著節拍往前走，照刷法刷。', ukulele: '看著四根弦的和弦圖按好，跟著刷法換和弦，邊彈邊唱。' } satisfies Record<Kind, string>,
    demo: '開始練示範曲',
    listen: '試聽',
    listenDemo: '試聽示範曲〈小星星〉',
  },
  tab: {
    title: 'TAB 指彈',
    text: { guitar: '看著指板和 TAB 彈，彈中就點亮光軌。可以開 Guitar Pro、MusicXML，或把錄音轉成譜。', ukulele: '想彈旋律？照 TAB 譜一個音一個音彈，彈中就亮。' } satisfies Record<Kind, string>,
    demo: '先玩示範曲',
    open: '開自己的譜',
  },
  drills: {
    title: '小練習',
    text: { guitar: '還沒決定彈哪首？先練兩分鐘的刷弦拍子，或在指板上找音。', ukulele: '唱歌前先練兩分鐘：把刷法拍穩，認四根弦上的音。' } satisfies Record<Kind, string>,
    go: '選一個練習',
  },

  findHint: '還沒有譜？',
  findByName: '用歌名找譜',
  findFor: (title: string) => [`，或`, `找〈${title}〉的譜`],
  records: '練習紀錄 →',
  recordsText: '看 TAB 指彈的成績和這裡的和弦跟彈摘要。',
};
