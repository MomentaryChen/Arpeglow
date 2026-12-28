/**
 * 橫的一列（一疊譜、一條譜）共用的捲動：用瀏覽器原生的捲動與 scroll-snap，
 * 這裡只補滑鼠拖曳。觸控、觸控板與 Shift＋滾輪都是原生的；直的滾輪不攔，頁面照樣捲。
 */
import { useEffect, type RefObject } from 'react';

export const smooth = (): ScrollBehavior => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

/** 手機直放：頁面的動作在下緣（songShelf.css） */
export const PHONE = '(max-width: 600px)';

/** 移動超過這麼多才算拖曳，不然是一般的點 */
const DRAG_PX = 6;

/**
 * 滑鼠按住左右拖。放開後由 settle 停在一張譜上：dir 是往哪邊拖（1 = 往後看），回傳要停的位置。
 * 拖曳中先關掉 snap，停好再打開，瀏覽器才不會搶著對齊
 */
export function useRowDrag(ref: RefObject<HTMLElement | null>, settle: (dir: number) => number) {
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    let from: { id: number; x: number; left: number } | null = null;
    let dragging = false;
    let timer: number | undefined;

    const snapOn = () => {
      clearTimeout(timer);
      box.removeEventListener('scrollend', snapOn);
      box.style.scrollSnapType = '';
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || box.scrollWidth - box.clientWidth < 2) return;
      snapOn();
      from = { id: e.pointerId, x: e.clientX, left: box.scrollLeft };
    };
    const move = (e: PointerEvent) => {
      if (!from || e.pointerId !== from.id) return;
      const dx = e.clientX - from.x;
      if (!dragging) {
        if (Math.abs(dx) < DRAG_PX) return;
        dragging = true;
        box.style.scrollSnapType = 'none';
        box.dataset.dragging = 'true';
      }
      box.scrollLeft = from.left - dx;
    };
    const up = (e: PointerEvent) => {
      if (!from || e.pointerId !== from.id) return;
      const dir = Math.sign(from.x - e.clientX);
      from = null;
      if (!dragging) return;
      dragging = false;
      delete box.dataset.dragging;
      // 放開時瀏覽器還會送一個 click：吃掉，才不會打開曲子
      const eat = (c: MouseEvent) => {
        c.preventDefault();
        c.stopPropagation();
      };
      addEventListener('click', eat, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', eat, true));
      box.addEventListener('scrollend', snapOn);
      timer = window.setTimeout(snapOn, 700); // 沒有 scrollend 的瀏覽器，或已經在位置上
      box.scrollTo({ left: settle(dir), behavior: smooth() });
    };
    // 連結與圖片原生的拖放會搶走拖曳；從外面拖檔案進來不受影響
    const noNative = (e: Event) => e.preventDefault();
    box.addEventListener('pointerdown', down);
    box.addEventListener('dragstart', noNative);
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    return () => {
      snapOn();
      box.removeEventListener('pointerdown', down);
      box.removeEventListener('dragstart', noNative);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
    };
  }, [ref, settle]);
}

/** 左右鍵、Home、End 換到第幾張；不是這幾個鍵是 null */
export function keyTarget(key: string, i: number, n: number): number | null {
  const t = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: n - 1 }[key];
  return t === undefined ? null : Math.max(0, Math.min(n - 1, t));
}
