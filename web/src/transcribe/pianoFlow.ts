/**
 * 鋼琴練習的三個畫面：曲庫 → 歌曲頁（song）→ 練習（practice）。網址都是 /midi，畫面記在 history.state，
 * 裝置的「返回」就會一步一步退回去，不會直接離開網站。示範曲和剛開的檔案沒有 songKey，所以不能只靠網址記。
 * 頁面元件一直掛著：換畫面只是換狀態，接琴、錄音、麥克風不會被拆掉。
 */
export type PianoStep = 'song' | 'practice';

const DEPTH: Record<PianoStep, number> = { song: 1, practice: 2 };

/** 目前這筆瀏覽紀錄是哪個畫面；null = 曲庫 */
export function currentStep(): PianoStep | null {
  const s = (history.state as { pianoStep?: unknown } | null)?.pianoStep;
  return s === 'song' || s === 'practice' ? s : null;
}

/** 往前到下一個畫面，多一筆瀏覽紀錄；已經在那個畫面就不重複記 */
export function pushStep(step: PianoStep): void {
  if (currentStep() === step) return;
  history.pushState({ ...(history.state as object | null), pianoStep: step }, '', location.href);
}

/** 退回某個畫面（null = 曲庫），等於按了幾次返回。結果從 onStepChange 通知；已經在那裡就不動 */
export function backTo(step: PianoStep | null): void {
  const now = currentStep();
  const steps = (now ? DEPTH[now] : 0) - (step ? DEPTH[step] : 0);
  if (steps > 0) history.go(-steps);
}

/** 剛載入頁面時：重新整理會留著上次的 state，但練習已經不在了，把這一筆改回曲庫 */
export function resetStep(): void {
  if (currentStep() === null) return;
  const rest = { ...(history.state as Record<string, unknown>) };
  delete rest.pianoStep;
  history.replaceState(rest, '', location.href);
}

/** 使用者按了返回或下一頁。回傳取消監聽的函式 */
export function onStepChange(cb: (step: PianoStep | null) => void): () => void {
  const on = () => cb(currentStep());
  window.addEventListener('popstate', on);
  return () => window.removeEventListener('popstate', on);
}
