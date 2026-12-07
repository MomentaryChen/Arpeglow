import { useEffect, useRef, useState } from 'react';
import type { Note } from './engine';
import { keyRect } from './PianoKeyboard';
import { useTheme } from '../theme';

/** canvas 不吃 CSS 變數，深淺色各準備一組 */
const PALETTE = {
  dark: {
    bgTop: '#0c0e13',
    bgBottom: '#151925',
    lane: 'rgba(255,255,255,0.035)',
    octave: 'rgba(255,255,255,0.09)',
    beat: 'rgba(255,255,255,0.045)',
    label: '#5b6377',
    right: ['#9d85ff', '#6d4dff'],
    left: ['#38bdf8', '#0284c7'],
    on: ['#86efac', '#22c55e'],
    glow: 'rgba(74,222,128,0.85)',
    edge: 'rgba(0,0,0,0.35)',
    live: ['rgba(251,191,36,0)', 'rgba(251,191,36,0.9)'],
  },
  light: {
    bgTop: '#fbfbfe',
    bgBottom: '#eceef6',
    lane: 'rgba(23,26,35,0.035)',
    octave: 'rgba(23,26,35,0.1)',
    beat: 'rgba(23,26,35,0.05)',
    label: '#8a91a3',
    right: ['#8b6cff', '#5b36f0'],
    left: ['#38bdf8', '#0369a1'],
    on: ['#4ade80', '#16a34a'],
    glow: 'rgba(22,163,74,0.7)',
    edge: 'rgba(255,255,255,0.55)',
    live: ['rgba(217,119,6,0)', 'rgba(217,119,6,0.85)'],
  },
};

/** 低於中央 C 的音當左手、其餘當右手，用兩種顏色 */
const SPLIT = 60;

interface Props {
  notes: Note[];
  /** 播放位置（秒）：落到畫面底端（琴鍵上緣）的時間 */
  position: number;
  /** 每秒幾 px：越大落得越慢、看得越細 */
  pxPerSec: number;
  /** 實體琴上正在按的鍵：在琴鍵上方畫一道光 */
  live?: Set<number>;
}

const NO_LIVE = new Set<number>();
/** 實體琴按下的鍵，光柱的高度（px） */
const LIVE_H = 56;

/**
 * 瀑布式檢視：音符從上往下落，碰到下方鍵盤時那個鍵亮起。
 * 放在 PianoKeyboard 的 above 裡，和鍵盤同寬、一起捲動，用 keyRect 對齊琴鍵。
 */
export function Waterfall({ notes, position, pxPerSec, live = NO_LIVE }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 720, h: 320 });
  const theme = useTheme();

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 尺寸改變才重設 canvas 大小（重設會清空，也比較慢）
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = devicePixelRatio || 1;
    cv.width = Math.round(size.w * dpr);
    cv.height = Math.round(size.h * dpr);
  }, [size]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const { w: W, h: H } = size;
    const dpr = devicePixelRatio || 1;
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const c = PALETTE[theme];

    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, c.bgTop);
    bg.addColorStop(1, c.bgBottom);
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    // 直線：每個 C 和 F 的左緣（鍵盤上 B|C、E|F 沒有黑鍵的分隔處）
    for (let p = 21; p <= 108; p++) {
      const pc = p % 12;
      if (pc !== 0 && pc !== 5) continue;
      const { x } = keyRect(p, W);
      g.fillStyle = pc === 0 ? c.octave : c.lane;
      g.fillRect(Math.round(x), 0, 1, H);
    }

    const tTop = position + H / pxPerSec; // 畫面最上方對應的時間
    const yOf = (t: number) => H - (t - position) * pxPerSec;

    // 每秒一條橫線，跟著音符一起往下移，看得出速度
    g.font = '10px system-ui';
    for (let s = Math.ceil(position); s <= tTop; s++) {
      const y = Math.round(yOf(s));
      g.fillStyle = c.beat;
      g.fillRect(0, y, W, 1);
      if (s % 5 === 0) {
        g.fillStyle = c.label;
        g.fillText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, 4, y - 3);
      }
    }

    // 音符：白鍵的音先畫，黑鍵的音（比較窄）疊在上面
    const glowing: { x: number; w: number }[] = [];
    for (const pass of [false, true]) {
      for (const n of notes) {
        if (n.start > tTop) break; // notes 依開始時間排序
        const end = n.start + n.duration;
        if (end <= position) continue;
        const r = keyRect(n.pitch, W);
        if (r.black !== pass) continue;
        const inset = r.black ? 0.5 : Math.max(1, r.w * 0.1);
        const x = r.x + inset;
        const w = r.w - inset * 2;
        const yBottom = Math.min(H, yOf(n.start));
        const yTop = yOf(end);
        const h = Math.max(3, yBottom - yTop);
        // 和 activePitches 同一個判定，跟鍵盤亮起的鍵一致
        const sounding = n.start <= position && end > position;
        const [c1, c2] = sounding ? c.on : n.pitch < SPLIT ? c.left : c.right;
        const grad = g.createLinearGradient(x, 0, x + w, 0);
        grad.addColorStop(0, c1);
        grad.addColorStop(1, c2);
        g.globalAlpha = sounding ? 1 : 0.55 + 0.45 * n.velocity;
        if (sounding) {
          g.shadowColor = c.glow;
          g.shadowBlur = 14;
          glowing.push({ x, w });
        }
        g.fillStyle = grad;
        g.beginPath();
        g.roundRect(x, yBottom - h, w, h, Math.min(4, w / 2));
        g.fill();
        g.shadowBlur = 0;
        g.strokeStyle = c.edge;
        g.lineWidth = 1;
        g.stroke();
        g.globalAlpha = 1;
      }
    }

    // 底部：碰到琴鍵的地方打一點光
    g.fillStyle = c.on[1];
    g.fillRect(0, H - 2, W, 2);
    for (const { x, w } of glowing) {
      const cx = x + w / 2;
      const rg = g.createRadialGradient(cx, H, 0, cx, H, Math.max(18, w * 1.6));
      rg.addColorStop(0, c.glow);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg;
      g.fillRect(cx - 40, H - 40, 80, 40);
    }

    // 實體琴正在按的鍵：從琴鍵往上的光柱
    for (const p of live) {
      const r = keyRect(p, W);
      const lg = g.createLinearGradient(0, H - LIVE_H, 0, H);
      lg.addColorStop(0, c.live[0]);
      lg.addColorStop(1, c.live[1]);
      g.fillStyle = lg;
      g.fillRect(r.x, H - LIVE_H, r.w, LIVE_H);
    }
  }, [notes, position, pxPerSec, size, theme, live]);

  return (
    <div className="fall" ref={boxRef}>
      <canvas ref={canvasRef} style={{ width: size.w, height: size.h }} />
    </div>
  );
}
