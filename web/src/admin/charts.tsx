import { useLayoutEffect, useRef, useState } from 'react';
import { useMessages } from '../i18n';
import { adminMessages } from './messages';
import { rich } from '../i18n';
import { formatNumber } from '../format';

/** 量容器實際寬度：SVG 用實際像素畫，文字才不會跟著縮放 */
function useWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** 依序（舊 → 新）的數列，畫成卡片裡的小折線；只看趨勢，不標數字 */
export function Sparkline({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) return null;
  const w = 120;
  const h = 32;
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 2 - (v / max) * (h - 4)] as const);
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const [lx, ly] = pts[pts.length - 1];
  return (
    <svg className="adm-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <polygon points={`0,${h} ${line} ${w},${h}`} className="adm-spark-area" />
      <polyline points={line} className="adm-spark-line" vectorEffect="non-scaling-stroke" />
      <circle cx={lx} cy={ly} r={2.5} className="adm-spark-dot" />
    </svg>
  );
}

/** 單一數列的每日長條圖；滑鼠移上去顯示當天數字 */
export function BarChart({
  data,
  valueLabel,
}: {
  /** 依日期由舊到新 */
  data: { date: string; value: number }[];
  valueLabel: string;
}) {
  const t = useMessages(adminMessages);
  const [hover, setHover] = useState<number | null>(null);
  const [ref, W] = useWidth<HTMLDivElement>(720);
  if (data.length === 0) return <div className="adm-empty">{t.noData}</div>;

  const H = 220;
  const pad = { l: 36, r: 8, t: 10, b: 22 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const max = niceMax(Math.max(...data.map((d) => d.value)));
  const ticks = [0, max / 2, max];
  const slot = iw / data.length;
  const bw = Math.max(1, Math.min(28, slot - 2)); // 長條之間至少 2px 間隔
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  // x 軸標籤：最多約 7 個，第一天與最後一天一定顯示
  const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(iw / 64))));
  const showLabel = (i: number) => i === data.length - 1 || (i % every === 0 && data.length - 1 - i >= Math.max(1, every * 0.8));

  const hv = hover === null ? null : data[hover];

  return (
    <div className="adm-chart" ref={ref}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t.dailyOf(valueLabel)} onMouseLeave={() => setHover(null)}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className={v === 0 ? 'adm-axis' : 'adm-grid'} />
            <text x={pad.l - 6} y={y(v)} dy="0.32em" textAnchor="end" className="adm-tick">
              {fmtShort(v)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = pad.l + i * slot + (slot - bw) / 2;
          const top = y(d.value);
          const hgt = pad.t + ih - top;
          const r = Math.min(4, bw / 2, hgt);
          return (
            <g key={d.date}>
              {hgt > 0 && (
                <path
                  d={`M${x},${pad.t + ih} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${pad.t + ih} Z`}
                  className={`adm-bar-mark ${hover === null || hover === i ? '' : 'dim'}`}
                />
              )}
              {showLabel(i) && (
                <text x={x + bw / 2} y={H - 6} textAnchor="middle" className="adm-tick">
                  {t.chartDay(d.date)}
                </text>
              )}
              {/* 命中範圍：整個欄位高度，比長條大 */}
              <rect x={pad.l + i * slot} y={pad.t} width={slot} height={ih} fill="transparent" onMouseEnter={() => setHover(i)} />
            </g>
          );
        })}
      </svg>
      {hv && hover !== null && (
        <div
          className="adm-tooltip"
          style={{ left: Math.min(Math.max(pad.l + hover * slot + slot / 2, 60), W - 60), top: y(hv.value) }}
        >
          <div className="adm-small adm-muted">{hv.date}</div>
          <div>{rich(t.chartValue(<b>{formatNumber(hv.value)}</b>, valueLabel))}</div>
        </div>
      )}
    </div>
  );
}

/** 排行清單：每列後面一條比例橫條（以第一名為 100%） */
export function RankList<T>({
  items,
  value,
  label,
  sub,
  empty,
}: {
  items: T[];
  value: (t: T) => number;
  label: (t: T) => React.ReactNode;
  sub?: (t: T) => React.ReactNode;
  empty?: string;
}) {
  const t = useMessages(adminMessages);
  if (items.length === 0) return <div className="adm-empty">{empty ?? t.noData}</div>;
  const max = Math.max(...items.map(value), 1);
  return (
    <ol className="adm-rank">
      {items.map((it, i) => (
        <li key={i}>
          <span className="adm-rank-n">{i + 1}</span>
          <div className="adm-rank-body">
            <div className="adm-rank-row">
              <span className="adm-rank-label">{label(it)}</span>
              <span className="adm-rank-value">{formatNumber(value(it))}</span>
            </div>
            <div className="adm-rank-bar" aria-hidden>
              <div style={{ width: `${(value(it) / max) * 100}%` }} />
            </div>
            {sub && <div className="adm-small adm-muted">{sub(it)}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

function niceMax(v: number) {
  if (v <= 4) return 4;
  const mag = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * mag >= v) return m * mag;
  return 10 * mag;
}

function fmtShort(n: number) {
  if (n >= 10000) return `${+(n / 1000).toFixed(1)}k`;
  return Number.isInteger(n) ? formatNumber(n) : n.toFixed(1);
}

/** 後端只回有事件的日子（新 → 舊）；補上中間沒有資料的日子並改成舊 → 新 */
export function fillDays<T extends { date: string }>(rows: T[], zero: (date: string) => T): T[] {
  if (rows.length === 0) return [];
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const dates = rows.map((r) => r.date).sort();
  const out: T[] = [];
  const end = Date.parse(`${dates[dates.length - 1]}T00:00:00Z`);
  for (let t = Date.parse(`${dates[0]}T00:00:00Z`); t <= end; t += 86_400_000) {
    const d = new Date(t).toISOString().slice(0, 10);
    out.push(byDate.get(d) ?? zero(d));
  }
  return out;
}
