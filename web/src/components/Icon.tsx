/**
 * 介面圖示：24×24 的線條 SVG，顏色跟著文字。取代 emoji（各平台長得不一樣，也不跟著主題換色）。
 * 一律是裝飾（aria-hidden）；只有圖示的按鈕要自己給 aria-label。
 */
const PATHS = {
  sun: 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z',
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14M16 16l5 5',
  warn: 'M12 3L2 20h20ZM12 9v5M12 17v.5',
  close: 'M5 5l14 14M19 5L5 19',
  check: 'M4 12.5l5.5 5.5L20 6.5',
  play: 'M7 4.5v15L19.5 12Z',
  back: 'M17 4.5v15L4.5 12Z',
  stop: 'M6 6h12v12H6Z',
  score: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0a3 3 0 0 1 6 0M20 16a3 3 0 1 1-6 0a3 3 0 0 1 6 0',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8',
  headphones: 'M4 15v-3a8 8 0 0 1 16 0v3M4 14h3v6H4ZM17 14h3v6h-3Z',
  download: 'M12 3v12M7 10.5l5 5l5-5M4 20h16',
  link: 'M9.5 14.5l5-5M10.5 6.5l2-2a4.2 4.2 0 0 1 6 6l-2 2M13.5 17.5l-2 2a4.2 4.2 0 0 1-6-6l2-2',
  flag: 'M5 21V4h13l-3 4.5l3 4.5H5',
  like: 'M7 11v9H3v-9ZM7 11l4-8a2.5 2.5 0 0 1 2.5 2.5V9H20l-1.6 11H7',
  lock: 'M5 11h14v10H5ZM8 11V7.5a4 4 0 0 1 8 0V11M12 15v2.5',
  scales: 'M12 3v18M7 21h10M4 6.5h16M4 6.5L1.5 14h5ZM20 6.5L17.5 14h5ZM1.5 14a2.5 2.5 0 0 0 5 0M17.5 14a2.5 2.5 0 0 0 5 0',
  mail: 'M3 5.5h18v13H3ZM3 6.5l9 7l9-7',
  device: 'M7 2.5h10v19H7ZM11 18.5h2',
  file: 'M6 2.5h8l5 5v14H6ZM14 2.5v5h5',
  cloud: 'M7 19a4.5 4.5 0 0 1-.4-9A5.5 5.5 0 0 1 17.3 9.5A4.800 4.800 0 0 1 17 19Z',
  globe: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18',
  neck: 'M5 5h14v15H5ZM12 5v15M5 10h14M5 15h14M5 4.5h14',
} as const;

export type IconName = keyof typeof PATHS;

const FILLED: ReadonlySet<IconName> = new Set(['play', 'back', 'stop']);

export function Icon({ name, size = 20 }: { name: IconName; size?: number | string }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={FILLED.has(name) ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
