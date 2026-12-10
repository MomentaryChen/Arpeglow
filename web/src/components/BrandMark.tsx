/** 網站圖示。與 public/favicon.svg 同一個圖形。 */
export function BrandMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden focusable="false">
      <defs>
        <linearGradient id="brandmark-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#241848" />
          <stop offset="1" stopColor="#0c1024" />
        </linearGradient>
        <linearGradient id="brandmark-arc" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#3de7ff" stopOpacity="0.55" />
          <stop offset="0.55" stopColor="#b388ff" stopOpacity="0.4" />
          <stop offset="1" stopColor="#ff6b8a" stopOpacity="0.35" />
        </linearGradient>
        <filter id="brandmark-glow" x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="1.8" />
        </filter>
      </defs>
      <rect width="64" height="64" rx="14" fill="url(#brandmark-bg)" />
      <path d="M8 60 C 24 54, 42 46, 62 32" fill="none" stroke="url(#brandmark-arc)" strokeWidth="1.25" strokeLinecap="round" />
      <path
        d="M6 54 C 20 46, 36 36, 58 16"
        fill="none"
        stroke="#e4d8ff"
        strokeWidth="1.15"
        strokeLinecap="round"
        strokeDasharray="2.2 2.5"
        opacity="0.75"
      />
      <circle cx="18" cy="44" r="1.05" fill="#3de7ff" opacity="0.85" />
      <circle cx="34" cy="22" r="1.2" fill="#c9b6ff" opacity="0.8" />
      <circle cx="57" cy="22" r="1.05" fill="#ff8aa8" opacity="0.9" />
      <circle cx="48" cy="42" r="0.85" fill="#ffb089" opacity="0.75" />
      <Note x={14} y={50} color="#2ee4ff" />
      <Note x={27} y={39} color="#6d92ff" />
      <Note x={40} y={28} color="#b06cff" />
      <Note x={53} y={17.5} color="#ff5d86" />
    </svg>
  );
}

function Note({ x, y, color, scale = 1 }: { x: number; y: number; color: string; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <ellipse cx="0" cy="0" rx="6.2" ry="4.6" fill={color} opacity="0.4" filter="url(#brandmark-glow)" />
      <ellipse cx="0" cy="0" rx="4.5" ry="3.35" transform="rotate(-28)" fill={color} />
      <ellipse cx="-0.7" cy="-0.4" rx="1.85" ry="1.3" transform="rotate(-28)" fill="#fff" />
      <path d="M3.1 0.6 V-11.4" stroke={color} strokeWidth="1.55" strokeLinecap="round" />
      <path d="M3.1 -11.2 C 7.6 -9.6, 9.2 -6.2, 6.2 -4.4" fill="none" stroke={color} strokeWidth="1.45" strokeLinecap="round" />
    </g>
  );
}
