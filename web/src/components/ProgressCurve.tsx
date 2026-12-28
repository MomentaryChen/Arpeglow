import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { scoreTitle, sheetName } from '@arpeglow/midi-core/songTitles';
import type { PracticeSession } from '../chords/practiceRecords';
import { sourceKey } from '../chords/practiceRecords';
import { useMessages } from '../i18n';
import { handLabel, listSessions, type SongSummary } from '../practiceApi';
import { onTimeRate, type RhythmGroup } from '../transcribe/rhythmScores';
import type { WaitGroup } from '../transcribe/waitScores';
import { formatDay, formatDayTime } from '../format';
import { practiceLogPageMessages } from './practiceLogPage.messages';
import { methodLabel, pct, type LogText } from './RhythmLogTable';
import './practiceToday.css';

/**
 * 進步曲線：一首曲子的一種練法，最近 MAX_POINTS 次的準時率或正確率。只畫一條線（不同曲子、不同算法的數字不能放在一起比），
 * 用選單換。x 是第幾次（練習很常集中在同一天，照時間排會擠在一起），兩端標日期。
 */

export interface CurvePoint {
  /** epoch ms */
  at: number;
  /** 0–1 */
  value: number;
  /** 提示裡多寫的一句（判定寬嚴、片段） */
  note?: (t: LogText) => string;
}

export interface CurveSeries {
  id: string;
  group: keyof LogText['curveGroups'];
  /** 選單上的名字；換語言時重新算，所以是函式 */
  label: (t: LogText) => string;
  metric: keyof LogText['metrics'];
  /** 最後練的時間：預設選最近練的 */
  at: number;
  /** 有幾次；兩次以上才畫得出線 */
  count: number;
  /** 舊到新；在伺服器上的（鋼琴等待模式）選了才讀 */
  load: () => CurvePoint[] | Promise<CurvePoint[]>;
}

const MAX_POINTS = 30;

export function rhythmSeries(groups: readonly RhythmGroup[], instrument: 'piano' | 'guitar' | 'ukulele'): CurveSeries[] {
  return groups.map((g) => ({
    id: `rhythm|${g.songKey}|${g.method ?? g.hand}`,
    group: instrument === 'piano' ? 'pianoRhythm' : 'tabRhythm',
    label: (t) => t.curveSong(scoreTitle(g.songKey, g.title) ?? t.noTitle, instrument === 'piano' ? handLabel(g.hand) : methodLabel(t, g.method) || '—'),
    metric: 'onTime',
    at: g.latest.at,
    count: g.count,
    load: () => g.runs.flatMap((r) => ({ at: r.at, value: onTimeRate(r) ?? -1, note: (t: LogText) => t.pointRhythm(t.levels[r.level], pct(r.rate)) })).reverse(),
  }));
}

export function waitSeries(groups: readonly WaitGroup[], instrument: 'guitar' | 'ukulele'): CurveSeries[] {
  return groups.map((g) => ({
    id: `wait|${g.songKey}|${g.method}`,
    group: 'tabWait',
    label: (t) => t.curveSong(scoreTitle(g.songKey, g.title) ?? t.noTitle, methodLabel(t, g.method) || '—'),
    metric: 'accuracy',
    at: g.latest.at,
    count: g.count,
    load: () => g.runs.map((r) => ({ at: r.at, value: r.accuracy ?? -1, note: r.steps < r.totalSteps ? (t: LogText) => t.pointPartial : undefined })).reverse(),
  }));
}

/** 和弦跟彈：只有開麥克風、判到夠多次換和弦的才有準時率 */
export function chordSeries(sessions: readonly PracticeSession[], instrument: 'guitar' | 'ukulele'): CurveSeries[] {
  const songs = new Map<string, PracticeSession[]>();
  for (const s of sessions) {
    if (s.instrument !== instrument || s.onTimePct === undefined) continue;
    const k = sourceKey(s);
    songs.set(k, [...(songs.get(k) ?? []), s]);
  }
  return [...songs].map(([k, list]) => ({
    id: `chord|${k}`,
    group: 'chords',
    label: () => sheetName(list[0].title),
    metric: 'onTime',
    at: list[0].startedAt,
    count: list.length,
    load: () => list.map((s) => ({ at: s.startedAt, value: s.onTimePct! / 100, note: (t: LogText) => t.pointTempo(s.tempo) })).reverse(),
  }));
}

export function pianoWaitSeries(songs: readonly SongSummary[]): CurveSeries[] {
  return songs.map((s) => ({
    id: `wait|${s.playerId}|${s.songKey}`,
    group: 'pianoWait',
    label: (t) => scoreTitle(s.songKey, s.songTitle) ?? t.noTitle,
    metric: 'accuracy',
    at: Date.parse(s.lastAt),
    count: s.sessions,
    load: () =>
      listSessions(s.playerId, s.songKey).then((list) =>
        list
          .map((r) => ({ at: Date.parse(r.createdAt), value: r.accuracy ?? -1, note: (t: LogText) => t.pointHand(handLabel(r.hand), r.full) }))
          .sort((a, b) => a.at - b.at),
      ),
  }));
}

