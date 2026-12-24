import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Note } from './engine';
import { buildSteps, type Practice } from '@arpeglow/midi-core/practice'; // pragma: allowlist secret
import type { Section } from '@arpeglow/midi-core/sections'; // pragma: allowlist secret
import {
  arcPoint,
  currentSection,
  layoutTrail,
  newlyLit,
  practiceKey,
  practiceStates,
  sectionLabel,
  stepVerdict,
  type SlotState,
  type TrailLayout,
  type TrailSection,
} from '@arpeglow/midi-core/lightTrail'; // pragma: allowlist secret
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { getMessages, useMessages } from '../i18n';
import { useTheme, type Theme } from '../theme';
import { stagePalette, stageVars, type StagePalette } from '../instrumentPalette';
import { fingerSong, type FingeredSpot, type Fingering } from './instrumentNotes';
import { useStringOpen } from '../ukuleleStrings';
import { tabLaneMessages } from './tabLane.messages';
import { HIT_AT } from './tabLaneGame';
import './lightTrail.css';

/**
 * canvas 不吃 CSS 變數，深淺色各一組。顏色只代表手指（品牌圖示的四個音符色：青＝食指、藍＝中指、紫＝無名指、粉＝小指，
 * 空弦是空心圈）；彈中、漏掉只用亮度和實心／空心分，不用紅綠。
 * 淺色底上青色和淺灰的空心圈看不清楚，換深一階的同色系。
 * 正在彈的那段亮起來的弧、還沒彈的空位、那段的標題用樂器色（instrumentPalette），球本身不用。
 */
const PALETTE: Record<Theme, {
  fingers: [string, string, string, string, string];
  orbText: string;
  openText: string;
  /** 帶子的底色：空心圈裡面填這個，後面的虛線才不會穿過數字 */
  bg: string;
  arc: string;
  doneArc: string;
  missed: string;
  placeholder: string;
  text: string;
  muted: string;
  glow: number;
}> = {
  dark: {
    fingers: ['#d4d9e4', '#2ee4ff', '#6d92ff', '#b06cff', '#ff5d86'],
    orbText: '#0b0d12',
    openText: '#e7e9ef',
    bg: '#0b0d12',
    arc: '#3a4152',
    doneArc: 'rgba(231,233,239,0.55)',
    missed: '#4a5163',
    placeholder: '#3a4152',
    text: '#e7e9ef',
    muted: '#8d95a8',
    glow: 1,
  },
  light: {
    fingers: ['#5b6377', '#0891b2', '#4f6ef7', '#8b47e8', '#e11d63'],
    orbText: '#ffffff',
    openText: '#171a23',
    bg: '#f8f9fc',
    arc: '#c3c8d6',
    doneArc: 'rgba(23,26,35,0.42)',
    missed: '#8a91a3',
    placeholder: '#cfd4e0',
    text: '#171a23',
    muted: '#5b6377',
    glow: 0.45,
  },
};

const STORE_KEY = 'yt2midi.lightTrail';
/** 使用者關過光軌就記住（這個瀏覽器）；沒選過是開的 */
function loadShown(): boolean {
  try {
    return localStorage.getItem(STORE_KEY) !== '0';
  } catch {
    return true;
  }
}
function saveShown(on: boolean) {
  try {
    localStorage.setItem(STORE_KEY, on ? '1' : '0');
  } catch {
    /* 無痕模式或配額滿了：這次還是用記憶體裡的值 */
  }
}

/** 飛上去要多久（ms） */
const FLIGHT_MS = 700;
/** 飛的球從光軌帶下緣往下多少 px 開始（蓋在跑道上面一點，看起來是從判定區浮上來） */
const FLIGHT_DIP = 56;
const TAU = Math.PI * 2;
/** 比這窄：左邊不留標題的位置，正在彈的段多佔一點 */
const NARROW = 720;
/** 帶子比這矮：不寫段落標籤 */
const SLIM = 60;
const reduceMotion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const ease = (p: number) => 1 - Math.pow(1 - p, 3);

