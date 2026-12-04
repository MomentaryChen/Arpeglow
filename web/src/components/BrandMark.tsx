/** 網站圖示：播放鍵（YouTube 影片）→ 鋼琴捲簾上的旋律音符（MIDI）。與 public/favicon.svg 同一個圖形。 */
export function BrandMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden focusable="false">
      <defs>
        <linearGradient id="brandmark-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8f72ff" />
          <stop offset="1" stopColor="#5a36e8" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill="url(#brandmark-bg)" />
      <path
        d="M12 20.6v22.8a2.5 2.5 0 0 0 3.8 2.1l17.7-11.4a2.5 2.5 0 0 0 0-4.2L15.8 18.5A2.5 2.5 0 0 0 12 20.6z"
        fill="#fff"
      />
      <rect x="36" y="38" width="9" height="6" rx="3" fill="#fff" fillOpacity=".7" />
      <rect x="42" y="29" width="8" height="6" rx="3" fill="#fff" fillOpacity=".85" />
      <rect x="47" y="20" width="9" height="6" rx="3" fill="#fff" />
    </svg>
  );
}
