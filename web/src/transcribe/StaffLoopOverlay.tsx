/**
 * 在譜上拖一段就循環那幾小節（只有整頁練習給了 onLoop 才用）。
 * - 一根手指或滑鼠左右拖：選從按下的小節到現在指著的小節；拖到邊緣譜會捲。點一下還是跳到那裡。
 * - 兩根手指左右滑、滾輪：往前往後看譜（一根手指拿來選了）。
 * - 選到哪只記「第幾小節」，播放讓譜往左流時，選的範圍跟著譜走。拖的時候只動一層 div，不重畫音符。
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject, type WheelEvent } from 'react';
import { PianoIcon } from './PianoIcons';
import { barIndexAt, dragEdge, edgeScrollSpeed, moveEdge, rangeToSpan, spanBetween, spanToRange, type BarSpan, type LoopEdge, type LoopRange } from './staffLoop';
import { useMessages } from '../i18n';
import { staffViewMessages } from './staffView.messages';
import './staffLoop.css';

/** 移動超過這麼多（畫面上的 px）才算拖，不然是點一下。手指比滑鼠晃得多 */
const SLOP = { mouse: 5, touch: 12 };
/** 「取消循環」連字的寬度，和它離把手的距離（畫面上的 px） */
const CLEAR_W = 104;
const CLEAR_GAP = 26;

export interface LoopGeometry {
  /** 每條小節線的時間（barBounds） */
  bounds: number[];
  /** 譜號區的寬度、可視寬度（譜自己的 px，沒算外層的 zoom） */
  clefW: number;
  viewW: number;
  /** 時間 0 在捲動內容裡的 x */
  origin: number;
  pxPerSec: number;
  /** 小節線畫在第一拍前面這麼多 */
  barGap: number;
  /** 最後那條小節線的時間：譜把最後一小節畫滿，可以比曲子結尾晚 */
  endSec: number;
  position: number;
}

interface Drag {
  id: number;
  touch: boolean;
  startX: number;
  x: number;
  moved: boolean;
  /** null = 選新的範圍；a、b = 拖循環的一頭 */
  edge: LoopEdge | null;
  anchor: number;
  /** 拖一頭之前的範圍 */
  from: BarSpan;
  /** 按下的地方離那一頭的線多遠（譜自己的 px） */
  offset: number;
  span: BarSpan | null;
  raf: number;
  last: number;
  /** 自己記捲到哪：scrollLeft 會被取整 */
  scroll: number | null;
}

interface Options {
  scrollRef: RefObject<HTMLDivElement | null>;
  geometry: LoopGeometry;
  loop: LoopRange | null;
  onLoop?: (range: LoopRange | null) => void;
  /** 開始拖（把懸停線收掉） */
  onDragStart: () => void;
  /** 選好的範圍不包含播放線：外層會跳過去，譜平滑地捲 */
  onWillSeek: () => void;
}

const xOfEdge = (g: LoopGeometry, sec: number) => g.origin + (sec >= g.bounds[g.bounds.length - 1] - 1e-3 ? g.endSec : sec) * g.pxPerSec - g.barGap;

