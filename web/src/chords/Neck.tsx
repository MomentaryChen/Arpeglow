/**
 * 紙上的和弦按法圖（SVG），任何長寬都畫得滿：舞台上的大圖、下一個和弦、譜旁邊的小圖都用它。
 * 弦序跟 ChordShape.frets 一樣由左到右；報讀的說明跟 ChordDiagram 同一句。
 */
import type { ChordShape } from '@arpeglow/midi-core/chordShapes';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { shapeLabel } from '../components/ChordDiagram';
import { chordDiagramMessages } from '../components/chordDiagram.messages';
import { useMessages } from '../i18n';

interface NeckProps {
  shape: ChordShape;
  name: string;
  w: number;
  h: number;
}

/** 畫在 (0,0) 到 (w,h) 的 <g>，手指的圓點與起始格都不會超出去 */
export function NeckG({ shape, name, w, h, x = 0, y = 0 }: NeckProps & { x?: number; y?: number }) {
  const t = useMessages(chordDiagramMessages);
  const n = shape.frets.length;
  const base = Math.max(1, shape.baseFret);
  const pressed = shape.frets.filter((f): f is number => typeof f === 'number' && f > 0);
  const rows = Math.max(4, (pressed.length ? Math.max(...pressed) : 0) - base + 1);
  const label = base > 1 ? Math.max(12, Math.min(30, w * 0.13)) : 0;
  const labelW = label ? label * 1.9 : 0;
  // 圓點半徑大約是弦距的 0.42，左右各留一個半徑
  const room = w - labelW;
  const guess = room / (n - 1 + 0.9);
  const top = Math.min(guess * 0.95, h * 0.2);
  const dy = (h - top - 2) / rows;
  const r = Math.min(guess * 0.43, dy * 0.42);
  const x0 = labelW + r + 1;
  const dx = (room - 2 * r - 2) / (n - 1);
  const pen = Math.max(1, Math.min(2.2, h / 170));
  const q = Math.min(dx, top) * 0.22;
  const fz = r * 1.5;
  const cy = (f: number) => top + (f - base + 0.5) * dy;
  const { barre } = shape;
  const inBarre = (i: number) => !!barre && i >= barre.fromString && i <= barre.toString && shape.frets[i] === barre.fret;
  const showFinger = r > 6.5;
  return (
    <g transform={`translate(${x} ${y})`} className="cp-neck" role="img" aria-label={shapeLabel(shape, instrumentName(shape.instrument), name)}>
      {Array.from({ length: n }, (_, i) => (
        <line key={`s${i}`} x1={x0 + i * dx} x2={x0 + i * dx} y1={top} y2={top + rows * dy} strokeWidth={(n === 6 ? 2.4 - i * 0.25 : 1.5) * pen} />
      ))}
      {Array.from({ length: rows }, (_, f) => (
        <line key={`f${f}`} x1={x0} x2={x0 + dx * (n - 1)} y1={top + (f + 1) * dy} y2={top + (f + 1) * dy} strokeWidth={1.2 * pen} />
      ))}
      <line x1={x0 - pen} x2={x0 + dx * (n - 1) + pen} y1={top} y2={top} strokeWidth={base === 1 ? Math.max(3, w * 0.04) : 1.2 * pen} />
      {base > 1 && (
        <text x={labelW - 3} y={cy(base) + label * 0.36} fontSize={label} textAnchor="end">
          {t.baseFret(base)}
        </text>
      )}
      {barre && (
        <rect
          className="d"
          x={x0 + barre.fromString * dx - r}
          y={cy(barre.fret) - r}
          width={(barre.toString - barre.fromString) * dx + 2 * r}
          height={2 * r}
          rx={r}
        />
      )}
      {barre && showFinger && shape.fingers[barre.fromString] ? (
        <text className="fn" x={x0 + ((barre.fromString + barre.toString) / 2) * dx} y={cy(barre.fret) + fz * 0.36} fontSize={fz} textAnchor="middle">
          {shape.fingers[barre.fromString]}
        </text>
      ) : null}
      {shape.frets.map((f, i) => {
        const cx = x0 + i * dx;
        const yo = top * 0.42;
        if (f === 'x') return <path key={i} className="o" strokeWidth={2 * pen} d={`M${cx - q} ${yo - q}L${cx + q} ${yo + q}M${cx - q} ${yo + q}L${cx + q} ${yo - q}`} />;
        if (f === 0) return <circle key={i} className="o" cx={cx} cy={yo} r={q} strokeWidth={2 * pen} />;
        if (inBarre(i)) return null;
        return (
          <g key={i}>
            <circle className="d" cx={cx} cy={cy(f)} r={r} />
            {showFinger && shape.fingers[i] ? (
              <text className="fn" x={cx} y={cy(f) + fz * 0.36} fontSize={fz} textAnchor="middle">
                {shape.fingers[i]}
              </text>
            ) : null}
          </g>
        );
      })}
    </g>
  );
}

/** 單獨一張小圖 */
export function Neck({ shape, name, w, h }: NeckProps) {
  return (
    <svg className="cp-neck-svg" width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      <NeckG shape={shape} name={name} w={w} h={h} />
    </svg>
  );
}

/** 兩把琴的小圖比例不同：六弦寬一點，四弦窄長 */
export const neckHeight = (w: number, strings: number) => Math.round(w * (strings === 6 ? 1.12 : 1.36));