interface Props {
  instrument: 'guitar' | 'ukulele';
  /** 跟 TAB 捲軸同一份音符 */
  notes: Note[];
  /** 整首的指法（跟 TAB 捲軸同一份）。沒給就自己算 */
  fingering?: Fingering | null;
  /** 這首曲子的段落（循環練習那一份） */
  sections: readonly Section[];
  /** 播放位置（秒）：沒有練習時用來決定正在哪一段 */
  position: number;
  practice?: Practice | null;
  /** 被全譜蓋住看不到：不畫 */
  paused?: boolean;
  /**
   * 判定區在寬度的哪裡（0–1）：彈中的音從這裡飛上去。
   * 預設跟 TAB 捲軸的判定線同一個位置（tabLaneGame 的 HIT_AT）。
   */
  hitX?: number;
  /**
   * TAB 捲軸回報的判定線 x（px，從左緣算；兩邊一樣寬、左緣對齊）。有給就用這個，
   * 手機寬時判定線會被弦號欄推到 18% 右邊，用比例會差一截。
   */
  hitPx?: number | null;
  /** 正在彈：不放標題與開關，窄的畫面縮成細細一條（高度由 CSS 決定）；收起來時整條不顯示 */
  compact?: boolean;
}

/** 一組在光軌上畫成一顆球：手指決定顏色，數字是品數。和弦取最高的那個音（旋律通常在最上面） */
interface Orb {
  finger: number;
  fret: number;
}

interface Flight {
  step: number;
  t0: number;
}

/**
 * 「光軌」：TAB 捲軸上方的一條帶子。彈中的音從判定區浮上來，落在一條往右上升、會發光的虛線弧上
 * （品牌圖示那條弧），整首彈完就是這首歌自己的光軌；漏掉的音留一個暗的空位。
 * 弧照段落切開：彈完的段縮小、正在彈的段放大（球裡寫品數）、還沒到的段是淡淡的空位。
 *
 * 畫法：一張 canvas 畫帶子（只在狀態變了才重畫），另一張蓋在上面（往下伸進跑道一點）只畫飛行中的球，有球在飛才跑 rAF。
 */
