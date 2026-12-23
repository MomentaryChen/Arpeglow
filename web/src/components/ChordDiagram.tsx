import type { CSSProperties } from 'react';
import type { ChordShape } from '@arpeglow/midi-core/chordShapes';
import { useTheme } from '../theme';
import { dotVars, stageVars, type StageInstrument } from '../instrumentPalette';
import './chordDiagram.css';

/**
 * 和弦圖（inline SVG），畫 midi-core 的任何 ChordShape：
 * 不彈（×）與空弦（○）標在琴枕上方，不是從第 1 格開始時左邊標「n格」，封閉畫成橫條，圓點裡寫手指編號。
 * 弦序跟 ChordShape.frets 一樣由左到右（吉他 6 弦 → 1 弦；烏克麗麗 4 弦 G → 1 弦 A）。
 * 給了 instrument：名稱用那個樂器的顏色（吉他琥珀、烏克麗麗木槿紫）；沒給就跟著頁面的 --accent。
 * 圓點、封閉橫條寫著手指號碼，一律用中性色（--stage-dot），不跟樂器也不跟頁面的 --accent（烏克麗麗頁的 --accent 是木槿紫）。
 */

const FINGER_NAMES = ['', '食指', '中指', '無名指', '小指'];
const MIN_FRETS_SHOWN = 4;

/** 給螢幕閱讀器的按法說明，例如「6 弦不彈、5 弦第 3 格無名指、…」 */
export function describeShape(shape: ChordShape): string {
  const n = shape.frets.length;
  const parts: string[] = [];
  if (shape.barre) {
    const f = shape.fingers[shape.barre.fromString];
    parts.push(
      `${f ? FINGER_NAMES[f] : ''}封閉第 ${shape.barre.fret} 格（${n - shape.barre.fromString} 到 ${n - shape.barre.toString} 弦）`,
    );
  }
  const strings = shape.frets.map((f, i) => {
    const num = n - i;
    if (f === 'x') return `${num} 弦不彈`;
    if (f === 0) return `${num} 弦空弦`;
    const finger = shape.fingers[i];
    return `${num} 弦第 ${f} 格${finger ? FINGER_NAMES[finger] ?? '' : ''}`;
  });
  parts.push(strings.join('、'));
  return parts.join('；');
}

/** 一張和弦圖報讀的整句話（跟彈頁自己畫的圖也用這一句） */
export function shapeLabel(shape: ChordShape, instrumentLabel: string, name: string): string {
  const base = Math.max(1, shape.baseFret);
  return `${instrumentLabel} ${name} 和弦：${base > 1 ? `從第 ${base} 格起；` : ''}${describeShape(shape)}`;
}

interface Props {
  shape: ChordShape;
  instrumentLabel: string;
  /** 顯示的和弦名稱；預設用按法本身的名稱 */
  name?: string;
  /** false：只畫圖，不包卡片、不寫名稱（跟彈頁自己排版） */
  card?: boolean;
  className?: string;
  /** 這張圖是哪個樂器的（決定顏色）；沒給就用頁面的主色 */
  instrument?: StageInstrument;
}

export function ChordDiagram({ shape, instrumentLabel, name, card = true, className, instrument }: Props) {
  const theme = useTheme();
  const style = (instrument ? stageVars(instrument, theme) : dotVars(theme)) as CSSProperties;
  const label = name ?? shape.chord;
  const strings = shape.frets.length;
  const pressed = shape.frets.filter((f): f is number => typeof f === 'number' && f > 0);
  const base = Math.max(1, shape.baseFret);
  const fretsShown = Math.max(MIN_FRETS_SHOWN, (pressed.length ? Math.max(...pressed) : 0) - base + 1);
  const w = 120;
  const left = 26;
  const right = w - 14;
  const top = 30;
  const dy = 24;
  const bottom = top + fretsShown * dy;
  const h = bottom + 8;
  const dx = (right - left) / Math.max(1, strings - 1);
  const x = (i: number) => left + i * dx;
  const r = Math.min(8, dx * 0.4);
  const cy = (fret: number) => top + (fret - base + 0.5) * dy;
  const barre = shape.barre;
  const inBarre = (s: number) => !!barre && s >= barre.fromString && s <= barre.toString && shape.frets[s] === barre.fret;
  const barreFinger = barre ? shape.fingers[barre.fromString] : null;

  const svg = (
    <svg
      className="chord-svg"
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={shapeLabel(shape, instrumentLabel, label)}
    >
      {base === 1 ? (
        <rect x={left - 1} y={top - 4} width={right - left + 2} height={4} rx={1} className="chord-nut" />
      ) : (
        <>
          <line x1={left} x2={right} y1={top} y2={top} className="chord-line" />
          <text x={left - 6} y={top + dy * 0.5 + 4} textAnchor="end" className="chord-basefret">
            {base}格
          </text>
        </>
      )}
      {Array.from({ length: fretsShown }, (_, f) => (
        <line key={`f${f}`} x1={left} x2={right} y1={top + (f + 1) * dy} y2={top + (f + 1) * dy} className="chord-line" />
      ))}
      {Array.from({ length: strings }, (_, s) => (
        <line key={`s${s}`} x1={x(s)} x2={x(s)} y1={top} y2={bottom} className="chord-line" />
      ))}
      {barre && (
        <g>
          <rect
            x={x(barre.fromString) - r}
            y={cy(barre.fret) - r}
            width={x(barre.toString) - x(barre.fromString) + 2 * r}
            height={2 * r}
            rx={r}
            className="chord-dot chord-barre"
          />
          {barreFinger ? (
            <text x={(x(barre.fromString) + x(barre.toString)) / 2} y={cy(barre.fret) + r * 0.45} textAnchor="middle" className="chord-finger">
              {barreFinger}
            </text>
          ) : null}
        </g>
      )}
      {shape.frets.map((f, s) => {
        const cx = x(s);
        if (f === 'x')
          return (
            <g key={s} className="chord-mute">
              <line x1={cx - 4} y1={top - 20} x2={cx + 4} y2={top - 12} />
              <line x1={cx + 4} y1={top - 20} x2={cx - 4} y2={top - 12} />
            </g>
          );
        if (f === 0) return <circle key={s} cx={cx} cy={top - 16} r={4.5} className="chord-open" />;
        if (inBarre(s)) return null;
        const finger = shape.fingers[s];
        return (
          <g key={s}>
            <circle cx={cx} cy={cy(f)} r={r} className="chord-dot" />
            {finger ? (
              <text x={cx} y={cy(f) + r * 0.45} textAnchor="middle" className="chord-finger">
                {finger}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );

  if (!card)
    return (
      <div className={className} style={style}>
        {svg}
      </div>
    );
  return (
    <figure className={`chord-card${className ? ` ${className}` : ''}`} style={style}>
      <figcaption className="chord-name">{label}</figcaption>
      {svg}
    </figure>
  );
}
