import { useEffect } from 'react';

type Lock = { release(): Promise<void> };

/** 練習中不要讓螢幕自動變暗（平板當譜架時手都在琴上）。瀏覽器不支援就照系統的設定 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const api = (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<Lock> } }).wakeLock;
    if (!api) return;
    let lock: Lock | null = null;
    let live = true;
    const acquire = () => {
      if (document.visibilityState !== 'visible') return;
      api.request('screen').then(
        (l) => {
          if (live) lock = l;
          else void l.release().catch(() => {});
        },
        () => {},
      );
    };
    acquire();
    // 切到別的分頁時系統會自動放掉，回來再要一次
    document.addEventListener('visibilitychange', acquire);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}
