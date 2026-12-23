/**
 * 瀑布音符上的指法數字（1–5）：跟音名一樣預先畫進一張小 atlas，畫音符時只貼一小塊，不組字串、不量字。
 * 樣子跟音名（白字深色描邊）分得開：琥珀色的圓底、深色數字。
 */
import { LABEL_SIZES } from './waterfallFx';
import type { LabelSlot } from './waterfallSprites';

/** 圓底比字級大多少（CSS px） */
const BADGE_PAD = 3;
/** 圓底左右、上下至少留的空間（px，兩邊合計） */
const FINGER_PAD = 1;

/** 第 sizeIdx 種字級的圓底直徑（CSS px） */
export const fingerBadge = (sizeIdx: number) => LABEL_SIZES[sizeIdx] + BADGE_PAD;

/**
 * 指法數字要用第幾種字級（LABEL_SIZES 的索引）：先試大的，放不下換小的；都放不下回 -1（不標）。
 * room 是音符裡還空著的高度（標了音名就扣掉音名那一段）。
 */
export function pickFingerSize(noteW: number, room: number): number {
  for (let i = 0; i < LABEL_SIZES.length; i++) {
    const d = fingerBadge(i);
    if (d + FINGER_PAD <= noteW && d + FINGER_PAD <= room) return i;
  }
  return -1;
}

/** 圓底、外框、數字的顏色 */
export interface FingerColors {
  bg: string;
  edge: string;
  text: string;
}
const AMBER: FingerColors = { bg: '#fbbf24', edge: 'rgba(0,0,0,0.55)', text: '#1c1917' };

/** 5 根手指 × 每種字級，建立時一次畫好（只有 10 個小圓），像素倍率變了就換一張 */
export class FingerAtlas {
  readonly cv: HTMLCanvasElement;
  private readonly slots: LabelSlot[] = [];

  constructor(readonly dpr: number, colors = AMBER) {
    const cell = fingerBadge(0) + 2;
    this.cv = document.createElement('canvas');
    this.cv.width = Math.ceil(cell * 5 * dpr);
    this.cv.height = Math.ceil(cell * LABEL_SIZES.length * dpr);
    const g = this.cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    LABEL_SIZES.forEach((size, si) => {
      const d = fingerBadge(si);
      g.font = `700 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      for (let f = 1; f <= 5; f++) {
        const x0 = (f - 1) * cell;
        const y0 = si * cell;
        const cx = x0 + d / 2 + 1;
        const cy = y0 + d / 2 + 1;
        g.beginPath();
        g.arc(cx, cy, d / 2, 0, Math.PI * 2);
        g.fillStyle = colors.bg;
        g.fill();
        g.lineWidth = 1;
        g.strokeStyle = colors.edge;
        g.stroke();
        g.fillStyle = colors.text;
        g.fillText(String(f), cx, cy + 0.5);
        const s = d + 2;
        this.slots[si * 5 + f - 1] = { sx: x0 * dpr, sy: y0 * dpr, sw: s * dpr, sh: s * dpr, w: s, h: s };
      }
    });
  }

  /** 手指 finger（1–5）、第 sizeIdx 種字級 */
  slot(finger: number, sizeIdx: number): LabelSlot {
    return this.slots[sizeIdx * 5 + finger - 1];
  }
}
