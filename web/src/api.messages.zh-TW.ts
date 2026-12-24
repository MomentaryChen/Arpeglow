export default {
  /** key 是伺服器回的 { error: 代碼 }。一個代碼只有一種意思才能放進來（見 docs/i18n.md） */
  errors: {
    INTERNAL: '伺服器發生錯誤',
    RATE_LIMITED: '請求太頻繁，請稍後再試',
    RATE_LIMITED_NEW_SEARCH: '你查詢的次數太多了，請稍後再試',
    QUERY_REQUIRED: '請輸入歌名或關鍵字',
    QUERY_TOO_LONG: '關鍵字太長（上限 100 字）',
    YOUTUBE_UNREACHABLE: '暫時連不到 YouTube，請稍後再試',
    DATABASE_UNAVAILABLE: '資料庫未設定或無法連線',
  },
  failed: (status: number) => `請求失敗（${status}）`,
  dashboardFailed: (status: number) => `Dashboard 載入失敗（${status}）`,
};
