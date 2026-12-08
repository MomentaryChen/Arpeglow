/** 網站圖示（Arpeglow）：一串琶音從琴鍵往上升起、越升越亮。與 public/favicon.svg 同一個圖形。 */
export function BrandMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden focusable="false">
      <defs>
        <linearGradient id="brandmark-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8f72ff" />
          <stop offset="1" stopColor="#4a2bd6" />
        </linearGradient>
        <linearGradient id="brandmark-trail" x1="0" y1="1" x2=".6" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity=".55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="brandmark-halo">
          <stop offset=".3" stopColor="#fff" stopOpacity=".6" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="url(#brandmark-bg)" />
      <path d="M10 45 C 16 30, 30 16, 52 8 C 36 20, 26 32, 26 45 Z" fill="url(#brandmark-trail)" />
      <circle cx="19" cy="35" r="9" fill="url(#brandmark-halo)" />
      <circle cx="32" cy="23" r="10" fill="url(#brandmark-halo)" />
      <circle cx="47" cy="13" r="12" fill="url(#brandmark-halo)" />
      <circle cx="19" cy="35" r="4" fill="#fff" />
      <circle cx="32" cy="23" r="4.75" fill="#fff" />
      <circle cx="47" cy="13" r="5.5" fill="#fff" />
      <rect x="8" y="45" width="48" height="12" rx="3" fill="#fff" />
      <rect x="21" y="45" width="6" height="7" rx="1.5" fill="#3a1fae" />
      <rect x="37" y="45" width="6" height="7" rx="1.5" fill="#3a1fae" />
    </svg>
  );
}
