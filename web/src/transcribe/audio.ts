/**
 * 全站共用一個 AudioContext：瀏覽器對同時存在的 context 數量有限制，
 * 鋼琴取樣解碼後也綁在 context 上，共用才不必每換一頁就重新載入。
 */
let shared: AudioContext | null = null;

export function getAudioContext(): AudioContext {
  shared ??= new AudioContext();
  return shared;
}
