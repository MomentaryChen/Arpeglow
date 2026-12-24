import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import type { Note } from './engine';
import type { Practice } from '@arpeglow/midi-core/practice';
import type { PedalSpan } from '@arpeglow/midi-core/recording';
import { dynamicsOfTake, type DynamicsDetail } from '@arpeglow/midi-core/dynamics';
import { compareTake, stepNear, type Comparison, type CompareVerdict, type Take } from '@arpeglow/midi-core/takeCompare';
import { useMessages } from '../i18n';
import { useTheme } from '../theme';
import { DynamicsSummary } from './DynamicsSummary';
import { takeCompareMessages } from './takeCompare.messages';

/** 對照圖的每秒寬度（px） */
const PX_PER_SEC = 120;
const KEYS_W = 34;
/** 一個音高一列的高度範圍（px）：音域窄就高一點 */
const ROW_MIN = 5;
const ROW_MAX = 12;
const NOTES_H = 240;
/** 下面兩條踏板（原曲、你的）各多高 */
const PEDAL_ROW = 12;
const PEDAL_GAP = 4;
/** 最下面的力度（接上的琴有送力度時才有） */
const DYN_ROW = 48;

/** 判定的顏色：跟節奏模式的小圓點一致（準綠、早藍、晚橘、漏紅），多彈是洋紅，不判是灰 */
export const VERDICT_COLOR: Record<CompareVerdict, string> = {
  onTime: '#22c55e',
  hit: '#22c55e',
  early: '#3b82f6',
  late: '#f59e0b',
  missed: '#ef4444',
  extra: '#d946ef',
  other: '#94a3b8',
};

const PALETTE = {
  dark: { bg: '#12141a', octave: '#262b36', step: 'rgba(255,255,255,0.06)', label: '#8d95a8', pedalSong: '#8d95a8', pedalYou: '#f59e0b', right: '#a99bff', left: '#38a0f5', spot: 'rgba(255,255,255,0.1)' },
  light: { bg: '#ffffff', octave: '#d5d9e4', step: 'rgba(23,26,35,0.06)', label: '#5e6678', pedalSong: '#8a91a3', pedalYou: '#d97706', right: '#5b4bc4', left: '#0a74cc', spot: 'rgba(23,26,35,0.09)' },
};

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const noteName = (p: number) => `${NAMES[p % 12]}${Math.floor(p / 12) - 1}`;

/** 只留跟 [from, to] 重疊的區間 */
function spansIn(spans: readonly PedalSpan[] | null | undefined, from: number, to: number): PedalSpan[] {
  return (spans ?? []).filter((s) => s.to > from && s.from < to);
}

/** 踏板狀態的小標記：接了琴時放在跟彈列，踩下時亮起來 */
export function PedalIndicator({ down }: { down: boolean }) {
  const t = useMessages(takeCompareMessages);
  return (
    <span className={`pedal-indicator small${down ? ' on' : ''}`} title={t.pedalTitle} data-down={down ? '1' : '0'}>
      {t.pedal(down)}
    </span>
  );
}

/**
 * 練完的「看對照」：按下才把這一輪彈的音跟原曲對在一起（只在記憶體，不存、不上傳）。
 * 開著時換了一輪（再練一次、點錯的地方）就收起來。
 * dynamics 有給就在上面加力度回饋（dynamics.ts）：練完才算一次，彈的時候不做任何事。
 */
export function TakeCompare({
  practice,
  sessionId,
  take,
  notes,
  songPedal,
  onSpot,
  dynamics,
}: {
  practice: Practice;
  sessionId: string;
  /** 這一輪彈的音；按下按鈕時才讀 */
  take: () => Take;
  /** 練習用的整首音符（跟建 steps 的同一份） */
  notes: Note[];
  /** 曲子的延音踏板區間 */
  songPedal?: readonly PedalSpan[] | null;
  /** 點對照圖：把 A–B 設在那一組並跳過去 */
  onSpot: (at: number) => void;
  /** 力度回饋；關掉就不給。bars：每一小節的開始與曲子的結尾；guessed：檔案的力度是轉譜估的；onBars：循環那幾小節 */
  dynamics?: { bars: readonly number[]; guessed: boolean; onBars: (range: { start: number; end: number }) => void };
}) {
  const t = useMessages(takeCompareMessages);
  const bars = dynamics?.bars;
  const guessed = dynamics?.guessed;
  const report = useMemo(
    () => (bars ? dynamicsOfTake(practice, notes, take(), { bars, guessed }) : null),
    // take 每次重畫都是新的函式，讀的是 sessionId 這一輪；練完就不會再變
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [practice, sessionId, notes, bars, guessed],
  );
  const [shown, setShown] = useState<{ session: string; c: Comparison } | null>(null);
  const open = shown !== null && shown.session === sessionId ? shown.c : null;
  return (
    <div className="take-compare">
      {dynamics && report && <DynamicsSummary report={report} guessed={dynamics.guessed} onBars={dynamics.onBars} />}
      <button
        type="button"
        className="btn"
        aria-expanded={open !== null}
        onClick={() => setShown(open ? null : { session: sessionId, c: compareTake(practice, notes, take()) })}
      >
        {open ? t.hide : t.show}
      </button>
      {open && <CompareView c={open} songPedal={songPedal} onSpot={onSpot} dyn={report?.kind === 'ok' ? report : null} />}
    </div>
  );
}

