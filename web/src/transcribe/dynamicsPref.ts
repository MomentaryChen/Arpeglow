/** 練完後要不要顯示力度回饋（練習設定 → 畫面）。沒記過是顯示 */
const KEY = 'yt2midi.dynamicsFeedback';

export function loadDynamicsFeedback(): boolean {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

export function saveDynamicsFeedback(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* 無痕模式或配額滿了：這次還是用記憶體裡的值 */
  }
}