export function LightTrail({ instrument, notes, fingering = null, sections, position, practice = null, paused = false, hitX = HIT_AT, hitPx = null, compact = false }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const bandRef = useRef<HTMLCanvasElement>(null);
  const flyRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 720, h: 150 });
  const [shown, setShown] = useState(loadShown);
  const theme = useTheme();
  const t = useMessages(tabLaneMessages);

  const steps = useMemo(() => practice?.steps ?? buildSteps(notes, 'both'), [practice, notes]);
  /** 空弦音高：烏克麗麗低音 G 時 4 弦是 G3 */
  const tuning = useStringOpen(instrument);
  const fingered = useMemo(() => fingering ?? fingerSong(notes, instrument, tuning), [fingering, notes, instrument, tuning]);
  /** 每一組的球：用組的開始時間對到指法的那一組 */
  const orbs = useMemo(() => orbsFor(steps, fingered), [steps, fingered]);

  const cur = currentSection(sections, practice, position);
  /** 窄螢幕：正在彈的段多佔一點 */
  const narrow = size.w < NARROW;
  const [k0, k1, k2] = practiceKey(practice);
  const { states, layout } = useMemo(() => {
    const states = practiceStates(practice, steps.length);
    return { states, layout: layoutTrail({ steps, sections, states, current: cur, share: narrow ? 0.75 : undefined }) };
    // practice 是同一個物件、內容會變：k0–k2 是它的指紋
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps, sections, cur, narrow, k0, k1, k2]);

  // ───── 飛行：跟上一次的狀態比，剛亮起來的組飛上去 ─────
  const flights = useRef<Flight[]>([]);
  const prev = useRef<{ practice: Practice | null; states: SlotState[] | null }>({ practice: null, states: null });
  useEffect(() => {
    const before = prev.current;
    const same = before.practice === practice;
    prev.current = { practice, states };
    if (!same || reduceMotion?.matches || !shown) {
      flights.current = [];
      return;
    }
    const fresh = newlyLit(before.states, states);
    if (!fresh.length) {
      // 狀態倒回去（拖動、重新開始）：飛到一半的也不要了
      flights.current = flights.current.filter((f) => states[f.step] === 'lit');
      return;
    }
    const now = performance.now();
    for (const step of fresh) flights.current.push({ step, t0: now });
    startFlights();
  });

  // ───── 尺寸 ─────
  useEffect(() => {
    const el = boxRef.current;
    if (!el || !shown) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [shown]);

  useEffect(() => {
    const dpr = devicePixelRatio || 1;
    for (const [cv, h] of [
      [bandRef.current, size.h],
      [flyRef.current, size.h + FLIGHT_DIP],
    ] as const) {
      if (!cv) continue;
      cv.width = Math.round(size.w * dpr);
      cv.height = Math.round(h * dpr);
    }
  }, [size, shown]);

  // ───── 畫帶子：狀態、尺寸、主題變了才畫 ─────
  const latest = useRef({ layout, orbs, size, theme, paused, hitX, hitPx, practice, instrument });
  latest.current = { layout, orbs, size, theme, paused, hitX, hitPx, practice, instrument };

  const drawBand = () => {
    const s = latest.current;
    const cv = bandRef.current;
    if (!cv || s.paused) return;
    const flying = new Set(flights.current.map((f) => f.step));
    paintBand(cv, s.layout, s.orbs, s.size, PALETTE[s.theme], stagePalette(s.instrument, s.theme), flying, s.practice);
  };
  // 段落標籤是畫上去的字：換語言（t）也要重畫
  useEffect(drawBand, [layout, orbs, size, theme, paused, shown, instrument, t]);

  // ───── 飛行中的球：有球在飛才跑 rAF，每顆落地就重畫帶子（那一格亮起來） ─────
  const raf = useRef(0);
  const flyFrame = (now: number) => {
    raf.current = 0;
    const s = latest.current;
    const cv = flyRef.current;
    if (!cv) return;
    const dpr = devicePixelRatio || 1;
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, s.size.w, s.size.h + FLIGHT_DIP);
    const before = flights.current.length;
    flights.current = flights.current.filter((f) => now - f.t0 < FLIGHT_MS);
    const landed = flights.current.length !== before;
    if (!s.paused) {
      const geo = geometry(s.size);
      const pal = PALETTE[s.theme];
      const slotU = new Map(s.layout.slots.map((x) => [x.step, x]));
      for (const f of flights.current) {
        const slot = slotU.get(f.step);
        if (!slot) continue;
        const e = ease(Math.max(0, (now - f.t0) / FLIGHT_MS));
        const a = { x: s.hitPx ?? s.hitX * s.size.w, y: s.size.h + FLIGHT_DIP - 18 };
        const z = geo.at(slot.u);
        const c = { x: a.x + 80, y: Math.max(4, Math.min(a.y, z.y) - 90) };
        const x = (1 - e) * (1 - e) * a.x + 2 * (1 - e) * e * c.x + e * e * z.x;
        const y = (1 - e) * (1 - e) * a.y + 2 * (1 - e) * e * c.y + e * e * z.y;
        const end = slotRadius(s.layout, slot.section, geo);
        const r = 20 + (end - 20) * e;
        drawOrb(g, x, y, r, s.orbs[f.step], pal, true, 'lit', null);
      }
    }
    if (landed) drawBand();
    if (flights.current.length) raf.current = requestAnimationFrame(flyFrame);
  };
  const startFlights = () => {
    if (!raf.current) raf.current = requestAnimationFrame(flyFrame);
    drawBand();
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const toggle = () => {
    const next = !shown;
    setShown(next);
    saveShown(next);
    if (!next) {
      flights.current = [];
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    }
  };

  const label = useMemo(() => {
    const sum = (k: 'lit' | 'missed') => layout.sections.reduce((n, s) => n + s[k], 0);
    return t.trailLabel(instrumentName(instrument), layout.current >= 0 ? layout.current + 1 : null, layout.sections.length, sum('lit'), sum('missed'));
  }, [layout, instrument, t]);

  if (!shown) {
    if (compact) return null;
    return (
      <div className="light-trail is-off">
        <span className="light-trail-off-title" aria-hidden="true">
          {t.trailHidden}
        </span>
        <button type="button" className="light-trail-toggle" aria-pressed={false} onClick={toggle}>
          {t.trailShow}
        </button>
      </div>
    );
  }

  return (
    <div className={`light-trail ${instrument}`} ref={boxRef} style={stageVars(instrument, theme) as CSSProperties} data-theme-band={theme} data-hit-x={Math.round(hitPx ?? hitX * size.w)} data-compact={compact || undefined}>
      <canvas ref={bandRef} className="light-trail-band" role="img" aria-label={label} />
      <canvas ref={flyRef} className="light-trail-fly" aria-hidden="true" />
      <div className="light-trail-head">
        <strong>{t.trailTitle}</strong>
        <span>{t.trailDetail}</span>
      </div>
      {!compact && (
        <button type="button" className="light-trail-toggle" aria-pressed={true} onClick={toggle}>
          {t.trailShow}
        </button>
      )}
    </div>
  );
}

