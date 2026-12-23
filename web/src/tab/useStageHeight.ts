import { useLayoutEffect, type RefObject } from 'react';

/**
 * 練習台從它在頁面上的位置到視窗下緣有多高，寫進 --tab-stage-h（tab.css 用）。
 * 上面的導覽列、曲名換行時位置會變，所以量實際的，不寫死。位置跟練習台自己的高度無關，不會互相推。
 */
export function useStageHeight(ref: RefObject<HTMLElement | null>, on: boolean) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    let last = -1;
    const apply = () => {
      const top = Math.round(el.getBoundingClientRect().top + window.scrollY);
      const h = Math.max(0, window.innerHeight - top);
      if (h === last) return;
      last = h;
      el.style.setProperty('--tab-stage-h', `${h}px`);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(document.body);
    window.addEventListener('resize', apply);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', apply);
    };
  }, [ref, on]);
}
