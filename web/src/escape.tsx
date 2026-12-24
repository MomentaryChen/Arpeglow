import { useEffect, useRef } from 'react';

/** 蓋在練習畫面上面的東西：開著時 Esc 是關它，不是結束練習 */
const LAYERS = 'dialog[open], [aria-modal="true"]';

/**
 * 練習畫面的 Esc。上面還開著彈窗、全譜，或別人已經處理掉（preventDefault）時不算；按著不放、輸入法選字中也不算。
 * 瀏覽器的全螢幕：Esc 由瀏覽器拿去離開全螢幕，通常不會送到頁面；有送到的話也只離開全螢幕。
 */
export function useEscape(active: boolean, onEscape: () => void) {
  const latest = useRef(onEscape);
  latest.current = onEscape;
  useEffect(() => {
    if (!active) return;
    // 彈窗自己的 Esc 可能先跑、先關掉，所以在 capture 階段（誰都還沒處理）就看有沒有開著
    let layered = false;
    const before = (e: KeyboardEvent) => {
      if (e.key === 'Escape') layered = !!document.querySelector(LAYERS);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || layered || e.defaultPrevented || e.repeat || e.isComposing) return;
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
        return;
      }
      latest.current();
    };
    window.addEventListener('keydown', before, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', before, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [active]);
}

/** 按鈕上的「Esc」：只有用滑鼠、畫面夠寬時才顯示（styles.css）；按鈕另外要寫 aria-keyshortcuts="Escape" */
export function EscHint() {
  return (
    <kbd className="esc-hint" aria-hidden="true">
      Esc
    </kbd>
  );
}
