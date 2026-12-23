/**
 * 鋼琴首頁大譜表的大小與排法（不含繪圖，首頁入口也用得到，所以跟 PianoScore 分開）。
 * 單位是譜的一格（兩條線的距離）。
 */
export const TREBLE = 4.6;
export const BASS = TREBLE + 9.4;
/** 一行大譜表的高 */
export const SYSTEM_H = BASS + 9.4;
export const CLEF_W = 4.2;
/** 示範曲〈歡樂頌〉的小節數：排法不能超過它，不畫空的小節 */
export const SONG_BARS = 8;
/** 最後一行指法下面的空白，被下緣的橫條蓋到也沒關係 */
const TAIL = 0.6;

export interface ScoreLayout {
  barsPerLine: number;
  lines: number;
}

export const scoreWidth = (barsPerLine: number) => 1.6 + CLEF_W + 2.2 + barsPerLine * 21;
export const scoreHeight = (lines: number) => lines * SYSTEM_H;

/** 由高到矮；都放不下就用最後一種 */
const WIDE: readonly ScoreLayout[] = [
  { barsPerLine: 2, lines: 4 },
  { barsPerLine: 2, lines: 3 },
  { barsPerLine: 3, lines: 3 },
  { barsPerLine: 4, lines: 2 },
];
const NARROW: readonly ScoreLayout[] = [
  { barsPerLine: 2, lines: 4 },
  { barsPerLine: 2, lines: 3 },
  { barsPerLine: 2, lines: 2 },
];

/** 譜寬 width px、第一個畫面還剩 room px 高時怎麼排：放得下的裡面最高的 */
export function pickScoreLayout(narrow: boolean, width: number, room: number): ScoreLayout {
  const all = narrow ? NARROW : WIDE;
  return (
    all.find((l) => width > 0 && ((scoreHeight(l.lines) - TAIL) * width) / scoreWidth(l.barsPerLine) <= room) ?? all[all.length - 1]
  );
}
