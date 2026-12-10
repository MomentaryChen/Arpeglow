import { useId } from 'react';

/**
 * 樂器圖示。emoji 沒有烏克麗麗（只有 🎸），吉他和烏克麗麗原本長得一模一樣，所以三個樂器都自己畫，風格一致：
 * 鋼琴是鍵盤，吉他是大琴身、左右各三個弦鈕，烏克麗麗是小琴身、左右各兩個弦鈕。
 * 不認得的樂器退回 profile 的 emoji（fallback）。
 */
export function InstrumentIcon({ id, fallback, className }: { id: string; fallback?: string; className?: string }) {
  const maskId = useId();
  const common = {
    className: ['inst-icon', className].filter(Boolean).join(' '),
    viewBox: '0 0 24 24',
    width: '1.25em',
    height: '1.25em',
    'aria-hidden': true,
    focusable: false,
  } as const;

  if (id === 'piano') {
    return (
      <svg {...common}>
        <rect x="2" y="5" width="20" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" />
        {[6.3, 10.1, 13.9, 17.7].map((x) => (
          <line key={x} x1={x} y1="12.5" x2={x} y2="19" stroke="currentColor" strokeWidth="1.2" />
        ))}
        {[5.2, 9, 14.8, 18.6].map((x) => (
          <rect key={x} x={x - 0.1} y="5" width="2.4" height="7.5" rx="0.4" fill="currentColor" />
        ))}
      </svg>
    );
  }

  const shape = id === 'guitar' ? GUITAR : id === 'ukulele' ? UKULELE : null;
  if (!shape) return <span className={common.className} aria-hidden>{fallback ?? '🎵'}</span>;

  return (
    <svg {...common}>
      <mask id={maskId}>
        <g transform="rotate(45 12 12)">
          <g fill="#fff">
            <rect {...shape.head} />
            {shape.pegs.map((p, i) => (
              <rect key={i} {...p} />
            ))}
            <rect {...shape.neck} />
            <circle {...shape.upper} />
            <circle {...shape.lower} />
          </g>
          <g fill="#000">
            <circle {...shape.hole} />
            <rect {...shape.bridge} />
          </g>
        </g>
      </mask>
      <rect width="24" height="24" fill="currentColor" mask={`url(#${maskId})`} />
    </svg>
  );
}

type Rect = { x: number; y: number; width: number; height: number; rx?: number };
type Circle = { cx: number; cy: number; r: number };
interface StringShape {
  head: Rect;
  pegs: Rect[];
  neck: Rect;
  upper: Circle;
  lower: Circle;
  hole: Circle;
  bridge: Rect;
}

const peg = (x: number, y: number, w: number): Rect => ({ x, y, width: w, height: 0.7, rx: 0.3 });

/** 吉他：琴身大、琴頸相對短，左右各三個弦鈕 */
const GUITAR: StringShape = {
  head: { x: 10.4, y: 0.8, width: 3.2, height: 3.4, rx: 0.9 },
  pegs: [1.3, 2.3, 3.3].flatMap((y) => [peg(9.2, y, 1.3), peg(13.5, y, 1.3)]),
  neck: { x: 11.25, y: 4, width: 1.5, height: 9.5 },
  upper: { cx: 12, cy: 14.2, r: 3.5 },
  lower: { cx: 12, cy: 18.9, r: 4.6 },
  hole: { cx: 12, cy: 16.1, r: 1.25 },
  bridge: { x: 10.3, y: 19.7, width: 3.4, height: 0.7 },
};

/** 烏克麗麗：整把小一號（琴頸短、琴身圓），左右各兩個弦鈕；小尺寸時一眼就跟吉他分得出來 */
const UKULELE: StringShape = {
  head: { x: 10.7, y: 4.6, width: 2.6, height: 2.4, rx: 0.8 },
  pegs: [5.1, 6.2].flatMap((y) => [peg(9.5, y, 1.2), peg(13.3, y, 1.2)]),
  neck: { x: 11.35, y: 6.8, width: 1.3, height: 7.4 },
  upper: { cx: 12, cy: 15.6, r: 2.5 },
  lower: { cx: 12, cy: 18.4, r: 3 },
  hole: { cx: 12, cy: 16.4, r: 0.9 },
  bridge: { x: 10.9, y: 19.2, width: 2.2, height: 0.6 },
};