// ───────────────────────── 畫 ─────────────────────────

/** 弧在帶子裡的位置：寬的畫面左邊留給標題，弧從左下升到右上 */
function geometry(size: { w: number; h: number }) {
  const { w, h } = size;
  const x0 = w >= NARROW ? Math.min(300, w * 0.2) : 18;
  const x1 = w - (w >= NARROW ? 40 : 22);
  // 細細一條（SLIM 以下）放不下段落標籤：弧用掉整個高度
  const slim = h < SLIM;
  const yB = slim ? h - 14 : h - 34;
  const yT = slim ? 14 : 24;
  const at = (u: number) => {
    const p = arcPoint(u);
    return { x: x0 + p.x * (x1 - x0), y: yB - p.y * (yB - yT) };
  };
  return { x0, x1, yB, yT, at, maxR: slim ? 11 : 17 };
}
type Geo = ReturnType<typeof geometry>;

/** 段內相鄰兩格的距離（px，用弦長近似） */
function spacing(layout: TrailLayout, k: number, geo: Geo): number {
  const s = layout.sections[k];
  if (!s || !s.total) return 0;
  const a = geo.at(s.u0);
  const b = geo.at(s.u1);
  return Math.hypot(b.x - a.x, b.y - a.y) / s.total;
}

/** 一格的半徑：正在彈的段大（最大 17，跟設計稿 36px 的空位差不多），其餘小點；很密的時候跟著縮 */
function slotRadius(layout: TrailLayout, k: number, geo: Geo): number {
  const gap = spacing(layout, k, geo);
  const phase = layout.sections[k]?.phase;
  if (phase === 'current') return Math.max(4, Math.min(geo.maxR, gap * 0.44));
  if (phase === 'done') return Math.max(1.6, Math.min(5.5, gap * 0.42));
  return Math.max(1.2, Math.min(3, gap * 0.3));
}

