/** 「換一首」選單（SongPicker），鋼琴、TAB、和弦跟彈共用 */
export default {
  title: '換一首',
  close: '關閉',
  nowPractising: '正在練',
  filter: '找曲名',
  noMatch: (query: string) => `沒有曲名包含「${query}」的曲子。`,
  loading: '讀取中…',
  pin: '釘選',
  unpin: '取消釘選',
  pinSong: (title: string) => `釘選「${title}」`,
  delete: '刪除',
  deleteSong: (title: string) => `刪除「${title}」`,
  /** 檔案拖到選單上面時 */
  dropHere: '放開就開啟這個檔案',
};
