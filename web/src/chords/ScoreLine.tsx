/**
 * 大字舞台下面那一行真的譜：知道自己在整首的哪裡。
 * 吉他是小節（和弦名寫在它開始的那一拍、一拍一條斜線），烏克麗麗是正在唱的那一句（和弦寫在字上面）。
 */
import { useLayoutEffect, useMemo, useRef } from 'react';
import type { ChordEvent, ChordSheet } from '@arpeglow/midi-core/chordSheet';
import type { Loop } from '@arpeglow/midi-core/playAlong';
import { SERIF, useMeasure, useSize } from './BigStage';
import { useFrame, type FrameBus } from './frameBus';
import { barAt } from './stageFit';

interface LineProps {
  bus: FrameBus;
  sheet: ChordSheet;
  events: ChordEvent[];
  index: number;
  beat: number;
  beatsPerBar: number;
  totalBeats: number;
  loop: Loop | null;
}

export function BarLine({ bus, events, beat, beatsPerBar, totalBeats, loop }: LineProps) {
  const root = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const { w: W, h: H } = useSize(root);
  const measure = useMeasure(root);
  const bars = Math.max(1, Math.ceil(totalBeats / beatsPerBar - 1e-6));
  const per = W < 600 ? 2 : 4;
  const bar = Math.min(bars - 1, barAt(beat, beatsPerBar));
  const row = Math.floor(bar / per);
  const bw = W / per;
  const pad = Math.min(12, bw * 0.06);
  const from = row * per * beatsPerBar;
  const x = (b: number) => ((b - from) / beatsPerBar) * bw;
  const inner = (b: number) => {
    const k = Math.floor((b - from) / beatsPerBar + 1e-6);
    return k * bw + pad + ((b - from) / beatsPerBar - k) * (bw - pad);
  };
  const count = Math.min(per, bars - row * per);
  const top = H - 46;
  const gap = 9;
  useFrame(bus, (f) => {
    if (!head.current || !W) return;
    head.current.style.transform = `translate3d(${inner(Math.min(Math.max(f.beat, from), from + count * beatsPerBar - 0.001))}px,0,0)`;
  });
  const drawn = useMemo(() => {
    if (!W) return null;
    const row0 = from;
    const row1 = from + count * beatsPerBar;
    const mine = events.filter((e) => e.startBeat < row1 - 1e-6 && e.startBeat + e.beats > row0 + 1e-6);
    return (
      <>
        {loop && loop.start < row1 && loop.end > row0 && (
          <g className="cp-loop-range">
            <rect x={x(Math.max(loop.start, row0))} y={2} width={x(Math.min(loop.end, row1)) - x(Math.max(loop.start, row0))} height={H - 4} />
            {loop.start >= row0 - 1e-6 && <path d={`M${x(loop.start) + 2} 2V${H - 2}`} />}
            {loop.end <= row1 + 1e-6 && <path d={`M${x(loop.end) - 2} 2V${H - 2}`} />}
          </g>
        )}
        <rect className="cp-hl" x={(bar - row * per) * bw} y={2} width={bw} height={H - 4} data-testid="cp-bar-now" />
        {Array.from({ length: 5 }, (_, i) => (
          <line key={i} className="cp-staff" x1={0} x2={count * bw} y1={top + i * gap} y2={top + i * gap} />
        ))}
        {Array.from({ length: count + 1 }, (_, i) => (
          <line key={i} className="cp-barl" x1={Math.min(count * bw - 1, i * bw + 1)} x2={Math.min(count * bw - 1, i * bw + 1)} y1={top} y2={top + 4 * gap} strokeWidth={row * per + i === bars ? 5 : 1.6} />
        ))}
        {Array.from({ length: count * beatsPerBar }, (_, i) => {
          const sx = inner(row0 + i);
          const s = Math.min(gap, ((bw - pad) / beatsPerBar) * 0.35);
          return <path key={i} className="cp-slash" d={`M${sx} ${top + 3 * gap}h${s * 0.8}l${s * 1.1} ${-2 * gap}h${-s * 0.8}z`} />;
        })}
        {Array.from({ length: count }, (_, i) => (
          <text key={i} className="cp-barno" x={(i + 1) * bw - 6} y={top - 6} textAnchor="end">
            {row * per + i + 1}
          </text>
        ))}
        {mine.map((e, i) => {
          const at = Math.max(e.startBeat, row0);
          const room = inner(Math.min(e.startBeat + e.beats, row1) - 0.001) - inner(at) - 4;
          const size = Math.max(12, Math.min(24, room / Math.max(0.5, measure(e.chord))));
          return (
            <text key={i} className="cp-ln-chord" x={inner(at)} y={top - 9} fontSize={size}>
              {e.chord}
            </text>
          );
        })}
      </>
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [W, H, events, bar, row, per, count, beatsPerBar, bars, loop, measure]);
  return (
    <div className="cp-ln" ref={root} aria-hidden="true">
      {W > 0 && (
        <svg width={W} height={H}>
          {drawn}
        </svg>
      )}
      <div className="cp-playhead" ref={head} data-testid="cp-playhead" />
    </div>
  );
}

/** 有和弦的下一行（寬螢幕接在旁邊，唱的人可以先看） */
function nextChordLine(events: readonly ChordEvent[], line: number): number {
  return events.find((e) => e.line > line)?.line ?? -1;
}

export function LyricLine({ bus, sheet, events, index, loop }: LineProps) {
  const root = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const under = useRef<HTMLDivElement>(null);
  const { w: W, h: H } = useSize(root);
  const measure = useMeasure(root, SERIF);
  const cur = events[index];
  const line = cur?.line ?? -1;
  const lines = [line, nextChordLine(events, line)].filter((l) => l >= 0);
  const em = (l: number) => {
    const s = sheet.lines[l];
    return s.kind === 'lyrics' || s.kind === 'bars' ? s.segments.reduce((a, g) => a + Math.max(1.2, measure(g.text), (g.chord?.length ?? 0) * 0.36 + 0.3), 0) : 0;
  };
  const max = Math.min(54, Math.max(24, (H - 14) * 0.56));
  const size = W && lines.length ? Math.max(22, Math.min(max, (W * 0.98) / Math.max(1, em(line)))) : max;
  const two = lines.length > 1 && (em(line) + em(lines[1]) + 1.2) * size < W;
  const box = useRef({ left: 0, width: 0 });

  // 正在唱的那一段在這一行的哪裡；一行放不下時把它捲進來（字不縮到看不見）
  useLayoutEffect(() => {
    const r = row.current;
    const seg = r?.querySelector<HTMLElement>('[data-now]');
    if (!r || !seg) return;
    box.current = { left: seg.offsetLeft, width: seg.offsetWidth };
    const over = r.scrollWidth - W;
    r.style.transform = `translateX(${-Math.max(0, Math.min(over, seg.offsetLeft - W * 0.25))}px)`;
  });
  useFrame(bus, (f) => {
    if (!under.current || !cur) return;
    const p = f.countIn !== null ? 0 : Math.min(1, Math.max(0, (f.beat - cur.startBeat) / cur.beats));
    under.current.style.transform = `translate3d(${box.current.left}px,0,0) scaleX(${(p * box.current.width) / 100})`;
  });
  const inLoop = (l: number, k: number) => !!loop && events.some((e) => e.line === l && e.segment === k && e.startBeat >= loop.start - 1e-6 && e.startBeat < loop.end - 1e-6);
  return (
    <div className="cp-ln is-lyric" ref={root} aria-hidden="true">
      <div className="cp-ln-row" ref={row} style={{ fontSize: size }}>
        {(two ? lines : lines.slice(0, 1)).map((l, n) => {
          const s = sheet.lines[l];
          if (s.kind !== 'lyrics' && s.kind !== 'bars') return null;
          return (
            <span key={l} className={`cp-ln-line${n ? ' is-later' : ''}`}>
              {s.segments.map((g, k) => (
                <span key={k} className={`cp-ln-seg${inLoop(l, k) ? ' is-loop' : ''}`} data-now={!n && k === cur?.segment ? '' : undefined}>
                  <b>{g.chord ?? ' '}</b>
                  <span>{g.text || '—'}</span>
                </span>
              ))}
            </span>
          );
        })}
        <div className="cp-under" ref={under} data-testid="cp-playhead" />
      </div>
    </div>
  );
}
