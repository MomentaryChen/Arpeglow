/**
 * 和弦圖（inline SVG）。按法字串由左到右是和弦圖的弦序（吉他 6 弦→1 弦；烏克麗麗 G、C、E、A），
 * 每個字元一根弦：x 不彈、0 空弦、數字是按第幾格。只畫前 4 格，夠首頁的入門和弦用。
 * 之後會換成完整的和弦按法庫，這裡先寫死首頁要的幾個。
 */
export interface ChordShape {
  name: string;
  frets: string;
}

/** 首頁示範的三個和弦：C、F（簡單按法）、G */
export const STARTER_CHORDS: Record<'guitar' | 'ukulele', ChordShape[]> = {
  guitar: [
    { name: 'C', frets: 'x32010' },
    { name: 'F', frets: 'xx3211' },
    { name: 'G', frets: '320003' },
  ],
  ukulele: [
    { name: 'C', frets: '0003' },
    { name: 'F', frets: '2010' },
    { name: 'G', frets: '0232' },
  ],
};

const FRETS_SHOWN = 4;

function describe(frets: string): string {
  return frets
    .split('')
    .map((f) => (f === 'x' ? '不彈' : f === '0' ? '空弦' : `${f} 格`))
    .join('、');
}

export function ChordDiagram({ shape, instrumentLabel }: { shape: ChordShape; instrumentLabel: string }) {
  const strings = shape.frets.length;
  const w = 112;
  const h = 132;
  const left = 16;
  const right = w - 16;
  const top = 28;
  const bottom = h - 8;
  const dx = (right - left) / (strings - 1);
  const dy = (bottom - top) / FRETS_SHOWN;
  const x = (i: number) => left + i * dx;

  return (
    <figure className="chord-card">
      <figcaption className="chord-name">{shape.name}</figcaption>
      <svg
        className="chord-svg"
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`${instrumentLabel} ${shape.name} 和弦，由低音弦到高音弦：${describe(shape.frets)}`}
      >
        {/* 琴枕 */}
        <rect x={left - 1} y={top - 4} width={right - left + 2} height={4} rx={1} className="chord-nut" />
        {Array.from({ length: FRETS_SHOWN }, (_, f) => (
          <line key={`f${f}`} x1={left} x2={right} y1={top + (f + 1) * dy} y2={top + (f + 1) * dy} className="chord-line" />
        ))}
        {Array.from({ length: strings }, (_, s) => (
          <line key={`s${s}`} x1={x(s)} x2={x(s)} y1={top} y2={bottom} className="chord-line" />
        ))}
        {shape.frets.split('').map((f, s) => {
          if (f === 'x') {
            const cx = x(s);
            return (
              <g key={s} className="chord-mute">
                <line x1={cx - 4} y1={10} x2={cx + 4} y2={18} />
                <line x1={cx + 4} y1={10} x2={cx - 4} y2={18} />
              </g>
            );
          }
          if (f === '0') return <circle key={s} cx={x(s)} cy={14} r={4.5} className="chord-open" />;
          const n = Number(f);
          return <circle key={s} cx={x(s)} cy={top + (n - 0.5) * dy} r={Math.min(7, dx * 0.38)} className="chord-dot" />;
        })}
      </svg>
    </figure>
  );
}
