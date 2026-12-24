/** 吉他、烏克麗麗示範譜（圖）給螢幕閱讀器的一句話 */
export default {
  chordChart: '示範曲〈小星星〉的和弦譜：四拍一小節，和弦 C、F、G',
  /** lines：每一行歌詞（示範曲的內容，不翻譯） */
  songLines: (lines: readonly string[]) => `示範曲〈小星星〉的歌詞與和弦：${lines.join('，')}`,
  tab: (strings: number) => `示範曲〈歡樂頌〉的 TAB 譜，${strings} 條弦`,
};
