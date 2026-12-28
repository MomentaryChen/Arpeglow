export default {
  /** 空弦那一欄的標題，只有約 28 px 寬 */
  open: '空',
  /** 給螢幕閱讀器。name 是空弦的音名，fret 0 是空弦 */
  cell: (name: string, fret: number) => (fret === 0 ? `${name}弦 空弦` : `${name}弦 ${fret}品`),
};
