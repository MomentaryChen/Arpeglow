/** 一個音符（秒為單位）。轉譜、MIDI 檔、錄音、練習都用同一個形狀 */
export interface Note {
  /** MIDI 音高，21 = A0、108 = C8 */
  pitch: number;
  start: number;
  duration: number;
  /** 0–1 */
  velocity: number;
}