export function useStaffLoop({ scrollRef, geometry, loop, onLoop, onDragStart, onWillSeek }: Options) {
  const enabled = !!onLoop && geometry.bounds.length > 1;
  const [preview, setPreview] = useState<BarSpan | null>(null);
  const drag = useRef<Drag | null>(null);
  /** 拖到邊緣自己捲譜之後，播放先不要把譜拉回去（放開才跟上） */
  const holding = useRef(false);
  /** 拖完那一下的 click 不是點譜面 */
  const skipClick = useRef(false);
  const touches = useRef(new Map<number, number>());
  const panning = useRef(false);
  const latest = useRef({ geometry, loop, onLoop, onDragStart, onWillSeek });
  latest.current = { geometry, loop, onLoop, onDragStart, onWillSeek };

  /** 畫面上的 x → 捲動內容裡的 x。外層用 CSS zoom 放大，畫面上的 px 要換回譜自己的 px */
  function measure(clientX: number) {
    const el = scrollRef.current!;
    const r = el.getBoundingClientRect();
    const zoom = el.offsetWidth > 0 && r.width > 0 ? r.width / el.offsetWidth : 1;
    return { el, r, zoom, content: el.scrollLeft + (clientX - r.left) / zoom };
  }

  function update(d: Drag) {
    const g = latest.current.geometry;
    const sec = (measure(d.x).content - d.offset - g.origin + g.barGap) / g.pxPerSec;
    const next = d.edge ? dragEdge(g.bounds, d.from, d.edge, sec) : spanBetween(d.anchor, barIndexAt(g.bounds, sec));
    if (d.span && next.first === d.span.first && next.last === d.span.last) return;
    d.span = next;
    setPreview(next);
  }

  function tick(now: number) {
    const d = drag.current;
    if (!d) return;
    const g = latest.current.geometry;
    const { el, r, zoom } = measure(d.x);
    const dt = d.last ? Math.min(0.05, (now - d.last) / 1000) : 0;
    d.last = now;
    const speed = edgeScrollSpeed(d.x, d.startX, r.left + g.clefW * zoom, r.right);
    if (speed) {
      holding.current = true;
      const from = d.scroll ?? el.scrollLeft;
      // 捲到最後一條小節線進到畫面裡就停，不要捲到一片空白
      const max = Math.max(from, xOfEdge(g, g.bounds[g.bounds.length - 1]) - g.viewW + 24 / zoom);
      d.scroll = Math.max(0, Math.min(max, from + speed * g.viewW * dt));
      el.scrollLeft = d.scroll;
    } else d.scroll = null;
    // 播放也會讓譜在手指底下移動，所以每格都重算指著哪一小節
    update(d);
    d.raf = requestAnimationFrame(tick);
  }

  /** 拖的時候按 Esc：不選。在 capture 階段攔下來，練習頁才不會也跟著結束練習 */
  const onEscape = useRef((e: globalThis.KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    stopRef.current(false);
  });

  function stop(commit: boolean) {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    cancelAnimationFrame(d.raf);
    window.removeEventListener('keydown', onEscape.current, true);
    const el = scrollRef.current;
    if (!d.moved) return;
    skipClick.current = true;
    if (commit) update(d);
    setPreview(null);
    const { geometry: g } = latest.current;
    if (holding.current) {
      holding.current = false;
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      el?.scrollTo({ left: g.position * g.pxPerSec, behavior: calm ? 'auto' : 'smooth' });
    }
    if (commit && d.span) send(spanToRange(g.bounds, d.span));
  }
  const stopRef = useRef(stop);
  stopRef.current = stop;

  function send(range: LoopRange) {
    const { geometry: g, onLoop: cb, onWillSeek: willSeek } = latest.current;
    if (g.position < range.a || g.position >= range.b) willSeek();
    cb?.(range);
  }

  // 換了曲子、拍子，或離開練習：拖到一半的不算
  useEffect(() => () => stopRef.current(false), [geometry.bounds, enabled]);

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    skipClick.current = false;
    const target = e.target as Element;
    const touch = e.pointerType === 'touch';
    if (touch) {
      // 第一根手指按下時清掉沒收到放開的（例如系統手勢搶走了）
      if (e.isPrimary) {
        touches.current.clear();
        panning.current = false;
      }
      touches.current.set(e.pointerId, e.clientX);
      if (touches.current.size > 1) {
        // 第二根手指：改成左右捲譜，選到一半的不算
        stop(false);
        panning.current = true;
        skipClick.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
    }
    if (drag.current || e.button !== 0 || target.closest('.staff-loop-clear')) return;
    const g = latest.current.geometry;
    const { r, zoom, content } = measure(e.clientX);
    const edge = (target.closest('[data-loop-edge]')?.getAttribute('data-loop-edge') ?? null) as LoopEdge | null;
    // 譜號區不能開始拖（點了也不跳，和 targetAt 一樣）
    if (!edge && (e.clientX - r.left) / zoom < g.clefW) return;
    const cur = latest.current.loop;
    const anchor = barIndexAt(g.bounds, (content - g.origin + g.barGap) / g.pxPerSec);
    if (edge) skipClick.current = true;
    drag.current = {
      id: e.pointerId,
      touch,
      startX: e.clientX,
      x: e.clientX,
      moved: false,
      edge: cur ? edge : null,
      anchor,
      from: cur ? rangeToSpan(g.bounds, cur) : spanBetween(anchor, anchor),
      offset: edge && cur ? content - xOfEdge(g, cur[edge]) : 0,
      span: null,
      raf: 0,
      last: 0,
      scroll: null,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'touch' && touches.current.has(e.pointerId)) {
      const dx = e.clientX - touches.current.get(e.pointerId)!;
      touches.current.set(e.pointerId, e.clientX);
      if (panning.current && touches.current.size > 1) {
        const { el, zoom } = measure(e.clientX);
        el.scrollLeft -= dx / zoom / touches.current.size;
        return;
      }
    }
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    d.x = e.clientX;
    if (d.moved || Math.abs(d.x - d.startX) < (d.touch ? SLOP.touch : SLOP.mouse)) return;
    d.moved = true;
    latest.current.onDragStart();
    window.addEventListener('keydown', onEscape.current, true);
    update(d);
    d.raf = requestAnimationFrame(tick);
  }

  function lift(e: PointerEvent<HTMLDivElement>, commit: boolean) {
    touches.current.delete(e.pointerId);
    if (!touches.current.size) panning.current = false;
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (commit) d.x = e.clientX;
    stop(commit);
  }

  /** 滾輪上下也能左右看譜；左右的滾動瀏覽器自己會捲 */
  function onWheel(e: WheelEvent<HTMLDivElement>) {
    if (e.ctrlKey || e.shiftKey || drag.current || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    const { el, zoom } = measure(0);
    el.scrollLeft += (e.deltaY * (e.deltaMode === 1 ? 32 : 1)) / zoom;
  }

  const handlers = {
    onPointerDown,
    onPointerMove,
    onPointerUp: (e: PointerEvent<HTMLDivElement>) => lift(e, true),
    onPointerCancel: (e: PointerEvent<HTMLDivElement>) => lift(e, false),
    onLostPointerCapture: (e: PointerEvent<HTMLDivElement>) => lift(e, false),
    onWheel,
    // 手指長按的選單；滑鼠右鍵照常
    onContextMenu: (e: MouseEvent<HTMLDivElement>) => {
      if (drag.current || touches.current.size) e.preventDefault();
    },
  };

  /** 方向鍵移一頭之後，那一頭跑出畫面就捲過去 */
  const reveal = useRef<LoopEdge | null>(null);
  useEffect(() => {
    const edge = reveal.current;
    reveal.current = null;
    const el = scrollRef.current;
    if (!edge || !loop || !el) return;
    const g = latest.current.geometry;
    const x = xOfEdge(g, loop[edge]) - el.scrollLeft;
    if (x < g.clefW || x > g.viewW) el.scrollLeft += x - (g.clefW + g.viewW) / 2;
  }, [loop, scrollRef]);

  function onHandleKey(e: KeyboardEvent, edge: LoopEdge) {
    if (!loop || !onLoop) return;
    const { bounds } = geometry;
    const cur = rangeToSpan(bounds, loop);
    const at = edge === 'a' ? cur.first : cur.last;
    const to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: bounds.length - 2 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    const next = spanToRange(bounds, moveEdge(bounds, cur, edge, to));
    if (next.a === loop.a && next.b === loop.b) return;
    reveal.current = edge;
    send(next);
  }

  const range = preview ? spanToRange(geometry.bounds, preview) : loop;
  return {
    enabled,
    preview,
    handlers,
    onHandleKey,
    /** 現在是拖或兩指捲譜（不要顯示懸停線） */
    busy: () => !!drag.current?.moved || panning.current,
    holding,
    /** 這一次 click 是不是拖完、碰把手帶出來的 */
    takeClick: () => {
      const skip = skipClick.current;
      skipClick.current = false;
      return skip;
    },
    /** 要畫的範圍（拖到一半時是預覽） */
    range: enabled ? range : null,
    clear: () => onLoop?.(null),
  };
}
export type StaffLoopState = ReturnType<typeof useStaffLoop>;

/** 畫面上 1px 是譜自己的幾 px（外層 CSS zoom 的倒數）。zoom 一變，可視寬度也會變，所以跟著 viewW 重量就好 */
export function useScreenUnit(ref: RefObject<HTMLDivElement | null>, on: boolean, viewW: number): number {
  const [unit, setUnit] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!on || !el || !el.offsetWidth) return;
    const w = el.getBoundingClientRect().width;
    if (w > 0) setUnit(el.offsetWidth / w);
  }, [ref, on, viewW]);
  return unit;
}

