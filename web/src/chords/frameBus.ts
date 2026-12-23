/**
 * 播放器每一畫面的拍子 → 舞台與譜的動作（只改 transform，不經過 React）。
 * 元件用 useFrame 訂閱；剛畫好或剛換和弦時會馬上照目前的拍子擺一次。
 */
import { useLayoutEffect, useRef } from 'react';

export interface Frame {
  /** 歌曲拍（預備拍時是開始的那一拍） */
  beat: number;
  /** 預備拍還剩幾拍；不是預備拍時是 null */
  countIn: number | null;
  /** 播放中（false：停著，直接擺好，不要動畫） */
  moving: boolean;
}

export class FrameBus {
  private subs = new Set<(f: Frame) => void>();
  last: Frame = { beat: 0, countIn: null, moving: false };
  emit(f: Frame) {
    this.last = f;
    for (const s of this.subs) s(f);
  }
  on(fn: (f: Frame) => void): () => void {
    this.subs.add(fn);
    return () => void this.subs.delete(fn);
  }
}

export function useFrame(bus: FrameBus, place: (f: Frame) => void) {
  const ref = useRef(place);
  ref.current = place;
  useLayoutEffect(() => bus.on((f) => ref.current(f)), [bus]);
  // 每次重畫（換和弦、換大小）之後照目前的拍子擺好
  useLayoutEffect(() => ref.current(bus.last));
}

export const reducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
