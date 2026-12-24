import type { ReactNode } from 'react';

/** 鋼琴練習畫面的圖示：24×24、跟著文字顏色。一律是裝飾，名字寫在按鈕上 */
const PATHS = {
  play: <path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none" />,
  pause: <path d="M8 5v14M16 5v14" strokeWidth="3.5" />,
  back: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M9 5l7 7-7 7" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  settings: <path d="M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5" />,
  loop: <path d="M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4" />,
  again: <path d="M4 5v5h5M4.6 10A8 8 0 1 1 4 13" />,
  list: <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />,
  file: <path d="M14 3H6v18h12V7zM14 3v4h4M12 11v6M9 14h6" />,
  record: <circle cx="12" cy="12" r="6" fill="currentColor" stroke="none" />,
  mic: <path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />,
  piano: <path d="M3 5h18v14H3zM9 5v14M15 5v14M7.5 5v8h3V5M13.5 5v8h3V5" />,
  score: <path d="M3 6h18M3 10h18M3 14h18M3 18h18M8 16V7" />,
  pin: <path d="M9 3h6l-1 7 3 3H7l3-3zM12 13v8" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  download: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3.5" />,
  search: <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5" />,
} satisfies Record<string, ReactNode>;

export type PianoIconName = keyof typeof PATHS;

export function PianoIcon({ name, size = 22 }: { name: PianoIconName; size?: number }) {
  return (
    <svg className="pf-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
