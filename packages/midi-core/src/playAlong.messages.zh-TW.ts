/** 和弦跟彈，網頁與手機 App 都會顯示的字 */
export default {
  /** key 是 playAlong.ts 的 StrumId */
  strums: { down: '每拍一下', folk: '民謠', eighths: '八分上下', waltz: '華爾滋', two: '兩大拍', six: '六八拍' },
  /** 「這一段每個和弦」的選項。bars：剛好是幾小節（0.5、1、2），不是的話是 null */
  chordBeats: (beats: number, bars: 0.5 | 1 | 2 | null) => `${beats} 拍${bars === 1 ? '（一小節）' : bars === 2 ? '（兩小節）' : bars ? '（半小節）' : ''}`,
  originalKey: '原調',
  /** 離下一個和弦幾拍 */
  countdown: (beats: number) => (beats <= 1 ? '下一拍' : `${beats} 拍後`),
};
