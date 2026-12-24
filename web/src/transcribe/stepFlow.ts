/**
 * 同一個網址裡的幾個畫面：記在 history.state，裝置的「返回」就會一步一步退回去，不會直接離開網站。
 * 頁面元件一直掛著，換畫面只是換狀態。鋼琴練習（pianoFlow.ts）與音檔轉 MIDI（transcribeFlow.ts）共用。
 *
 * @param stateKey 記在 history.state 的哪個欄位（每一頁用自己的，不會認錯別頁留下的紀錄）
 * @param order 第一個畫面（null）之後的畫面，由淺到深
 */
export function stepFlow<S extends string>(stateKey: string, order: readonly S[]) {
  const depth = (step: S | null) => (step ? order.indexOf(step) + 1 : 0);

  /** 目前這筆瀏覽紀錄是哪個畫面；null = 第一個畫面 */
  function currentStep(): S | null {
    const s = (history.state as Record<string, unknown> | null)?.[stateKey];
    return order.find((x) => x === s) ?? null;
  }

  /** 往前到下一個畫面，多一筆瀏覽紀錄；已經在那個畫面就不重複記 */
  function pushStep(step: S): void {
    if (currentStep() === step) return;
    history.pushState({ ...(history.state as object | null), [stateKey]: step }, '', location.href);
  }

  /** 退回某個畫面（null = 第一個），等於按了幾次返回。結果從 onStepChange 通知；已經在那裡就不動 */
  function backTo(step: S | null): void {
    const steps = depth(currentStep()) - depth(step);
    if (steps > 0) history.go(-steps);
  }

  /** 剛載入頁面時：重新整理會留著上次的 state，但那個畫面的內容已經不在了，把這一筆改回第一個畫面 */
  function resetStep(): void {
    if (currentStep() === null) return;
    const rest = { ...(history.state as Record<string, unknown>) };
    delete rest[stateKey];
    history.replaceState(rest, '', location.href);
  }

  /** 使用者按了返回或下一頁。回傳取消監聽的函式 */
  function onStepChange(cb: (step: S | null) => void): () => void {
    const on = () => cb(currentStep());
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }

  return { currentStep, pushStep, backTo, resetStep, onStepChange };
}