function paintBand(
  cv: HTMLCanvasElement,
  layout: TrailLayout,
  orbs: (Orb | null)[],
  size: { w: number; h: number },
  pal: (typeof PALETTE)['dark'],
  tint: StagePalette,
  flying: Set<number>,
  practice: Practice | null,
) {
  const dpr = devicePixelRatio || 1;
  const g = cv.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, size.w, size.h);
  const geo = geometry(size);

  const stroke = (u0: number, u1: number, color: string, width: number, dash: number[], glow?: string) => {
    if (u1 <= u0) return;
    g.beginPath();
    const n = Math.max(8, Math.ceil((u1 - u0) * 60));
    for (let i = 0; i <= n; i++) {
      const p = geo.at(u0 + ((u1 - u0) * i) / n);
      if (i) g.lineTo(p.x, p.y);
      else g.moveTo(p.x, p.y);
    }
    g.strokeStyle = color;
    g.lineWidth = width;
    g.setLineDash(dash);
    g.lineCap = 'round';
    if (glow) {
      g.shadowColor = glow;
      g.shadowBlur = 6;
    }
    g.stroke();
    g.shadowBlur = 0;
    g.setLineDash([]);
  };

  // 整條弧（淡淡的虛線）、彈完的段（亮一點）、正在彈的段亮到最後落地的那一格
  stroke(0, 1, pal.arc, 1.5, [3, 7]);
  for (const s of layout.sections) if (s.phase === 'done') stroke(s.u0, s.u1, pal.doneArc, 2, [3, 5]);
  const cur = layout.current >= 0 ? layout.sections[layout.current] : null;
  if (cur) {
    let end = -1;
    for (const slot of layout.slots) if (slot.section === cur.index && slot.state === 'lit' && !flying.has(slot.step)) end = slot.u;
    if (end > 0) stroke(cur.u0, end, tint.trailArc, 2.2, [3, 5], tint.trailGlow);
  }

  // 每一格
  const radius = layout.sections.map((s) => slotRadius(layout, s.index, geo));
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const slot of layout.slots) {
    const sec = layout.sections[slot.section];
    const p = geo.at(slot.u);
    const r = radius[slot.section];
    const state = flying.has(slot.step) ? 'pending' : slot.state;
    if (sec.phase === 'current') {
      if (state === 'pending') {
        g.strokeStyle = tint.trailSlot;
        g.lineWidth = 1;
        g.beginPath();
        g.arc(p.x, p.y, r, 0, TAU);
        g.stroke();
      } else drawOrb(g, p.x, p.y, r, orbs[slot.step], pal, true, state, stepVerdict(practice, slot.step));
    } else if (sec.phase === 'done' && state !== 'pending') {
      drawOrb(g, p.x, p.y, r, orbs[slot.step], pal, false, state, null);
    } else {
      // 還沒到的段、彈完的段裡這一輪沒練到的：淡淡的空位
      g.fillStyle = pal.placeholder;
      g.beginPath();
      g.arc(p.x, p.y, Math.min(r, 3), 0, TAU);
      g.fill();
    }
  }

  if (size.h < SLIM) return;
  // 段落標籤：先放正在彈的段、最近彈完的段，其餘的放得下才放（不互相蓋住、不出界）
  // 先佔掉左上的標題、右上的開關（DOM 疊在 canvas 上面）
  const placed: { x0: number; x1: number; y0: number; y1: number }[] = [
    { x0: 0, x1: size.w >= NARROW ? Math.min(256, size.w * 0.2) : 130, y0: 0, y1: size.w >= NARROW ? 80 : 32 },
    { x0: size.w - 96, x1: size.w, y0: 0, y1: 36 },
  ];
  const total = layout.sections.length;
  const put = (k: number, parts: [string, boolean][], below: boolean, hot = false) => {
    const s = layout.sections[k];
    const mid = geo.at((s.u0 + s.u1) / 2);
    const fonts = parts.map(([, strong]) => (strong ? '700 12px system-ui' : '12px system-ui'));
    const widths = parts.map(([t], i) => {
      g.font = fonts[i];
      return g.measureText(t).width;
    });
    const w = widths.reduce((a, b) => a + b, 0) + 6 * (parts.length - 1);
    const r = radius[k];
    const y = below ? Math.min(size.h - 9, mid.y + r + 13) : Math.max(9, mid.y - r - 12);
    let x = mid.x - w / 2;
    x = Math.max(4, Math.min(size.w - w - 4, x));
    const box = { x0: x - 4, x1: x + w + 4, y0: y - 8, y1: y + 8 };
    if (placed.some((b) => b.x0 < box.x1 && box.x0 < b.x1 && b.y0 < box.y1 && box.y0 < b.y1)) return;
    placed.push(box);
    g.textAlign = 'left';
    parts.forEach(([t, strong], i) => {
      g.font = fonts[i];
      // 正在彈的那段：標題用樂器色
      g.fillStyle = strong ? (hot ? tint.text : pal.text) : pal.muted;
      g.fillText(t, x, y);
      x += widths[i] + 6;
    });
  };
  const t = getMessages(tabLaneMessages);
  const parts = (s: TrailSection, strong: boolean): [string, boolean][] => {
    const l = sectionLabel(s, !!practice);
    if (l.kind === 'current') return [[t.sectionOf(l.params.n, total), strong], [l.params.practicing ? t.sectionPlaying : t.sectionListening, false]];
    const title: [string, boolean] = [t.section(l.params.n), strong];
    return l.kind === 'done' ? [title, [t.sectionScore(l.params.lit, l.params.tried), false]] : [title];
  };
  if (cur) put(cur.index, parts(cur, true), true, true);
  const done = layout.sections.filter((s) => s.phase === 'done' && s.total > 0).reverse();
  for (const s of done) put(s.index, parts(s, true), true);
  for (const s of layout.sections) if (s.phase === 'upcoming' && s.total > 0) put(s.index, parts(s, false), false);
  g.textAlign = 'start';
  g.textBaseline = 'alphabetic';
}

