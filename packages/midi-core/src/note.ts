/** 一個音符（秒為單位）。轉譜、MIDI 檔、錄音、練習都用同一個形狀 */
export interface Note {
  /** MIDI 音高，21 = A0、108 = C8 */
  pitch: number;
  start: number;
  duration: number;
  /** 0–1 */
  velocity: number;
  /**
   * 哪隻手彈的。只有 MIDI 檔的分軌看得出左右手時才有（trackHands.ts）；
   * 錄音、轉譜沒有這個欄位，由 score.ts 的 splitHands 依音高猜。要知道一個音是哪隻手，一律走 splitHands，不要直接讀這裡。
   */
  hand?: 'left' | 'right';
}
