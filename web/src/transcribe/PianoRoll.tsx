import { useEffect, useRef, useState } from 'react';
import type { Note } from './engine';
import { useTheme } from '../theme';

const HEIGHT = 320;
const KEYS_W = 36; // 左側音名欄寬
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const BLACK = new Set([1, 3, 6, 8, 10]);

/** canvas 不吃 CSS 變數，深淺色各準備一組 */
const PALETTE = {
  dark: { bg: '#12141a', blackRow: '#0d0f13', octave: '#262b36', gridMajor: '#2e3442', gridMinor: '#1c2029', label: '#5b6377', keys: '#161a22', keyText: '#8d95a8', note: (v: number) => `hsl(258 90% ${45 + v * 30}%)`, sounding: '#4ade80', head: '#22c55e' },
  light: { bg: '#ffffff', blackRow: '#f1f2f7', octave: '#d5d9e4', gridMajor: '#d5d9e4', gridMinor: '#eceef4', label: '#8a91a3', keys: '#f6f7fb', keyText: '#5e6678', note: (v: number) => `hsl(258 85% ${68 - v * 26}%)`, sounding: '#16a34a', head: '#16a34a' },
};

interface Props {
  notes: Note[];
  duration: number;
  /** 播放位置（秒） */
  position: number;
  /** 播放中時自動捲動跟著播放線 */
  follow: boolean;
  onSeek: (sec: number) => void;
}

/**
 * 鋼琴卷簾。外層 div 負責水平捲動（內含一個撐開寬度的空白元素），
 * canvas 用 sticky 固定在可視範圍，只畫看得到的那一段，長曲子也不會超過 canvas 尺寸上限。
 */
export function PianoRoll({ notes, duration, position, follow, onSeek }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pxPerSec, setPxPerSec] = useState(80);
  const [scrollX, setScrollX] = useState(0);
  const [viewW, setViewW] = useState(800);
  const theme = useTheme();

  // 音域：依音符決定，上下各留一點空間
  let lo = 127;
  let hi = 0;
  for (const n of notes) {
    if (n.pitch < lo) lo = n.pitch;
    if (n.pitch > hi) hi = n.pitch;
  }
  if (lo > hi) [lo, hi] = [48, 84];
  lo = Math.max(21, lo - 2);
  hi = Math.min(108, hi + 2);
  const rowH = HEIGHT / (hi - lo + 1);
  const contentW = Math.max(viewW, KEYS_W + duration * pxPerSec + 40);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 播放時，播放線跑出畫面就翻頁
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !follow) return;
    const x = KEYS_W + position * pxPerSec;
    if (x < el.scrollLeft + KEYS_W || x > el.scrollLeft + el.clientWidth - 40) {
      el.scrollLeft = x - KEYS_W - el.clientWidth * 0.15;
    }
  }, [position, follow, pxPerSec]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = devicePixelRatio || 1;
    cv.width = Math.round(viewW * dpr);
    cv.height = Math.round(HEIGHT * dpr);
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const c = PALETTE[theme];
    g.fillStyle = c.bg;
    g.fillRect(0, 0, viewW, HEIGHT);

    const t0 = scrollX / pxPerSec;
    const t1 = (scrollX + viewW) / pxPerSec;
    const xOf = (t: number) => KEYS_W + (t - t0) * pxPerSec;
    const yOf = (p: number) => (hi - p) * rowH;

    // 黑鍵列底色
    for (let p = lo; p <= hi; p++) {
      if (BLACK.has(p % 12)) {
        g.fillStyle = c.blackRow;
        g.fillRect(KEYS_W, yOf(p), viewW, rowH);
      }
      if (p % 12 === 0) {
        g.fillStyle = c.octave;
        g.fillRect(KEYS_W, yOf(p) + rowH - 1, viewW, 1);
      }
    }
    // 秒數格線
    const step = pxPerSec >= 60 ? 1 : pxPerSec >= 20 ? 5 : 10;
    g.font = '10px system-ui';
    for (let s = Math.ceil(t0 / step) * step; s <= t1; s += step) {
      const x = xOf(s);
      g.fillStyle = s % (step * 5) === 0 ? c.gridMajor : c.gridMinor;
      g.fillRect(x, 0, 1, HEIGHT);
      if (s % (step * 5) === 0) {
        g.fillStyle = c.label;
        g.fillText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, x + 3, 11);
      }
    }
    // 音符：亮度代表力度；正在響的音用綠色，和下方鍵盤亮起的鍵對得上
    for (const n of notes) {
      if (n.start > t1) break; // notes 已依開始時間排序
      if (n.start + n.duration < t0) continue;
      const x = xOf(n.start);
      const w = Math.max(2, n.duration * pxPerSec);
      const sounding = n.start <= position && n.start + n.duration > position;
      g.fillStyle = sounding ? c.sounding : c.note(n.velocity);
      g.fillRect(x, yOf(n.pitch) + 0.5, w, Math.max(1, rowH - 1));
    }
    // 播放線
    const px = xOf(position);
    if (px >= KEYS_W && px <= viewW) {
      g.fillStyle = c.head;
      g.fillRect(px, 0, 2, HEIGHT);
    }
    // 左側音名
    g.fillStyle = c.keys;
    g.fillRect(0, 0, KEYS_W, HEIGHT);
    g.fillStyle = c.keyText;
    for (let p = lo; p <= hi; p++) {
      if (p % 12 === 0 && rowH * 12 >= 14) g.fillText(`${NAMES[0]}${p / 12 - 1}`, 4, yOf(p) + rowH - 1);
    }
  }, [notes, lo, hi, rowH, pxPerSec, scrollX, viewW, position, theme]);

  function seekAt(clientX: number) {
    const el = scrollRef.current!;
    const x = clientX - el.getBoundingClientRect().left;
    if (x < KEYS_W) return;
    onSeek(Math.max(0, Math.min(duration, (scrollX + x - KEYS_W) / pxPerSec)));
  }

  function zoom(factor: number) {
    const el = scrollRef.current!;
    const center = (el.scrollLeft + el.clientWidth / 2) / pxPerSec;
    const next = Math.max(5, Math.min(400, pxPerSec * factor));
    setPxPerSec(next);
    requestAnimationFrame(() => (el.scrollLeft = center * next - el.clientWidth / 2));
  }

  return (
    <div className="roll">
      <div className="roll-tools">
        <span className="view-title">
          鋼琴卷簾 <span className="muted small">點卷簾可以跳到該位置</span>
        </span>
        <span className="roll-zoom">
          <button onClick={() => zoom(1 / 1.5)} aria-label="縮小">－</button>
          <button onClick={() => zoom(1.5)} aria-label="放大">＋</button>
        </span>
      </div>
      <div
        className="roll-scroll"
        ref={scrollRef}
        onScroll={(e) => setScrollX(e.currentTarget.scrollLeft)}
        onClick={(e) => seekAt(e.clientX)}
      >
        <div style={{ width: contentW, height: HEIGHT }}>
          <canvas ref={canvasRef} style={{ width: viewW, height: HEIGHT }} />
        </div>
      </div>
    </div>
  );
}