/**
 * 一顆球。big：正在彈的段（光暈、寫品數）；小的只畫點。
 * 亮的：手指顏色實心（空弦是空心圈）；漏掉的：暗的虛線空位。
 * 節奏模式早了、晚了的球淡一點（還是同一個手指顏色，不用紅綠）。
 */
function drawOrb(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  orb: Orb | null,
  pal: (typeof PALETTE)['dark'],
  big: boolean,
  state: SlotState,
  verdict: string | null,
) {
  if (state === 'missed') {
    g.strokeStyle = pal.missed;
    g.lineWidth = big ? 1.5 : 1;
    g.setLineDash(big ? [3, 3] : [1.5, 1.5]);
    g.beginPath();
    g.arc(x, y, big ? r * 0.8 : r + 0.5, 0, TAU);
    g.stroke();
    g.setLineDash([]);
    return;
  }
  const finger = orb?.finger ?? 0;
  const color = pal.fingers[Math.max(0, Math.min(4, finger))];
  const open = !orb || finger === 0;
  g.globalAlpha = verdict === 'early' || verdict === 'late' ? 0.62 : 1;
  if (big) {
    g.shadowColor = color;
    g.shadowBlur = 14 * pal.glow;
  }
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  if (open) {
    g.fillStyle = pal.bg;
    g.fill();
    g.strokeStyle = color;
    g.lineWidth = big ? 2.5 : 1.6;
    g.stroke();
  } else {
    g.fillStyle = color;
    g.fill();
  }
  g.shadowBlur = 0;
  if (big && orb && r >= 8) {
    g.fillStyle = open ? pal.openText : pal.orbText;
    g.font = `900 ${Math.round(r * 1.05)}px system-ui`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(orb.fret), x, y + 0.5);
  }
  g.globalAlpha = 1;
}

/** 每一組的球：用組的開始時間找指法的那一組（兩邊都是 50 ms 內一組），取最高的那個音 */
function orbsFor(steps: readonly { time: number; pitches: number[] }[], fingering: Fingering): (Orb | null)[] {
  const groups = fingering.groups;
  let j = 0;
  return steps.map((s) => {
    while (j < groups.length && groups[j].start < s.time - 0.06) j++;
    const grp = j < groups.length && Math.abs(groups[j].start - s.time) <= 0.06 ? groups[j] : null;
    if (!grp || !grp.spots.length) return null;
    const mine = grp.spots.filter((sp) => s.pitches.includes(sp.pitch));
    const pool = mine.length ? mine : grp.spots;
    const top = pool.reduce<FingeredSpot>((a, b) => (b.pitch > a.pitch ? b : a), pool[0]);
    return { finger: top.finger, fret: top.fret };
  });
}