/** 循環的底色和頭尾的線：在音符後面。底色會蓋掉最底下的五線，所以自己再畫一次 */
export function LoopBand({ state, geometry: g, top, height, lineYs, lineColor, unit }: { state: StaffLoopState; geometry: LoopGeometry; top: number; height: number; lineYs: number[]; lineColor: string; unit: number }) {
  if (!state.range) return null;
  const x1 = xOfEdge(g, state.range.a);
  return (
    <div className="staff-loop-band" aria-hidden style={{ left: x1, width: Math.max(0, xOfEdge(g, state.range.b) - x1), top, height, ['--u' as string]: `${unit}px` }}>
      {lineYs.map((y) => (
        <i key={y} style={{ top: y - top, background: lineColor }} />
      ))}
    </div>
  );
}

/** 兩頭的把手和「取消循環」：在音符前面。把手放在兩行譜中間，取消放在循環開頭的左邊（譜捲過去時停在譜號旁邊），都不擋還沒彈的音 */
export function LoopControls({ state, geometry: g, midY, unit }: { state: StaffLoopState; geometry: LoopGeometry; midY: number; unit: number }) {
  const t = useMessages(staffViewMessages);
  const { range, preview } = state;
  if (!range) return null;
  const span = preview ?? rangeToSpan(g.bounds, range);
  const x1 = xOfEdge(g, range.a);
  const x2 = xOfEdge(g, range.b);
  const vars = { ['--u' as string]: `${unit}px` };
  // 譜號和播放線中間放得下字才寫字，窄的螢幕只留 ✕
  const wide = (g.origin - g.barGap - g.clefW) / unit >= CLEAR_W + CLEAR_GAP;
  const lead = ((wide || preview ? CLEAR_W : 44) + CLEAR_GAP) * unit;
  // 停在譜號旁邊時讓開譜號右邊那段淡出（18px，styles.css 的 .staff-clefs::after）；窄的螢幕沒地方讓
  const stick = g.clefW + (wide ? 18 : 0) + 4 * unit;
  const handle = (edge: LoopEdge) => {
    const bar = edge === 'a' ? span.first : span.last;
    return (
      <div
        key={edge}
        className="staff-loop-handle"
        data-loop-edge={edge}
        role="slider"
        tabIndex={0}
        aria-label={edge === 'a' ? t.loopStart : t.loopEnd}
        aria-orientation="horizontal"
        aria-valuemin={1}
        aria-valuemax={g.bounds.length - 1}
        aria-valuenow={bar + 1}
        aria-valuetext={t.bar(bar + 1)}
        style={{ ...vars, left: edge === 'a' ? x1 : x2, top: midY }}
        onKeyDown={(e) => state.onHandleKey(e, edge)}
      >
        <span />
      </div>
    );
  };
  return (
    <>
      {handle('a')}
      {handle('b')}
      <div className="staff-loop-tools" style={{ ...vars, left: x1 - lead, width: x2 - x1 + lead }}>
        {preview ? (
          <output style={{ left: stick }}>{t.bars(preview.first + 1, preview.last + 1)}</output>
        ) : (
          <button
            type="button"
            className="staff-loop-clear"
            aria-label={t.clearLoop}
            style={{ left: stick }}
            onClick={(e) => {
              e.stopPropagation();
              state.clear();
            }}
          >
            <PianoIcon name="close" size={18 * unit} />
            {wide && t.clearLoop}
          </button>
        )}
      </div>
    </>
  );
}
