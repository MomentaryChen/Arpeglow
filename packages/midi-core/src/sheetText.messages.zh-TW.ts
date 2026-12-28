/** 和弦譜的標題、檔名與編輯時間。網頁與手機 App 共用 */
export default {
  /** 沒有歌名時存檔用的標題 */
  untitled: '未命名和弦譜',
  /** 清單、練習紀錄裡沒有歌名的 */
  untitledSheet: '未命名的和弦譜',
  /** 歌名的字都不能當檔名時，匯出的檔名（不含副檔名） */
  exportName: '和弦譜',
  // 編輯時間，前後會再接字
  justNow: '剛剛',
  minutesAgo: (n: number) => `${n} 分鐘前`,
  hoursAgo: (n: number) => `${n} 小時前`,
  yesterday: '昨天',
  daysAgo: (n: number) => `${n} 天前`,
  /** 2026/12/1 */
  date: (d: Date) => `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`,
};
