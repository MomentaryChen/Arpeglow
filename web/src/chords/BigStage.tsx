/**
 * 「大字」舞台：隔一公尺也看得到現在要按什麼、唱什麼，下一個從藍色那一塊推進來。
 * - 吉他：現在的和弦名最大，旁邊六弦按法；「下一個」在右邊（直的螢幕在下面），藍邊跟著拍子往左走到換和弦。
 * - 烏克麗麗：現在這個和弦要唱的那幾個字最大，和弦名與四弦按法停在旁邊；下一句從下面升上來。沒有歌詞就放大和弦名。
 * 字的大小先量再排（stageFit.ts），藍邊與拍子由播放器的每一畫面直接改 transform，換和弦時才重畫。
 */
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { chordShape, type ShapeInstrument } from '@arpeglow/midi-core/chordShapes';
import type { ChordEvent, ChordSheet } from '@arpeglow/midi-core/chordSheet';
import { strumStepAt, type Loop, type StrumPattern } from '@arpeglow/midi-core/playAlong';
import { musicMessages } from '@arpeglow/midi-core/music/messages';
import { strumName } from '@arpeglow/midi-core/playAlong.messages';
import { useMessages } from '../i18n';
import { bigStageMessages } from './bigStage.messages';
import { reducedMotion, useFrame, type FrameBus } from './frameBus';
import { TimingBadge } from './ListenPanel';
import { pencilEdge, strokePath } from './marks';
import { NeckG } from './Neck';
import type { LastVerdict } from './practiceListen';
import { chordParts, chordRun, eventRun, fitBlock, guitarLayout, lyricParts, runProgress, ukuleleLayout, type Box, type Measure } from './stageFit';

/** 量字寬用（canvas 不認得 CSS 變數）；畫面上用 --font-score，英文頁面的引號比這裡量的窄 */
export const SERIF = "'STIX Two Text', 'Noto Serif TC', 'Source Han Serif TC', 'Songti TC', Georgia, 'Microsoft JhengHei', serif";

