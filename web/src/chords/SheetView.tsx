/** 整份和弦譜（紙上的那一份）：開始前、整頁譜、結果都是它。結果時在和弦旁邊寫判定、把最該練的轉換圈起來 */
import { memo, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { ChordEvent, ChordSheet, Segment, SheetLine } from '@arpeglow/midi-core/chordSheet';
import type { Loop } from '@arpeglow/midi-core/playAlong';
import { useMessages } from '../i18n';
import { bigStageMessages } from './bigStage.messages';
import type { TimingVerdict } from './listenTiming';
import { pencilLoop, VerdictMark } from './marks';

export interface SheetViewProps {
  sheet: ChordSheet;
  events: readonly ChordEvent[];
  activeLine: number;
  activeSegment: number;
  loop?: Loop | null;
  /** 結果：每個和弦事件的判定 */
  verdicts?: ReadonlyMap<number, TimingVerdict>;
  /** 結果：圈起來的和弦事件（換到它的時候沒對上） */
  weak?: readonly number[];
  onLine?: (line: number) => void;
}

function lineText(line: SheetLine): string {
  if (line.kind !== 'lyrics' && line.kind !== 'bars') return '';
  return line.segments.map((s) => `${s.chord ?? ''} ${s.text}`).join(' ').replace(/\s+/g, ' ').trim();
}

export const SheetView = memo(function SheetView({ sheet, events, activeLine, activeSegment, loop, verdicts, weak, onLine }: SheetViewProps) {
  const t = useMessages(bigStageMessages);
  const byPlace = new Map(events.map((e, i) => [`${e.line}:${e.segment}`, i]));
  const chord = (line: number, k: number, s: Segment) => {
    const i = byPlace.get(`${line}:${k}`);
    const v = i === undefined ? undefined : verdicts?.get(i);
    const looped = i !== undefined && !!loop && events[i].startBeat >= loop.start - 1e-6 && events[i].startBeat < loop.end - 1e-6;
    return (
      <span
        key={k}
        className={`cp-chord${s.invalid ? ' is-invalid' : ''}${line === activeLine && k === activeSegment ? ' is-now' : ''}${looped ? ' is-loop' : ''}`}
        data-ev={i}
      >
        <span className="cp-chord-name">{s.chord ?? ' '}{s.beats !== undefined && <small className="cp-chord-beats">{t.chordBeats(s.beats)}</small>}</span>
        {v && <VerdictMark verdict={v} />}
      </span>
    );
  };
  const out: ReactNode[] = sheet.lines.map((line, i) => {
    switch (line.kind) {
      case 'section':
        return <div key={i} className="cp-sec">{line.label}</div>;
      case 'comment':
        return <div key={i} className="cp-comment">{line.text}</div>;
      case 'blank':
        return <div key={i} className="cp-blank" />;
      case 'beats':
        return <div key={i} className="cp-beats-mark">{t.beatsFromHere(line.beats)}</div>;
      case 'lyrics':
      case 'bars': {
        const hasChord = line.segments.some((s) => s.chord !== undefined && !s.invalid);
        const cls = `cp-line cp-${line.kind}${i === activeLine ? ' is-now' : ''}`;
        const body =
          line.kind === 'lyrics'
            ? line.segments.map((s, k) => (
                <span key={k} className="cp-seg">
                  {chord(i, k, s)}
                  <span className="cp-lyric">{s.text || ' '}</span>
                </span>
              ))
            : bars(line.segments, (k, s) => chord(i, k, s));
        return hasChord && onLine ? (
          <button key={i} type="button" data-line={i} className={cls} onClick={() => onLine(i)} title={t.startHere}>
            {body}
          </button>
        ) : (
          <div key={i} data-line={i} className={cls} aria-label={lineText(line) || undefined}>
            {body}
          </div>
        );
      }
      default:
        return null;
    }
  });
  return (
    <div className={`cp-sheet-inner${verdicts ? ' is-marked' : ''}`}>
      {out}
      {weak?.length ? <RedLoops events={events} weak={weak} /> : null}
    </div>
  );
});

function bars(segments: Segment[], chord: (k: number, s: Segment) => ReactNode) {
  const list: { k: number; s: Segment }[][] = [];
  segments.forEach((s, k) => {
    const b = s.bar ?? 0;
    while (list.length <= b) list.push([]);
    if (s.chord !== undefined) list[b].push({ k, s });
  });
  return (
    <span className="cp-barline">
      <span className="cp-bar-sep">|</span>
      {list.map((bar, b) => (
        <span key={b} className="cp-bar-cell">
          {bar.length ? bar.map((c) => chord(c.k, c.s)) : <span className="cp-chord is-hold">%</span>}
          <span className="cp-bar-sep">|</span>
        </span>
      ))}
    </span>
  );
}

interface Loop2 {
  event: number;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

/** 紅鉛筆：圈住「前一個和弦 → 沒對上的和弦」；換行時只圈沒對上的那個。位置量出來的，紙變寬變窄都跟著 */
function RedLoops({ events, weak }: { events: readonly ChordEvent[]; weak: readonly number[] }) {
  const t = useMessages(bigStageMessages);
  const svg = useRef<SVGSVGElement>(null);
  const [state, setState] = useState<{ w: number; h: number; loops: Loop2[] }>({ w: 0, h: 0, loops: [] });
  useLayoutEffect(() => {
    const el = svg.current?.parentElement;
    if (!el) return;
    const read = () => {
      const o = el.getBoundingClientRect();
      const box = (i: number) => {
        const c = el.querySelector<HTMLElement>(`[data-ev="${i}"]`);
        return c ? (c.closest('.cp-seg') ?? c).getBoundingClientRect() : null;
      };
      const loops: Loop2[] = [];
      for (const i of weak) {
        const b = box(i);
        if (!b) continue;
        const a = events[i - 1] ? box(i - 1) : null;
        const same = a && Math.abs(a.top - b.top) < 4 && a.left < b.left;
        const x0 = same ? a.left : b.left;
        const w = b.right - x0;
        loops.push({ event: i, cx: x0 + w / 2 - o.left, cy: b.top + b.height / 2 - o.top, rx: w / 2 + 12, ry: b.height / 2 + 8 });
      }
      setState({ w: el.clientWidth, h: el.clientHeight, loops });
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [events, weak]);
  return (
    <svg ref={svg} className="cp-red" width={state.w} height={state.h} role="img" aria-label={t.circled}>
      {state.loops.map((l, i) => {
        const x = Math.min(state.w - 70, Math.max(0, l.cx + l.rx * 0.2));
        return (
          <g key={l.event} data-testid="cp-weak" data-event={l.event}>
            <path d={pencilLoop(l.cx, l.cy, l.rx, l.ry, l.event + 21)} />
            {i === 0 && (
              <text x={x} y={Math.max(14, l.cy - l.ry - 5)}>
                {t.practiseHere}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