const H = 180;
const PAD = { l: 44, r: 48, t: 14, b: 26 };
const TICKS = [0, 0.5, 1];

function Chart({ points, metric, label }: { points: CurvePoint[]; metric: string; label: string }) {
  const t = useMessages(practiceLogPageMessages);
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  // 照實際寬度畫（不縮放 viewBox），手機上的字才不會變小
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => el.clientWidth > 0 && setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const x = (i: number) => PAD.l + (points.length === 1 ? 0 : (i / (points.length - 1)) * (w - PAD.l - PAD.r));
  const y = (v: number) => PAD.t + (1 - v) * (H - PAD.t - PAD.b);
  const last = points.length - 1;
  const h = hover === null ? null : points[hover];
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    setHover(last === 0 ? 0 : Math.max(0, Math.min(last, Math.round(((px - PAD.l) / (w - PAD.l - PAD.r)) * last))));
  };
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setHover((i) => Math.max(0, Math.min(last, (i ?? last + 1) + (e.key === 'ArrowLeft' ? -1 : 1))));
  };
  return (
    <div className="pc-plot" ref={box}>
      <svg
        width={w}
        height={H}
        role="img"
        tabIndex={0}
        aria-label={t.curveLabel(label, metric, pct(points[0].value), pct(points[last].value), points.length)}
        onPointerMove={move}
        onPointerDown={move}
        onPointerLeave={() => setHover(null)}
        onKeyDown={key}
        onBlur={() => setHover(null)}
      >
        {TICKS.map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={w - PAD.r} y1={y(v)} y2={y(v)} className="pc-grid" />
            <text x={PAD.l - 8} y={y(v) + 4} textAnchor="end" className="pc-axis">
              {pct(v)}
            </text>
          </g>
        ))}
        <text x={PAD.l} y={H - 6} className="pc-axis">
          {formatDay(points[0].at)}
        </text>
        {last > 0 && (
          <text x={w - PAD.r} y={H - 6} textAnchor="end" className="pc-axis">
            {formatDay(points[last].at)}
          </text>
        )}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={H - PAD.b} className="pc-cross" />}
        <path d={points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join('')} className="pc-line" />
        {points.map((p, i) => (
          <circle key={i} cx={x(i)} cy={y(p.value)} r={hover === i ? 6 : 4} className="pc-dot" />
        ))}
        <text x={x(last) + 10} y={y(points[last].value) + 4} className="pc-label">
          {pct(points[last].value)}
        </text>
      </svg>
      {h && hover !== null && (
        <div className={`pc-tip small${x(hover) > w / 2 ? ' left' : ''}`} style={{ left: x(hover), top: Math.max(56, y(h.value)) }} role="status">
          <strong>{t.curveValue(metric, pct(h.value))}</strong>
          <br />
          {formatDayTime(h.at)}
          {h.note && (
            <>
              <br />
              {h.note(t)}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function ProgressCurve({ series }: { series: CurveSeries[] }) {
  const t = useMessages(practiceLogPageMessages);
  const sorted = useMemo(() => [...series].sort((a, b) => Number(b.count > 1) - Number(a.count > 1) || b.at - a.at), [series]);
  const [picked, setPicked] = useState<string | null>(null);
  const cur = sorted.find((s) => s.id === picked) ?? sorted[0];
  const [data, setData] = useState<{ of: CurveSeries; points: CurvePoint[] | null } | null>(null);
  useEffect(() => {
    if (!cur) return;
    let alive = true;
    Promise.resolve(cur.load()).then(
      (list) => alive && setData({ of: cur, points: list.filter((p) => p.value >= 0).slice(-MAX_POINTS) }),
      () => alive && setData({ of: cur, points: null }),
    );
    return () => {
      alive = false;
    };
  }, [cur]);
  const groups = [...new Set(sorted.map((s) => s.group))];
  const shown = data && data.of === cur ? data : null;
  return (
    <section className="pt-card progress-curve" aria-labelledby="pc-title" data-testid="progress-curve">
      <div className="pt-head">
        <h2 id="pc-title">{t.curveTitle}</h2>
        {cur && (
          <select className="pc-pick" aria-label={t.curvePick} value={cur.id} onChange={(e) => setPicked(e.target.value)}>
            {groups.map((g) => (
              <optgroup key={g} label={t.curveGroups[g]}>
                {sorted
                  .filter((s) => s.group === g)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label(t)}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        )}
      </div>
      {!cur ? (
        <p className="muted">{t.curveEmpty}</p>
      ) : !shown ? (
        <p className="muted">{t.loading}</p>
      ) : !shown.points ? (
        <p className="muted">{t.curveFailed}</p>
      ) : shown.points.length === 0 ? (
        <p className="muted">{t.curveNone}</p>
      ) : (
        <>
          <p className="muted small">
            {t.curveSummary(t.curveGroups[cur.group], t.metrics[cur.metric], shown.points.length, shown.points.length === MAX_POINTS)}
          </p>
          <Chart key={cur.id} points={shown.points} metric={t.metrics[cur.metric]} label={cur.label(t)} />
        </>
      )}
    </section>
  );
}
