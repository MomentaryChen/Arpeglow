/** 譜上的記號：判定（字＋形狀）、刷法的箭頭、控制列的圖示、紅鉛筆的圈 */
import type { ReactNode } from 'react';
import { musicMessages } from '@arpeglow/midi-core/music/messages';
import { useMessages } from '../i18n';
import type { TimingVerdict } from './listenTiming';

export function VerdictMark({ verdict, children }: { verdict: TimingVerdict; children?: ReactNode }) {
  const t = useMessages(musicMessages);
  return (
    <span className={`cp-v is-${verdict}`} data-verdict={verdict}>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        {verdict === 'onTime' ? (
          <path d="M3 11l5 5L17 4" className="s" />
        ) : verdict === 'missed' ? (
          <path d="M4 4l12 12M16 4L4 16" className="s" />
        ) : (
          <path d={verdict === 'early' ? 'M2 10L17 2V18Z' : 'M18 10L3 2V18Z'} className="f" />
        )}
      </svg>
      {t.judgement[verdict]}
      {children}
    </span>
  );
}

/** 刷法箭頭的路徑，畫在 z 高、0.6z 寬的格子裡（左上角是 0,0） */
export function strokePath(up: boolean, z: number): string {
  const m = z * 0.3;
  const a = z * 0.22;
  return up ? `M${m} ${z * 0.95}V${z * 0.08}M${m - a} ${z * 0.34}L${m} ${z * 0.06}L${m + a} ${z * 0.34}` : `M${m} ${z * 0.05}V${z * 0.92}M${m - a} ${z * 0.66}L${m} ${z * 0.94}L${m + a} ${z * 0.66}`;
}

const ICONS = {
  play: <path d="M7 4l13 8-13 8z" className="f" />,
  pause: <path d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z" className="f" />,
  close: <path d="M5 5l14 14M19 5L5 19" />,
  settings: <path d="M3 7h10M19 7h2M3 17h3M12 17h9M16 4.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M9 14.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5" />,
  mic: <path d="M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />,
  ear: <path d="M4 15v-3a8 8 0 0 1 16 0v3M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z" />,
  loop: <path d="M4 12V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 12v3a3 3 0 0 1-3 3H5M8 21l-3-3 3-3" />,
  start: <path d="M6 5v14M19 5l-9 7 9 7z" />,
  slow: <path d="M4 18a9 9 0 1 1 16 0M12 14L7.5 9.5" />,
  full: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  back: <path d="M10 5l-7 7 7 7M3 12h18" />,
};

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg className="cp-ic" viewBox="0 0 24 24" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 鉛筆畫的一圈：不是正圓，尾巴會超過起點。同一個 seed 每次都一樣 */
export function pencilLoop(cx: number, cy: number, rx: number, ry: number, seed: number): string {
  const r = rng(seed * 104729 + 5);
  const a = r() * 6;
  const b = r() * 6;
  const k = 0.04 + r() * 0.03;
  const from = -2.5 - r() * 0.5;
  const turn = 6.283 * (1.07 + r() * 0.07);
  const pts: string[] = [];
  for (let i = 0; i <= 64; i++) {
    const t = i / 64;
    const th = from + t * turn;
    const f = 0.95 + 0.1 * t + k * Math.sin(th * 2 + a) + k * 0.6 * Math.sin(th * 3 + b);
    pts.push(`${(cx + Math.cos(th) * rx * f).toFixed(1)} ${(cy + Math.sin(th) * ry * f).toFixed(1)}`);
  }
  return `M${pts.join('L')}`;
}

/** 藍鉛筆的邊界：一條微微抖動的線。長 len，沿 x 或 y */
export function pencilEdge(len: number, vertical: boolean): string {
  const pts: string[] = [];
  for (let i = 0; i <= 40; i++) {
    const along = (len * i) / 40;
    const off = (Math.sin(i * 0.7) * 1.3 + Math.sin(i * 0.23) * 1.6).toFixed(1);
    pts.push(vertical ? `${off} ${along.toFixed(1)}` : `${along.toFixed(1)} ${off}`);
  }
  return `M${pts.join('L')}`;
}
