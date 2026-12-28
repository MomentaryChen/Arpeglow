/** 鋼琴找曲子與吉他、烏克麗麗找譜共用的文字 */
export default {
  // ── 同意 ──
  /** 同意的視窗或區塊（讀螢幕軟體用） */
  consentLabel: '使用前請先同意',
  consentTitle: '開始搜尋前，請先同意',
  consentQuery: <T>(b: (text: string) => T, query: string) => ['即將搜尋：', b(query)],
  consentSongs: (site: string) => `${site} 使用 YouTube API 服務搜尋影片。開始使用前，請閱讀並同意：`,
  consentSheets: '找譜會使用 YouTube API 服務搜尋影片。開始使用前，請閱讀並同意：',
  agree: '我同意，開始搜尋',
  cancel: '取消',

  // ── 結果 ──
  tryThese: '試試看：',
  searching: '搜尋中…',
  loading: '載入中…',
  loadMore: '載入更多影片',
  allLoaded: '已經是全部的結果了',
  showAll: (n: number) => `顯示全部 ${n} 部`,
  emptyTitle: '沒有找到相關影片',
  emptyText: '試試英文歌名、原曲名稱，或加上作曲者 / 歌手名字。',
  offTopicTitle: (query: string) => `沒有找到標題或說明提到「${query}」的影片`,
  offTopicText: '下面是 YouTube 回傳的其他結果，可能和這首歌無關。試試英文歌名、原曲名稱，或加上歌手名字。',
  offTopicToggle: (open: boolean, n: number, query: string) => `${open ? '收起' : '顯示'} ${n} 部可能和「${query}」無關的影片`,
  fallback: <T>(link: (text: string) => T) => ['找不到 MIDI？', link('把音檔轉成 MIDI'), '（Beta，準確度有限）'],

  // ── 錯誤 ──
  offline: '無法連線到伺服器，請稍後再試',
  /** message：伺服器錯誤的說明（api 的目錄）；sec：多久之後可以再試 */
  errorWait: (message: string, sec: number) =>
    `${message}（約 ${sec < 90 ? `${sec} 秒` : sec < 5400 ? `${Math.ceil(sec / 60)} 分鐘` : `${Math.ceil(sec / 3600)} 小時`}後）`,

  // ── 換樂器再找 ──
  switchLabel: '換樂器再找',
  switchLead: '換樂器再找：',
  switchNote: '按了才會用那個樂器搜尋同一個歌名',
  switchModeNote: (results: string, site: string) => `這些是${results}的結果，網站還是${site}模式。`,
  switchMode: (instrument: string) => `切換到${instrument}模式`,

  // ── 外部連結之後 ──
  afterTitle: '下載後到練習開啟',
  /** 到哪裡練（searchEntry.ts 的 PracticeTarget） */
  practice: {
    midi: { open: '到練習開啟 →', hint: '下載好的 .mid 檔可以在「練習」打開或拖進去，跟著瀑布音符彈。' },
    tab: { open: '到 TAB 指彈開啟 →', hint: '下載好的 TAB 檔（Guitar Pro、MusicXML 或 MIDI）可以在「TAB 指彈」打開。' },
    chordSheet: { open: '貼到我的和弦譜 →', hint: '把網頁上的和弦譜複製下來，貼進「我的和弦譜」，就能跟著刷。' },
  },

  // ── 影片卡片與詳細 ──
  likes: '讚數',
  views: '觀看數',
  videoDetails: '影片詳細資訊',
  back: '← 返回',
  backLabel: '返回清單',
  close: '關閉',
  source: '來源：YouTube',
  watchOnYouTube: '在 YouTube 觀看與閱讀完整說明 ↗',
  readOnYouTube: '到 YouTube 看說明與留言 ↗',
  reportLink: '檢舉這個連結',
  reportVideo: '檢舉這部影片 / 要求下架',
};
