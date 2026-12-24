/** 日期、數字以外要自己寫的部分；其餘交給瀏覽器的 Intl（format.ts） */
export default {
  justNow: '剛剛',
  /** 觀看數等大概的數字 */
  count: (n: number) => (n >= 1e8 ? `${(n / 1e8).toFixed(1)} 億` : n >= 1e4 ? `${(n / 1e4).toFixed(1)} 萬` : n.toLocaleString('zh-TW')),
  /** 列舉：「A、B、C」 */
  list: (items: readonly string[]) => items.join('、'),
};
