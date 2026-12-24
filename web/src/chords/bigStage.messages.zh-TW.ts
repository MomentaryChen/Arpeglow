/** 練習舞台與譜（BigStage、FullStage、SheetView）。介紹頁也用這些元件，所以跟跟彈頁的字分開 */
export default {
  /** 舞台上的大字，會縮到放得下：越短越大 */
  startsIn: (beats: number) => `${beats} 拍後開始`,
  changesIn: (beats: number) => `再 ${beats} 拍`,
  /** 下一個和弦跟現在的一樣 */
  sameChord: (chord: string) => `還是 ${chord}`,
  /** 同上，和弦名寫在下面一行 */
  same: '還是',
  toTheEnd: '彈到最後',
  lastChord: '最後一個和弦，讓它響完',
  nowAndNext: '現在與下一個',
  strumLabel: (beats: number, strum: string) => `每小節 ${beats} 拍，刷法：${strum}`,

  sheet: '和弦譜',
  /** 寫在和弦名旁邊的小字 */
  chordBeats: (beats: number) => `${beats} 拍`,
  beatsFromHere: (beats: number) => `以下每個和弦 ${beats} 拍`,
  startHere: '從這一行開始',
  circled: '圈起來的地方要多練',
  /** 紅鉛筆寫在圈旁邊的字，要很短 */
  practiseHere: '練這裡',
};