/** 元素的大小，變了就重排 */
export function useSize(ref: RefObject<HTMLElement | null>): { w: number; h: number } {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

let canvas: CanvasRenderingContext2D | null = null;
/** 用 canvas 量字寬（em）；結果記著，同一個字不重量 */
export function useMeasure(ref: RefObject<HTMLElement | null>, family?: string): Measure {
  return useMemo(() => {
    const cache = new Map<string, number>();
    return (t) => {
      let w = cache.get(t);
      if (w === undefined) {
        canvas ??= document.createElement('canvas').getContext('2d');
        if (!canvas) return t.length;
        canvas.font = `700 100px ${family ?? (ref.current ? getComputedStyle(ref.current).fontFamily : 'sans-serif')}`;
        w = canvas.measureText(t).width / 100;
        cache.set(t, w);
      }
      return w;
    };
  }, [ref, family]);
}

/** 和弦要唱的那一段歌詞；沒有字（只有空白、標點）是空字串 */
export function lyricOf(sheet: ChordSheet, e: ChordEvent | null | undefined): string {
  const line = e ? sheet.lines[e.line] : undefined;
  const text = line && line.kind === 'lyrics' ? (line.segments[e!.segment]?.text ?? '') : '';
  return /[\p{L}\p{N}]/u.test(text) ? text.trim() : '';
}

/** 和弦名（無襯線）大寫字高、歌詞（襯線）字高，單位 em */
const CHORD = { ink: 0.74, lead: 0.98 };
const LYRIC = { ink: 1, lead: 1.1 };

/** 一塊大字：量好大小，第一行貼著框的上緣（或置中） */
function Block({
  text,
  box,
  measure,
  serif,
  max,
  align = 'start',
  middle,
  className,
  testId,
}: {
  text: string;
  box: Box;
  measure: Measure;
  serif?: boolean;
  max?: number;
  align?: 'start' | 'end';
  middle?: boolean;
  className?: string;
  testId?: string;
}) {
  const m = serif ? LYRIC : CHORD;
  const fit = useMemo(
    () => fitBlock(serif ? lyricParts(text) : chordParts(text), box.w, box.h, measure, { inkEm: m.ink, leadEm: m.lead, max, oneLine: serif ? 0.66 : undefined }),
    [text, box.w, box.h, measure, serif, max, m],
  );
  const used = ((fit.lines.length - 1) * m.lead + m.ink) * fit.size;
  const top = box.y + (middle ? (box.h - used) / 2 : 0);
  const base = top + (serif ? 0.86 : m.ink) * fit.size;
  return (
    <text className={className} style={serif ? { fontFamily: 'var(--font-score)' } : undefined} fontSize={fit.size} textAnchor={align} data-testid={testId} data-fit>
      {fit.lines.map((l, i) => (
        <tspan key={i} x={align === 'end' ? box.x + box.w : box.x} y={base + i * m.lead * fit.size}>
          {/* 換行吃掉的空白補回來，複製與報讀才不會黏在一起 */}
          {i < fit.lines.length - 1 && serif && /\s/.test(text) ? `${l} ` : l}
        </tspan>
      ))}
    </text>
  );
}

/** 拍子與刷法：每拍一欄，上面是刷的方向，下面是拍號。亮哪一格由 place() 改 data-on */
export function Beats({ box, beatsPerBar, pattern }: { box: Box; beatsPerBar: number; pattern: StrumPattern }) {
  const t = useMessages(bigStageMessages);
  const n = Math.max(1, beatsPerBar);
  const col = Math.min(box.w / n, box.h * 1.25);
  const per = pattern.perBeat;
  const z = Math.min(box.h * 0.46, (col / per) * 1.35);
  const num = Math.min(box.h * 0.44, col * 0.8);
  return (
    <g className="cp-beats" role="img" aria-label={t.strumLabel(beatsPerBar, strumName(pattern.id))}>
      {Array.from({ length: n }, (_, b) => (
        <g key={b} className="cp-beat" data-b={b}>
          <text x={box.x + b * col} y={box.y + box.h * 0.92} fontSize={num}>
            {b + 1}
          </text>
          <rect x={box.x + b * col} y={box.y + box.h * 0.92 + 4} width={Math.max(8, col * 0.8)} height={4} />
        </g>
      ))}
      {pattern.steps.map((s, i) =>
        s === '-' ? null : (
          <path
            key={i}
            className="cp-stroke"
            data-s={i}
            d={strokePath(s === 'U', z)}
            transform={`translate(${box.x + (i / per) * col} ${box.y})`}
            strokeWidth={Math.max(2.5, z * 0.11)}
          />
        ),
      )}
    </g>
  );
}

/** 跟著播放亮目前的拍子與刷法那一格（data-on），不重畫 */
export function useBeatMarks(
  bus: FrameBus,
  root: RefObject<HTMLElement | null>,
  { beatsPerBar, pattern, countInTotal }: { beatsPerBar: number; pattern: StrumPattern; countInTotal: number },
) {
  const last = useRef('');
  useLayoutEffect(() => {
    last.current = '';
  });
  useFrame(bus, (f) => {
    const inBar = f.countIn !== null ? Math.max(0, countInTotal - f.countIn) % beatsPerBar : ((f.beat % beatsPerBar) + beatsPerBar) % beatsPerBar;
    const on = Math.floor(inBar + 1e-6);
    const step = f.countIn !== null ? -1 : strumStepAt(pattern, f.beat, beatsPerBar);
    const key = `${on}:${step}`;
    if (key === last.current || !root.current) return;
    last.current = key;
    root.current.querySelectorAll('.cp-beat').forEach((n) => n.toggleAttribute('data-on', Number(n.getAttribute('data-b')) === on));
    root.current.querySelectorAll('.cp-stroke').forEach((n) => n.toggleAttribute('data-on', Number(n.getAttribute('data-s')) === step));
  });
}

export interface StageProps {
  bus: FrameBus;
  instrument: ShapeInstrument;
  sheet: ChordSheet;
  events: ChordEvent[];
  index: number;
  /** 整數拍（倒數用） */
  beat: number;
  countIn: number | null;
  countInTotal: number;
  beatsPerBar: number;
  pattern: StrumPattern;
  loop: Loop | null;
  easy: boolean;
  verdict: LastVerdict | null;
}

export function BigStage(props: StageProps) {
  const { bus, instrument, sheet, events, index, beat, countIn, countInTotal, beatsPerBar, pattern, loop, easy, verdict } = props;
  const t = useMessages(bigStageMessages);
  const words = useMessages(musicMessages).judgement;
  const root = useRef<HTMLDivElement>(null);
  const wash = useRef<HTMLDivElement>(null);
  const now = useRef<SVGGElement>(null);
  const { w: W, h: H } = useSize(root);
  const sans = useMeasure(root);
  const serif = useMeasure(root, SERIF);

  const cur = events[index] ?? null;
  const guitar = instrument === 'guitar';
  const run = useMemo(() => (guitar ? chordRun : eventRun)(events, index, loop), [guitar, events, index, loop]);
  const next = run.next !== null ? events[run.next] : null;
  const shape = cur ? chordShape(cur.chord, instrument, { easy }) : null;
  const nextShape = next ? chordShape(next.chord, instrument, { easy }) : null;
  const counting = countIn !== null;
  const left = Math.max(1, Math.ceil(run.to - beat - 1e-6));

  // 換和弦：邊界走到底以後很快退回起點，新的字浮上來
  const turned = useRef(-1e9);
  const shown = useRef<string | null>(null);
  const id = `${run.from}:${run.to}:${cur?.chord}`;
  const L = useMemo(() => (W && H ? (guitar ? { g: guitarLayout(W, H, !!shape, !!nextShape) } : { u: ukuleleLayout(W, H) }) : null), [W, H, guitar, !!shape, !!nextShape]);
  const edge = L ? (L.g ? L.g.edge : L.u!.edge) : 0;

  useLayoutEffect(() => {
    const first = shown.current === null;
    if (shown.current === id) return;
    shown.current = id;
    if (first || !bus.last.moving || reducedMotion()) return;
    turned.current = performance.now();
    now.current?.animate([{ opacity: 0.25, transform: guitar ? 'translateX(24px)' : 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'ease-out' });
  }, [id, bus, guitar]);

  useBeatMarks(bus, root, { beatsPerBar, pattern, countInTotal });
  useFrame(bus, (f) => {
    const el = wash.current;
    if (!el || !L) return;
    const b = reducedMotion() ? Math.floor(f.beat + 1e-6) : f.beat;
    const p = f.countIn !== null || run.next === null ? 0 : runProgress(run, b);
    const back = f.moving ? 1 - (1 - Math.min(1, (performance.now() - turned.current) / 260)) ** 3 : 1;
    // 後面不換了：整面都是紙（直的吉他、烏克麗麗下面那一條另外畫）
    const at = run.next === null && f.countIn === null ? (guitar ? W + 12 : edge) : edge * (1 - p) * back;
    el.style.transform = guitar ? `translate3d(${at}px,0,0)` : `translate3d(0,${at}px,0)`;
  });

  let body: ReactNode = null;
  let plate: Box | null = null;
  const count = (box: Box, label: Box) => (
    <>
      <Block text={t.startsIn(countIn!)} box={label} measure={sans} max={40} middle className="cp-blue" testId="cp-countdown" />
      <Block text={String(countIn)} box={box} measure={sans} middle className="cp-countin" testId="cp-countin" />
    </>
  );
  const nextWord = next && next.chord === cur?.chord ? t.sameChord(next.chord) : t.changesIn(left);

  if (L?.g && cur) {
    const g = L.g;
    plate = g.verdict;
    const max = W < 600 ? 30 : 72;
    body = (
      <>
        {g.tall && (
          <>
            <rect className="cp-next-field" x={0} y={g.next.y} width={W} height={g.next.h} />
            <path className="cp-edge-line" d={pencilEdge(W, false)} transform={`translate(0 ${g.next.y})`} />
          </>
        )}
        <g ref={now} data-testid="cp-now">
          <Block text={cur.chord} box={g.name} measure={sans} testId="cp-current" />
          {shape ? <NeckG shape={shape} name={cur.chord} {...g.neck} /> : null}
        </g>
        <Beats box={g.beats} beatsPerBar={beatsPerBar} pattern={pattern} />
        {counting ? (
          g.tall ? count({ ...g.nextName, w: g.next.w - g.nextName.x - g.name.x }, g.nextLabel) : count({ ...g.nextName, w: g.next.w * 0.8 }, g.nextLabel)
        ) : next ? (
          <>
            <Block text={nextWord} box={g.nextLabel} measure={sans} max={max} middle className="cp-blue" testId="cp-countdown" />
            <Block text={next.chord} box={g.nextName} measure={sans} middle={g.tall} align={g.tall ? 'end' : 'start'} testId="cp-next" />
            {nextShape && <NeckG shape={nextShape} name={next.chord} {...g.nextNeck} />}
          </>
        ) : (
          <Block text={t.toTheEnd} box={{ ...g.nextLabel, w: g.tall ? g.next.w * 0.6 : g.nextLabel.w }} measure={sans} max={max} middle className="cp-blue" testId="cp-countdown" />
        )}
      </>
    );
  } else if (L?.u && cur) {
    const u = L.u;
    plate = u.verdict;
    const word = lyricOf(sheet, cur);
    const nextLyric = lyricOf(sheet, next);
    body = (
      <>
        <g ref={now} data-testid="cp-now">
          {word ? (
            <>
              <Block text={word} box={u.glyph} measure={serif} serif testId="cp-lyric" />
              <Block text={cur.chord} box={u.dockName} measure={sans} testId="cp-current" />
            </>
          ) : (
            <Block text={cur.chord} box={u.glyph} measure={sans} testId="cp-current" />
          )}
          {shape && <NeckG shape={shape} name={cur.chord} {...(word ? u.dockNeck : { ...u.dockNeck, y: u.dockName.y })} />}
        </g>
        <Beats box={u.beats} beatsPerBar={beatsPerBar} pattern={pattern} />
        {counting ? (
          count({ x: u.dockName.x, y: u.next.y + u.next.h * 0.14, w: u.dockName.w, h: u.next.h * 0.72 }, { x: u.glyph.x, y: u.next.y, w: u.glyph.w, h: u.next.h })
        ) : next ? (
          <>
            <Block text={nextLyric || next.chord} box={u.nextLyric} measure={nextLyric ? serif : sans} serif={!!nextLyric} middle testId="cp-next-lyric" />
            <Block text={nextWord} box={u.nextLabel} measure={sans} max={34} middle align={W < 600 ? 'start' : 'end'} className="cp-blue" testId="cp-countdown" />
            <Block text={next.chord} box={u.nextName} measure={sans} middle align={W < 600 ? 'end' : 'start'} testId="cp-next" />
            {nextShape && <NeckG shape={nextShape} name={next.chord} {...u.nextNeck} />}
          </>
        ) : (
          <Block text={t.lastChord} box={{ x: u.glyph.x, y: u.next.y, w: W - 2 * u.glyph.x, h: u.next.h }} measure={sans} max={34} middle className="cp-blue" testId="cp-countdown" />
        )}
      </>
    );
  }

  // 判定的字有多寬（em）：每種語言的字長不同；形狀約 1.1，有毫秒數時再加 1
  const verdictEm = verdict ? sans(words[verdict.verdict]) + (verdict.deltaMs === null ? 1.1 : 2.1) : 1;

  return (
    <div className="cp-big" ref={root} data-testid="cp-big" data-instrument={instrument} role="group" aria-label={t.nowAndNext}>
      <div className={`cp-wash${guitar ? '' : ' is-up'}`} ref={wash} data-testid="cp-wash">
        {W > 0 && (
          <svg width={guitar ? 8 : W} height={guitar ? H : 8} aria-hidden="true">
            <path className="cp-edge-line" d={pencilEdge(guitar ? H : W, guitar)} />
          </svg>
        )}
      </div>
      {W > 0 && (
        <svg className="cp-ink" width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          {body}
        </svg>
      )}
      {verdict && !counting && plate && (
        <div className="cp-plate" style={{ left: plate.x, top: plate.y, width: plate.w, height: plate.h, justifyContent: 'end', fontSize: Math.min(plate.h * 0.62, plate.w / verdictEm) }}>
          <TimingBadge last={verdict} />
        </div>
      )}
    </div>
  );
}
