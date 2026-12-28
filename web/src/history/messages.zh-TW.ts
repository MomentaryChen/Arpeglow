/** 「最近看過」與它在隱私權政策頁的設定 */
export default {
  title: '最近看過',
  onlyYou: '只有你看得到',
  settings: '設定',
  clear: '清除瀏覽紀錄',
  clearConfirm: '清除全部的瀏覽紀錄（最近看過）？\n登入時，你其他裝置上的瀏覽紀錄也會一起清除。',
  kinds: { video: '影片', chordSheet: '和弦譜', demo: '示範曲', song: '我的曲子', tab: 'TAB' },
  untitled: '（沒有標題）',
  searchFor: (title: string) => `搜尋「${title}」`,
  remove: (title: string) => `從瀏覽紀錄刪除「${title}」`,
  less: '收起',
  more: (total: number) => `顯示更多（共 ${total} 筆）`,

  // 隱私權政策頁的設定
  keep: '記錄「最近看過」',
  clearCount: (n: number) => `清除瀏覽紀錄${n ? `（${n} 筆）` : ''}`,
  offConfirm: '關閉瀏覽紀錄會清除目前全部的紀錄（登入時，你其他裝置上的也會一起清除），之後也不再記錄。確定關閉？',
  notes: { on: '已開啟瀏覽紀錄。', off: '已關閉並清除瀏覽紀錄。', cleared: '已清除瀏覽紀錄。' },
};
