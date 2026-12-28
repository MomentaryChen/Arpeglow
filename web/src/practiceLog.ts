/**
 * 練習頁記練習時間與弱點的入口：存檔的程式（practiceDays.ts）開始練才載入，不算進第一次打開頁面要下載的 JS。
 */
type Store = typeof import('./practiceDays');

let store: Store | null = null;

/** 開始練時先載入：離開頁面（pagehide）時要能馬上存，等不到下載 */
export async function loadPracticeLog(): Promise<Store | null> {
  try {
    store ??= await import('./practiceDays');
  } catch {
    /* 沒有網路：這次不記，下次再試 */
  }
  return store;
}

export function logPractice(fn: (s: Store) => void) {
  if (store) fn(store);
  else void loadPracticeLog().then((s) => s && fn(s));
}