function Legend({ c, songPedal, userPedal }: { c: Comparison; songPedal: number; userPedal: number }) {
  const t = useMessages(takeCompareMessages);
  const e = c.expectedCounts;
  const item = (v: keyof typeof t.legend, n: number, hollow = false) => (
    <li key={v}>
      <span className={`take-swatch${hollow ? ' hollow' : ''}`} style={hollow ? { borderColor: VERDICT_COLOR[v] } : { background: VERDICT_COLOR[v] }} />
      {t.legend[v](n)}
    </li>
  );
  return (
    <ul className="take-legend small">
      {c.mode === 'rhythm'
        ? [item('onTime', e.onTime), item('early', e.early), item('late', e.late), item('missed', e.missed, true)]
        : [item('hit', e.hit)]}
      {item('extra', c.playedCounts.extra)}
      {(songPedal > 0 || userPedal > 0) && (
        <li>{t.pedalCounts(songPedal, userPedal)}</li>
      )}
    </ul>
  );
}

function CompareView({ c, songPedal, onSpot, dyn }: { c: Comparison; songPedal?: readonly PedalSpan[] | null; onSpot: (at: number) => void; dyn: DynamicsDetail | null }) {
  const t = useMessages(takeCompareMessages);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [scrollX, setScrollX] = useState(0);
  const [viewW, setViewW] = useState(640);
  const theme = useTheme();
  const song = useMemo(() => spansIn(songPedal, c.from, c.to), [songPedal, c]);

  let lo = 127;
  let hi = 0;
  for (const n of c.expected) (lo = Math.min(lo, n.pitch)), (hi = Math.max(hi, n.pitch));
  for (const n of c.played) (lo = Math.min(lo, n.pitch)), (hi = Math.max(hi, n.pitch));
  if (lo > hi) (lo = 60), (hi = 72);
  lo = Math.max(0, lo - 2);
  hi = Math.min(127, hi + 2);
  const rowH = Math.max(ROW_MIN, Math.min(ROW_MAX, NOTES_H / (hi - lo + 1)));
  const notesH = rowH * (hi - lo + 1);
  const yDyn = notesH + PEDAL_GAP + PEDAL_ROW * 2 + 2;
  const height = yDyn + (dyn ? DYN_ROW : 0);
  const contentW = Math.max(viewW, KEYS_W + (c.to - c.from) * PX_PER_SEC);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.round(viewW * dpr);
    cv.height = Math.round(height * dpr);
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const p = PALETTE[theme];
    g.fillStyle = p.bg;
    g.fillRect(0, 0, viewW, height);
    const t0 = c.from + scrollX / PX_PER_SEC;
    const t1 = t0 + viewW / PX_PER_SEC;
    const xOf = (t: number) => KEYS_W + (t - t0) * PX_PER_SEC;
    const yOf = (pitch: number) => (hi - pitch) * rowH;

    // 八度線（每個 C 的下緣）
    g.fillStyle = p.octave;
    for (let pitch = lo; pitch <= hi; pitch++) if (pitch % 12 === 0) g.fillRect(KEYS_W, Math.round(yOf(pitch) + rowH), viewW, 1);
    // 每一組的直線
    g.fillStyle = p.step;
    for (const s of c.steps) if (s.time >= t0 && s.time <= t1) g.fillRect(Math.round(xOf(s.time)), 0, 1, notesH);

    // 原曲：寬的半透明條加外框；漏彈只畫虛線框
    for (const n of c.expected) {
      if (n.start > t1 || n.start + n.duration < t0) continue;
      const x = xOf(n.start);
      const w = Math.max(3, n.duration * PX_PER_SEC);
      const y = yOf(n.pitch) + 0.5;
      const h = rowH - 1;
      const col = VERDICT_COLOR[n.verdict];
      if (n.verdict !== 'missed') {
        g.globalAlpha = 0.25;
        g.fillStyle = col;
        g.fillRect(x, y, w, h);
      }
      g.globalAlpha = 1;
      g.strokeStyle = col;
      g.lineWidth = 1;
      g.setLineDash(n.verdict === 'missed' ? [3, 2] : []);
      g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
    g.setLineDash([]);
    // 你彈的：疊在中間的細實心條
    for (const n of c.played) {
      if (n.start > t1 || n.start + n.duration < t0) continue;
      const x = xOf(n.start);
      const w = Math.max(3, n.duration * PX_PER_SEC);
      const h = Math.max(2, rowH * 0.5);
      g.fillStyle = VERDICT_COLOR[n.verdict];
      g.fillRect(x, yOf(n.pitch) + (rowH - h) / 2, w, h);
    }

    // 踏板：原曲一條、你的一條
    const pedalRow = (spans: readonly PedalSpan[], y: number, color: string) => {
      g.fillStyle = color;
      g.globalAlpha = 0.75;
      for (const s of spans) {
        if (s.from > t1 || s.to < t0) continue;
        const x = xOf(Math.max(s.from, t0 - 1));
        g.fillRect(x, y, Math.max(2, xOf(Math.min(s.to, t1 + 1)) - x), PEDAL_ROW - 2);
      }
      g.globalAlpha = 1;
    };
    const yPedal = notesH + PEDAL_GAP;
    g.fillStyle = p.octave;
    g.fillRect(KEYS_W, notesH + 1, viewW, 1);
    pedalRow(song, yPedal, p.pedalSong);
    pedalRow(c.pedal, yPedal + PEDAL_ROW, p.pedalYou);

    // 力度：每個音一根，越高越大聲；原曲有寫強弱時加一條短橫線。特別的小節鋪底色
    if (dyn) {
      const h = DYN_ROW - 6;
      const yOfV = (v: number) => height - 1 - (v / 127) * h;
      g.fillStyle = p.octave;
      g.fillRect(KEYS_W, yDyn, viewW, 1);
      g.fillStyle = p.spot;
      for (const s of dyn.spots) if (s.start < t1 && s.end > t0) g.fillRect(xOf(s.start), yDyn + 1, (s.end - s.start) * PX_PER_SEC, DYN_ROW - 1);
      for (const n of dyn.notes) {
        if (n.time > t1 || n.time < t0 - 0.2) continue;
        // 兩手同時彈：左手往右錯開，兩根都看得到
        const x = Math.round(xOf(n.time)) + (n.hand === 'left' ? 5 : 0);
        g.fillStyle = p[n.hand];
        g.fillRect(x, yOfV(n.velocity), 3, height - 1 - yOfV(n.velocity));
        if (dyn.compared) {
          g.fillStyle = p.label;
          g.fillRect(x - 2, yOfV(n.score), 7, 2);
        }
      }
    }

    // 左邊的音名欄（蓋在最上面，捲動時不動）
    g.fillStyle = p.bg;
    g.fillRect(0, 0, KEYS_W, height);
    g.fillStyle = p.label;
    g.font = '10px system-ui';
    g.textBaseline = 'middle';
    for (let pitch = lo; pitch <= hi; pitch++) if (pitch % 12 === 0) g.fillText(noteName(pitch), 3, yOf(pitch) + rowH / 2);
    g.fillText(t.rowSong, 3, yPedal + PEDAL_ROW / 2 - 1);
    g.fillText(t.rowYou, 3, yPedal + PEDAL_ROW * 1.5 - 1);
    if (dyn) g.fillText(t.rowDynamics, 3, yDyn + DYN_ROW / 2);
  }, [t, c, song, dyn, scrollX, viewW, theme, lo, hi, rowH, notesH, yDyn, height]);

  function onClick(e: ReactMouseEvent<HTMLDivElement>) {
    const el = scrollRef.current;
    if (!el) return;
    const x = e.clientX - el.getBoundingClientRect().left;
    if (x < KEYS_W) return;
    const t = c.from + (scrollX + x - KEYS_W) / PX_PER_SEC;
    const s = stepNear(c.steps, t);
    if (s) onSpot(s.waitAt);
  }

  const { onTime, early, late, missed } = c.expectedCounts;
  const counts = { expected: c.expected.length, onTime, early, late, missed, extra: c.playedCounts.extra };
  return (
    <div
      className="take-view"
      data-expected={c.expected.length}
      data-played={c.played.length}
      data-missed={c.expectedCounts.missed}
      data-extra={c.playedCounts.extra}
      data-song-pedal={song.length}
      data-user-pedal={c.pedal.length}
      data-dynamics={dyn ? dyn.notes.length : 0}
    >
      <p className="small muted take-hint">{t.hint(c.mode === 'rhythm', dyn !== null, !!dyn?.compared)}</p>
      <Legend c={c} songPedal={song.length} userPedal={c.pedal.length} />
      <div className="take-scroll" ref={scrollRef} onScroll={(e) => setScrollX(e.currentTarget.scrollLeft)} onClick={onClick}>
        <div style={{ width: contentW, height }}>
          <canvas ref={canvasRef} role="img" aria-label={c.mode === 'rhythm' ? t.chartRhythm(counts) : t.chartWait(counts)} style={{ width: viewW, height }} />
        </div>
      </div>
    </div>
  );
}
