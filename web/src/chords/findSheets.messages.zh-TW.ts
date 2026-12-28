export default {
  pageTitle: (query: string, instrument: string) => (query ? `「${query}」的${instrument}譜 — 找譜 — Arpeglow` : `找${instrument}譜 — Arpeglow`),
  back: '← 練習',
  title: (instrument: string) => `找${instrument}譜`,
  lead: (instrument: string) =>
    `輸入歌名，找 YouTube 上附譜的${instrument}教學影片。說明裡就寫著和弦的排最前面，可以直接匯入練習；其次是附免費和弦譜、TAB 連結的影片。`,
  searchHint: '歌名，例如 晴天',
  searchLabel: (instrument: string) => `搜尋${instrument}譜的歌名`,
  search: '找譜',
  searchTip: '常見歌名可以加上歌手，例如「再見 張震嶽」',
  /** 範例歌名：放這個語言的使用者會找的歌 */
  examples: () => ['晴天', '小幸運', '告白氣球', 'Let It Be'],

  /** 拿到譜的難易度 */
  tiers: { import: '說明裡有和弦，可直接匯入', chords: '免費和弦譜', tab: '免費 TAB', paid: '付費', none: '沒有附譜' },
  legend: '標記的意思',
  legendImport: '一鍵存進我的和弦譜，馬上跟彈',
  legendFree: '說明裡有免費譜的連結',
  legendPaid: '譜要付費或登記才拿得到',

  resultsTitle: (query: string, instrument: string) => `「${query}」的${instrument}譜`,
  resultsMeta: <T>(b: (text: string) => T, found: number, free: number, offTopic: number) => [
    `找到 ${found} 部相關影片，其中 `,
    b(`${free} 部有免費譜`),
    `${offTopic > 0 ? `（另有 ${offTopic} 部可能不相關）` : ''} · 搜尋結果來自 YouTube`,
  ],
  onlyFree: '只看有免費譜的',
  otherInstrument: (instrument: string) => `這些結果是用${instrument}搜尋的。`,
  searchAgain: (instrument: string) => `改用${instrument}重新搜尋`,
  noneFree: '目前載入的影片都沒有附免費的譜',
  noneFreeText: '可以看看全部結果（有些附付費譜，或可以照著影片學），或載入更多影片再找。',
  noneFreeNote: '目前載入的相關影片都沒有附免費的譜，可以載入更多影片，或照著影片自己記下和弦。',
  linkCountHint: '說明裡的譜連結',
  linkCount: (n: number) => `${n} 個譜連結`,

  // ── 影片詳細 ──
  side: '譜',
  importTitle: '說明裡有和弦',
  importText: '影片說明裡寫著這首歌的和弦，可以存進「我的和弦譜」直接跟彈。',
  import: '匯入練習',
  importing: '讀取和弦中…',
  noChords: '這部影片的說明裡沒有找到可以匯入的和弦。可以看看下面的譜連結，或到 YouTube 看說明與留言。',
  links: '譜的連結',
  linksText: (n: number) => `從影片說明擷取，共 ${n} 個。點了會先做安全檢查再前往。`,
  kinds: { chords: '和弦譜', tab: 'TAB', pdf: 'PDF', cloud: '雲端檔案', site: '網站', unknown: '連結' },
  caution: '看不出會連到哪裡，點了會先顯示真正的目的地',
  noOtherLinks: '說明裡沒有其他譜的連結。',
  noLinks: '影片說明裡沒有找到譜的連結，譜可能放在留言區或作者的頻道首頁，也可以照著影片自己記下和弦。',
  rights: '以上內容擷取自影片說明，屬於第三方公開資訊，著作權屬於原作者。本站不儲存任何譜，也不保證其授權狀態；只使用你有權使用的譜。',

  // ── 匯入前預覽 ──
  previewLabel: '匯入和弦譜',
  previewTitle: (title: string) => `匯入〈${title}〉`,
  /** converted：轉過寫法；chords：用到幾個和弦；clean：沒有可能不對的和弦 */
  previewText: (converted: boolean, chords: number, clean: boolean) =>
    `${converted ? '已經把網路上常見的和弦寫法（例如和弦寫在歌詞上一行）轉成和弦譜。' : '這是影片說明裡的和弦。'}${chords > 0 ? `用到 ${chords} 個和弦。` : '沒有找到看得懂的和弦，存起來後可以先編輯。'}${clean ? '存之前看一下，存好之後也能再編輯。' : ''}`,
  previewCheck: (n: number) => `有 ${n} 個和弦可能不對，按「存起來，先編輯」可以看是哪幾個。`,
  /** synced：登入並開啟同步 */
  saveNote: (synced: boolean) =>
    `${synced ? '存在這台裝置的瀏覽器裡，並私人同步到你的帳號，只有你看得到。' : '只存在這台裝置的瀏覽器裡，不會上傳。'}譜的著作權屬於原作者，只使用你有權使用的譜（例如自己練習）。`,
  notPersistent: '這個瀏覽器不能把和弦譜存在裝置上（可能是隱私模式），重新整理後就會不見，也不能從清單開始跟彈；可以先「存起來，先編輯」。',
  saveFailed: '存不進去，請再試一次。',
  cancel: '取消',
  saveEdit: '存起來，先編輯',
  savePlay: '存到我的和弦譜並開始練',
  /** 寫進譜裡的來源註解與預設標題：之後是使用者的內容，不會再跟著語言變 */
  sheetSource: (channel: string) => `來源：${channel ? `${channel} ` : ''}YouTube`,
  untitled: '未命名的和弦譜',
};
