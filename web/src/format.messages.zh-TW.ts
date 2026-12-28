/**
 * 每種語言的寫法不同的部分：日期的順序、大概的數字、列舉。畫面上用 format.ts 的函式，不要直接用這個目錄。
 * 日期不指定 timeZone，照使用者所在的時區。
 */
export default {
  justNow: '剛剛',
  /** 2026/12/07 */
  date: (d: Date) => d.toLocaleString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' }),
  /** 2026/12/07 下午03:05 */
  dateTime: (d: Date) => d.toLocaleString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
  /** 2026/12/7：表格裡不補零 */
  day: (d: Date) => d.toLocaleString('zh-TW', { year: 'numeric', month: 'numeric', day: 'numeric' }),
  /** 12/7 15:05：最近幾次練習，不寫年份 */
  dayTime: (d: Date) => d.toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }),
  /** 2026/12/07 15:05：24 小時制 */
  dateTime24: (d: Date) => d.toLocaleString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
  /** 12/7：不寫年份 */
  monthDay: (d: Date) => d.toLocaleString('zh-TW', { month: 'numeric', day: 'numeric' }),
  /** 星期一個字：「一」 */
  weekday: (d: Date) => d.toLocaleString('zh-TW', { weekday: 'narrow' }),
  /** 觀看數等大概的數字 */
  count: (n: number) => (n >= 1e8 ? `${(n / 1e8).toFixed(1)} 億` : n >= 1e4 ? `${(n / 1e4).toFixed(1)} 萬` : n.toLocaleString('zh-TW')),
  /** 列舉：「A、B、C」 */
  list: (items: readonly string[]) => items.join('、'),
};
