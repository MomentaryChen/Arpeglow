/** 手指 1–4 的名稱 */
const fingers = ['', '食指', '中指', '無名指', '小指'];

/** 和弦圖（ChordDiagram、chords/Neck）。除了 baseFret 都是給螢幕閱讀器的 */
export default {
  /** 圖左邊的起始格，位子很窄 */
  baseFret: (fret: number) => `${fret}格`,
  /** barre：封閉的說明，沒有是 null；strings：每根弦的說明，已經列成一串 */
  shape: (instrument: string, chord: string, baseFret: number, barre: string | null, strings: string) =>
    `${instrument} ${chord} 和弦：${baseFret > 1 ? `從第 ${baseFret} 格起；` : ''}${barre ? `${barre}；` : ''}${strings}`,
  /** finger 是 1–4；沒有寫手指是 null */
  barre: (finger: number | null, fret: number, from: number, to: number) => `${finger ? fingers[finger] : ''}封閉第 ${fret} 格（${from} 到 ${to} 弦）`,
  muted: (string: number) => `${string} 弦不彈`,
  open: (string: number) => `${string} 弦空弦`,
  fretted: (string: number, fret: number, finger: number | null) => `${string} 弦第 ${fret} 格${finger ? (fingers[finger] ?? '') : ''}`,
};
