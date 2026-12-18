import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Accidental, Beam, Dot, ModifierContext, Renderer, Stave, StaveNote, StaveTie, TickContext, Voice } from 'vexflow/bravura';
import type { Note } from './engine';
import type { Practice, Step } from '@arpeglow/midi-core/practice';
import { buildScore, DURATIONS, vexKey, type Measure, type ScoreEvent } from '@arpeglow/midi-core/score';
import { beatToSec, keySpec, type Timing } from '@arpeglow/midi-core/timing';
import { useTheme } from '../theme';
import { extentOfMeasures, staffBoxScale, stripGeometry, STRIP_SCALE as S, type StaffExtent, type StripGeometry } from './staffLayout';
import { staffFingerKey, staffFingerMap } from './pianoFingers';
import { matchHeads, type StaffName } from './staffHeadMatch';
import StaffFeedback from './StaffFeedback';
import { RhythmPractice } from '@arpeglow/midi-core/rhythm';

/** 時間 0（或第一小節開頭，如果比較早）前面留的空間（px），放第一個音的升降記號 */
const LEAD = 30;
/** 小節線畫在下一小節第一拍前面這麼多（VexFlow 單位），不要和拍點上的音疊在一起 */
const BAR_GAP = 13;
/** 播放線固定在譜號區右邊、可視寬度的這個比例處（像 Simply Piano：譜往左流、游標不動） */
const CURSOR_AT = 0.25;
/** 指法數字一列的高度與字級（VexFlow 單位） */
const FINGER_ROW = 9;
const FINGER_FONT = 9;

/**
 * 深色主題和瀑布同一套：深色舞台、右手（高音譜）紫、左手（低音譜）藍、正在響的音發綠光；
 * 五線和小節線調淡，音符才跳得出來。淺色主題維持白底黑字。
 */
const PALETTE = {
  dark: {
    bg: 'linear-gradient(to bottom, #07080d, #12162a)',
    line: 'rgba(255,255,255,0.2)',
    bar: 'rgba(255,255,255,0.3)',
    ledger: 'rgba(255,255,255,0.5)',
    ink: '#dfe3f2',
    treble: '#c4b5ff',
    bass: '#8fd8fb',
    past: '#4d556b',
    on: '#86efac',
    glow: 'drop-shadow(0 0 5px rgba(74,222,128,0.95))',
    head: '#4ade80',
    cursorGlow: '0 0 12px 1px rgba(74,222,128,0.75)',
    spark: '200,255,220',
    blend: 'lighter' as GlobalCompositeOperation,
    num: '#6b7387',
    finger: '#fbbf24',
    // 跟彈回饋：彈對的符頭、這一輪彈過的符頭（淡綠）、等你彈的光圈與音名、按錯的幽靈符頭
    hit: '#4ade80',
    played: 'rgba(74,222,128,0.5)',
    cur: 'drop-shadow(0 0 4px rgba(245,247,255,0.55))',
    ring: '#f5f7ff',
    name: '#f5f7ff',
    nameHalo: '#0b0d17',
    wrong: '#f87171',
  },
  light: {
    bg: 'var(--panel)',
    line: '#5e6678',
    bar: '#5e6678',
    ledger: '#5e6678',
    ink: '#0f1115',
    treble: '#0f1115',
    bass: '#0f1115',
    past: '#9aa1b1',
    on: '#16a34a',
    glow: 'none',
    head: '#16a34a',
    cursorGlow: 'none',
    spark: '22,163,74',
    blend: 'source-over' as GlobalCompositeOperation,
    num: '#8a91a3',
    finger: '#b45309',
    hit: '#16a34a',
    played: 'rgba(22,163,74,0.55)',
    cur: 'none',
    ring: '#2563eb',
    name: '#0f1115',
    nameHalo: '#ffffff',
    wrong: '#dc2626',
  },
};
type Colors = (typeof PALETTE)['dark'];

interface Strip {
  /** SVG 寬度（px） */
  width: number;
  /** 時間 0 在 SVG 裡的 x（px） */
  lead: number;
  /** 依開始時間排序的音符（秒），用來把正在響 / 已經彈過的音變色 */
  events: StripEvent[];
  /** 點譜面可以跳到的時間（秒，排序過）：每個音的開始和每小節的開頭 */
  targets: number[];
  /** 這一行譜第 line 條線（VexFlow 的 line，1 = 最下面那條）的 y（px）：錯音的幽靈符頭、加線用 */
  lineY: (staff: StaffName, line: number) => number;
}

interface StripEvent {
  start: number;
  end: number;
  el: SVGElement | undefined;
  pitches: number[];
  ys: number[];
  staff: StaffName;
  /** 每個符頭（由低到高）：跟彈時一個一個變色 */
  heads: StaffHead[];
}

/** 譜上的一個符頭。x、y 是符頭中心在 SVG 裡的位置（px） */
export interface StaffHead {
  pitch: number;
  staff: StaffName;
  x: number;
  y: number;
  /** 符頭自己的 <g class="vf-notehead"> */
  el: SVGElement | undefined;
  /** 整個音符的 <g class="vf-stavenote"> */
  note: SVGElement | undefined;
}

/**
 * 把整首曲子畫成一條長長的大譜表（SVG）：正規的音符圖形（符頭、符桿、符尾、符槓、休止符、連結線、升降記號），
 * 水平位置依拍子的時間排，所以譜面往左流時每個音剛好在彈的那一刻碰到播放線。
 */
function renderStrip(
  host: HTMLDivElement,
  measures: Measure[],
  timing: Timing,
  pxPerSec: number,
  duration: number,
  c: Colors,
  layout: StripGeometry,
  fingers: Map<string, number> | null,
): Strip {
  host.innerHTML = '';
  const qSec = (q: number) => beatToSec(timing, q / 4);
  // 猜出來的第一小節可能從負的時間開始（第一個音前面有弱起的休止），前面多留這段
  const lead = LEAD + Math.max(0, -qSec(0)) * pxPerSec;
  /** 時間（秒）→ VexFlow 座標 x */
  const xOf = (sec: number) => (lead + sec * pxPerSec) / S;
  const last = measures[measures.length - 1];
  const endSec = Math.max(duration, last ? qSec(last.start + last.length) : 0);
  const width = Math.ceil(lead + endSec * pxPerSec + 40);

  const renderer = new Renderer(host, Renderer.Backends.SVG);
  renderer.resize(width, layout.height);
  const ctx = renderer.getContext();
  ctx.scale(S, S);
  ctx.setFillStyle(c.ink);
  ctx.setStrokeStyle(c.ink);

  const staveW = width / S;
  const staves = {
    treble: new Stave(0, layout.trebleY, staveW, { left_bar: false, right_bar: false, fill_style: c.line }),
    bass: new Stave(0, layout.bassY, staveW, { left_bar: false, right_bar: false, fill_style: c.line }),
  };
  // 五線本身由元件底下那層 .staff-lines 畫（橫跨整個可視寬度，譜的開頭前、結尾後也有線），這裡只用 Stave 定位音高
  for (const st of Object.values(staves)) st.setDefaultLedgerLineStyle({ strokeStyle: c.ledger, lineWidth: 1.4 });

  // 小節線：貫穿高低音譜，畫在每小節第一拍前一點。小節號放在譜表上方獨立的一列，不和高音的音符、連結線撞在一起
  ctx.save();
  ctx.setFillStyle(c.bar);
  for (const m of measures) {
    if (m.index === 0) continue;
    const x = xOf(qSec(m.start)) - BAR_GAP;
    ctx.fillRect(x, layout.trebleTop, 1, layout.bassBottom - layout.trebleTop);
  }
  ctx.setFillStyle(c.num);
  ctx.setFont('system-ui, sans-serif', 8.5);
  for (const m of measures) if (m.index > 0) ctx.fillText(String(m.index + 1), xOf(qSec(m.start)) - BAR_GAP + 2, layout.numberY);
  if (last) {
    const x = xOf(qSec(last.start + last.length)) - BAR_GAP;
    ctx.fillRect(x - 4, layout.trebleTop, 1, layout.bassBottom - layout.trebleTop);
    ctx.fillRect(x, layout.trebleTop, 3, layout.bassBottom - layout.trebleTop);
  }
  ctx.restore();

  const key = keySpec(timing.fifths);
  const drawn: { ev: ScoreEvent; note: StaveNote; staff: 'treble' | 'bass' }[] = [];

  for (const m of measures) {
    for (const staff of ['treble', 'bass'] as const) {
      const stave = staves[staff];
      ctx.setFillStyle(c[staff]);
      ctx.setStrokeStyle(c[staff]);
      const list = m[staff].map((ev) => {
        const rest = ev.pitches.length === 0;
        const d = ev.wholeRest ? { code: 'w', dots: 0 } : DURATIONS[ev.dur];
        const note = new StaveNote({
          clef: staff,
          keys: rest ? [staff === 'treble' ? 'b/4' : 'd/3'] : ev.pitches.map((p) => vexKey(p, timing.fifths)),
          duration: d.code + (rest ? 'r' : ''),
          dots: d.dots,
          auto_stem: true,
        });
        if (d.dots) Dot.buildAndAttach([note], { all: true });
        return { ev, note };
      });
      const voice = new Voice({ num_beats: m.num, beat_value: m.den }).setMode(Voice.Mode.SOFT).addTickables(list.map((x) => x.note));
      Accidental.applyAccidentals([voice], key);
      const beams = Beam.generateBeams(
        list.map((x) => x.note),
        { groups: Beam.getDefaultBeamGroups(`${m.num}/${m.den}`) },
      );
      // 預設的符槓可以很斜（跟著音高大幅上下），放平一點比較好讀
      for (const b of beams) Object.assign(b.render_options, { max_slope: 0.1, min_slope: -0.1 });

      for (const { ev, note } of list) {
        note.setStave(stave).setContext(ctx);
        note.addToModifierContext(new ModifierContext());
        const tc = new TickContext().addTickable(note);
        tc.preFormat();
        tc.setX(0);
        const base = note.getAbsoluteX();
        // 符頭中心對準這個音的時間；整小節休止符放在小節正中間
        const sec = ev.wholeRest ? (qSec(m.start) + qSec(m.start + m.length)) / 2 : qSec(ev.start);
        tc.setX(xOf(sec) - note.getGlyphWidth() / 2 - base);
        drawn.push({ ev, note, staff });
      }
      for (const { note } of list) note.draw();
      for (const b of beams) b.setContext(ctx).draw();
    }
  }

  // 連結線：同一個音被拆成兩段（跨小節或拆成兩個音符值）
  for (const staff of ['treble', 'bass'] as const) {
    const list = drawn.filter((d) => d.staff === staff);
    ctx.setFillStyle(c[staff]);
    ctx.setStrokeStyle(c[staff]);
    for (let i = 0; i + 1 < list.length; i++) {
      const a = list[i];
      const b = list[i + 1];
      if (!a.ev.tie || b.ev.pitches.length === 0) continue;
      const idx = a.ev.pitches.map((p, k) => [k, b.ev.pitches.indexOf(p)]).filter(([, k2]) => k2 >= 0);
      if (!idx.length) continue;
      new StaveTie({ first_note: a.note, last_note: b.note, first_indices: idx.map(([k]) => k), last_indices: idx.map(([, k2]) => k2) })
        .setContext(ctx)
        .draw();
    }
  }

  // 指法：右手（高音譜）標在譜表上方、左手（低音譜）標在下方，和弦疊成一欄，越上面的數字對應越高的音。
  // 數字放進那個音符的 <g>，正在響、彈過的音變色時一起變
  if (fingers?.size) {
    ctx.setFont('system-ui, sans-serif', FINGER_FONT, 'bold');
    for (const { ev, note, staff } of drawn) {
      if (!ev.pitches.length) continue;
      const fs = [...ev.pitches].sort((a, b) => a - b).map((p) => fingers.get(staffFingerKey(ev.start, p)) ?? 0);
      if (!fs.some((f) => f > 0)) continue;
      const el = note.getSVGElement();
      const box = note.getBoundingBox();
      const cx = xOf(qSec(ev.start));
      const g = ctx.openGroup('staff-finger');
      ctx.setFillStyle(c.finger);
      // 由低到高：高音譜從最下面一列往上疊，低音譜從最下面一列往上（最低的音在最下面）
      const rows = fs.filter((f) => f > 0).length;
      let r = 0;
      for (const f of fs) {
        if (!f) continue;
        const text = String(f);
        const w = ctx.measureText(text).width;
        const y =
          staff === 'treble'
            ? Math.min(box.getY(), layout.trebleTop) - 3 - r * FINGER_ROW
            : Math.max(box.getY() + box.getH(), layout.bassBottom) + 2 + (rows - r) * FINGER_ROW;
        ctx.fillText(text, cx - w / 2, y);
        r++;
      }
      ctx.closeGroup();
      if (el && g) el.appendChild(g as unknown as Node);
    }
  }

  const events = drawn
    .filter((d) => d.ev.pitches.length > 0)
    .map((d) => ({
      start: qSec(d.ev.start),
      end: qSec(d.ev.start + d.ev.dur),
      el: d.note.getSVGElement(),
      staff: d.staff,
      heads: headsOf(d.ev, d.note, d.staff, xOf(qSec(d.ev.start)) * S),
      // 每個符頭的音高和 y（px），由低到高：碰到播放線時在符頭上放小煙火
      pitches: [...d.ev.pitches].sort((a, b) => a - b),
      ys: d.note
        .getYs()
        .map((y) => y * S)
        .sort((a, b) => b - a),
    }))
    .sort((a, b) => a.start - b.start);
  const targets = [...new Set([...events.map((e) => e.start), ...measures.map((m) => qSec(m.start))])]
    .filter((t) => t >= 0)
    .sort((a, b) => a - b);
  return { width, lead, events, targets, lineY: (staff, line) => staves[staff].getYForNote(line) * S };
}

/** 每個符頭的音高、位置和 SVG 元素，由低到高。noteHeads 照建立時 keys 的順序（= ev.pitches 的順序） */
function headsOf(ev: ScoreEvent, note: StaveNote, staff: StaffName, cx: number): StaffHead[] {
  const ys = note.getYs();
  const noteEl = note.getSVGElement();
  const heads = note.noteHeads;
  return ev.pitches
    .map((pitch, k) => {
      const head = heads[k];
      let x = cx;
      try {
        // 二度音程的符頭會被擠到符桿另一邊，用符頭自己的位置
        const box = head?.getBoundingBox();
        if (box) x = (box.getX() + box.getW() / 2) * S;
      } catch {
        // 沒有位置就用這個音的時間
      }
      return { pitch, staff, x, y: (ys[k] ?? ys[0]) * S, el: head?.getSVGElement(), note: noteEl };
    })
    .sort((a, b) => a.pitch - b.pitch);
}

/** 左側固定的譜號區：大譜表連接線 + 高低音譜號 + 調號 + 拍號。回傳寬度（px） */
function renderClefs(host: HTMLDivElement, timing: Timing, c: Colors, layout: StripGeometry): number {
  host.innerHTML = '';
  const key = keySpec(timing.fifths);
  const meter = timing.meters[0];
  const make = (y: number, clef: string) =>
    new Stave(4, y, 400, { right_bar: false, fill_style: c.line }).addClef(clef).addKeySignature(key).addTimeSignature(`${meter.num}/${meter.den}`);
  const w = Math.ceil(Math.max(make(layout.trebleY, 'treble').getNoteStartX(), make(layout.bassY, 'bass').getNoteStartX()) + 8);
  const renderer = new Renderer(host, Renderer.Backends.SVG);
  renderer.resize(Math.ceil(w * S), layout.height);
  const ctx = renderer.getContext();
  ctx.scale(S, S);
  ctx.setFillStyle(c.ink);
  ctx.setStrokeStyle(c.ink);
  for (const [y, clef] of [[layout.trebleY, 'treble'], [layout.bassY, 'bass']] as const) {
    const st = make(y, clef);
    st.setWidth(w - 4);
    st.setContext(ctx).draw();
  }
  ctx.save();
  ctx.setFillStyle(c.bar);
  ctx.fillRect(4, layout.trebleTop, 1.5, layout.bassBottom - layout.trebleTop);
  ctx.restore();
  return Math.ceil(w * S);
}

interface Props {
  notes: Note[];
  timing: Timing;
  duration: number;
  position: number;
  onSeek: (sec: number) => void;
  /** 拍子是假設的（轉譜結果）時，讓使用者自己設速度 */
  onBpm?: (bpm: number) => void;
  /** 跟彈練習中：小煙火改成彈對那一組時才放（播放線先到、停著等的時候不放） */
  practice?: Practice | null;
  /** 滿版時把譜縮進剩下的高度，不要把整頁撐出去 */
  fitToBox?: boolean;
  /** 鋼琴的建議指法（「指法」開關）：fingers[i] 是 notes[i] 的手指（1–5，0 = 不標）；null = 不標 */
  fingers?: Uint8Array | null;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
}
/** 符頭上往外擴的一圈光 */
interface Ring {
  x: number;
  y: number;
  age: number;
  /** 跟彈彈完一組：外面多一圈擴散的光環 */
  outline?: boolean;
}
const RING_SEC = 0.32;
const MAX_SPARKS = 240;
const TAU = Math.PI * 2;
/** 位置一格前進超過這麼多秒當成跳轉，不放煙火 */
const JUMP_SEC = 0.25;
/** 譜上的音對齊到拍子，和實際時間可以差這麼多（秒） */
const QUANT_SLACK = 0.1;
const reduceMotion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

/**
 * 會流動的大譜表（像 Simply Piano）：用正規的音符圖形（四分、八分、十六分音符、符槓、休止符…）畫譜，
 * 音和音之間依拍子自然地留空，不再拖一條代表長度的尾巴。
 * 播放時游標固定、譜面連續往左流；暫停時可以自己左右捲動看譜，點譜面就把那個位置拉到游標上。
 */
export default function StaffView({ notes, timing, duration, position, onSeek, onBpm, practice = null, fitToBox = false, fingers = null }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const clefRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const [pxPerSec, setPxPerSec] = useState(180);
  const [viewW, setViewW] = useState(800);
  const [clefW, setClefW] = useState(80);
  const [strip, setStrip] = useState<Strip | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lit = useRef<Map<SVGElement, 'on' | 'past' | 'cur'>>(new Map());
  /** 滑鼠所在位置會跳到的時間（秒），顯示成一條虛線讓人點之前就知道 */
  const [hover, setHover] = useState<number | null>(null);
  const theme = useTheme();
  const c = PALETTE[theme];

  const measures = useMemo(() => buildScore(notes, timing), [notes, timing]);
  // 整首用同一個高度：捲動譜是一條連續的大譜表，取全曲最高、最低、兩行中間加線的最大值
  const fingerMap = useMemo(() => (fingers ? staffFingerMap(notes, fingers, timing) : null), [notes, fingers, timing]);
  const extent = useMemo(() => withFingerRoom(extentOfMeasures(measures, timing.fifths), measures, fingerMap), [measures, timing.fifths, fingerMap]);
  const naturalH = useMemo(() => stripGeometry(extent).height, [extent]);
  const [fit, setFit] = useState(1);
  const layout = useMemo(() => stripGeometry(extent, S * fit), [extent, fit]);

  // 滿版時量舞台剩下的高度。比例不看譜自己現在多高，視窗拉高才縮得回去
  useLayoutEffect(() => {
    if (!fitToBox) {
      setFit((prev) => (prev === 1 ? prev : 1));
      return;
    }
    const view = viewRef.current;
    const roll = view?.closest('.roll');
    const stage = view?.closest('.stage-views');
    if (!view || !(roll instanceof HTMLElement) || !(stage instanceof HTMLElement)) return;
    const apply = () => {
      const scroller = view.querySelector('.roll-scroll');
      // 橫向捲軸算在譜的高度裡，不然會被外框裁掉，低音譜的底也會被切到
      const barH = scroller instanceof HTMLElement ? Math.max(0, scroller.offsetHeight - scroller.clientHeight) : 0;
      const room = view.clientHeight - barH;
      if (room < 32) return;
      const next = staffBoxScale(room, naturalH);
      setFit((prev) => (Math.abs(prev - next) < 0.012 ? prev : next));
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(view);
    ro.observe(stage);
    const mo = new MutationObserver(apply);
    mo.observe(stage, { childList: true });
    const keys = stage.querySelector('.kbd-scroll');
    if (keys) mo.observe(keys, { childList: true, attributes: true, attributeFilter: ['class'] });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [fitToBox, naturalH]);

  /** 時間 0 在捲動內容中的 x。前面留出游標左邊那段空白，從頭播放時游標就已經在固定位置 */
  const origin = clefW + Math.max(22, (viewW - clefW) * CURSOR_AT);
  const contentW = origin + (strip ? strip.width - strip.lead : duration * pxPerSec) + (viewW - origin);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (clefRef.current) setClefW(renderClefs(clefRef.current, timing, c, layout));
  }, [timing, c, layout]);

  // 排版整條譜（不便宜：縮放、換主題、換曲子才重排）
  useEffect(() => {
    const host = stripRef.current;
    if (!host) return;
    const id = window.setTimeout(() => {
      try {
        lit.current.clear();
        setStrip(renderStrip(host, measures, timing, pxPerSec, duration, c, layout, fingerMap));
        setError(null);
      } catch (e) {
        console.error(e);
        setError('這首曲子排版失敗了');
      }
    }, 0);
    return () => clearTimeout(id);
  }, [measures, timing, pxPerSec, duration, c, layout, fingerMap]);

  // 位置一變（播放、拖進度條、點譜面）譜面就對齊到游標，游標本身不動。
  // 點譜面跳轉時用平滑捲動：直接瞬移的話，剛點的音會從滑鼠底下消失，看不出跳去哪
  const glide = useRef(false);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (glide.current) el.scrollTo({ left: position * pxPerSec, behavior: 'smooth' });
    else el.scrollLeft = position * pxPerSec;
    glide.current = false;
  }, [position, pxPerSec, viewW, strip]);

  // 跟彈：每一組對到譜上的符頭（一個一個符頭對，和弦可以分在兩行譜、量化後可以偏左偏右一點）
  const match = useMemo(() => (strip && practice ? matchHeads(strip.events, practice.steps, practice.hand) : null), [strip, practice]);
  const step = practice?.current ?? null;
  /** 等待模式、播放線停在這一組等你彈 */
  const waiting = !!(practice && step && !(practice instanceof RhythmPractice) && position >= step.waitAt - 1e-3);
  const curHeads = waiting && match ? (match.stepHeads[practice!.idx] ?? []) : null;

  // 正在響的音變綠、彈過的音變淡。跟彈停著等的那一組維持原本的顏色（cur），彈對的符頭才一個一個變綠
  useEffect(() => {
    if (!strip) return;
    const prev = lit.current;
    const now = new Map<SVGElement, 'on' | 'past' | 'cur'>();
    for (const ev of strip.events) {
      if (ev.start > position + 1e-3) break;
      if (ev.el) now.set(ev.el, ev.end > position + 1e-3 ? 'on' : 'past');
    }
    // 譜上的音對齊到拍子，這一組有的符頭會在播放線右邊一點點：一樣算這一組
    for (const h of curHeads ?? []) if (h.note) now.set(h.note, 'cur');
    for (const [el, cls] of prev) if (now.get(el) !== cls) el.classList.remove(cls);
    for (const [el, cls] of now) if (prev.get(el) !== cls) el.classList.add(cls);
    lit.current = now;
  }, [strip, position, curHeads]);

  // 小煙火：音符碰到播放線（練習時是彈對）那一下，在符頭上爆開。畫在蓋在譜上的 canvas，有火花時才跑 rAF
  const fxRef = useRef<HTMLCanvasElement>(null);
  const fx = useRef({
    sparks: [] as Spark[],
    rings: [] as Ring[],
    raf: 0,
    last: 0,
    prevPos: position,
    prevPractice: null as Practice | null,
    prevIdx: 0,
    prevStep: null as Step | null,
  });
  const fxLatest = useRef({ c, viewW, height: layout.height });
  fxLatest.current = { c, viewW, height: layout.height };

  useEffect(() => {
    const cv = fxRef.current;
    if (!cv) return;
    const dpr = devicePixelRatio || 1;
    cv.width = Math.round(viewW * dpr);
    cv.height = Math.round(layout.height * dpr);
  }, [viewW, layout.height]);

  useEffect(
    () => () => {
      cancelAnimationFrame(fx.current.raf);
      fx.current.raf = 0;
    },
    [],
  );

  const runFx = (now: number) => {
    const f = fx.current;
    f.raf = 0;
    const cv = fxRef.current;
    if (!cv) return;
    const { c: col, viewW: W, height: H } = fxLatest.current;
    const dt = f.last ? Math.min(0.05, Math.max(0, (now - f.last) / 1000)) : 0;
    f.last = now;
    const dpr = devicePixelRatio || 1;
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = col.blend;
    let keep = 0;
    for (const r of f.rings) {
      r.age += dt;
      if (r.age >= RING_SEC) continue;
      f.rings[keep++] = r;
      const t = r.age / RING_SEC;
      const rad = 7 + 22 * t;
      const rg = g.createRadialGradient(r.x, r.y, 0, r.x, r.y, rad);
      rg.addColorStop(0, `rgba(${col.spark},${0.75 * (1 - t) * (1 - t)})`);
      rg.addColorStop(1, `rgba(${col.spark},0)`);
      g.fillStyle = rg;
      g.fillRect(r.x - rad, r.y - rad, rad * 2, rad * 2);
      // 跟彈彈完一組：外面再擴散一圈細細的光環
      if (!r.outline) continue;
      g.strokeStyle = `rgba(${col.spark},${0.8 * (1 - t)})`;
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(r.x, r.y, 9 + 26 * t, 0, TAU);
      g.stroke();
    }
    f.rings.length = keep;
    keep = 0;
    g.fillStyle = `rgb(${col.spark})`;
    for (const q of f.sparks) {
      q.life -= dt;
      if (q.life <= 0) continue;
      f.sparks[keep++] = q;
      q.vy += 150 * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      const a = q.life / q.max;
      g.globalAlpha = a;
      g.beginPath();
      g.arc(q.x, q.y, q.size * (0.5 + 0.5 * a), 0, TAU);
      g.fill();
    }
    f.sparks.length = keep;
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    if (f.sparks.length || f.rings.length) f.raf = requestAnimationFrame(runFx);
    else f.last = 0;
  };

  // 每次 render 比對上一次：哪些音剛碰到播放線（或剛被彈對）
  useEffect(() => {
    const f = fx.current;
    const prev = f.prevPos;
    const prevIdx = f.prevIdx;
    const prevStep = f.prevStep;
    const same = practice === f.prevPractice;
    f.prevPos = position;
    f.prevPractice = practice;
    f.prevIdx = practice?.idx ?? 0;
    f.prevStep = practice?.current ?? null;
    if (!strip || reduceMotion?.matches) return;
    const burst = (y: number, outline = false) => {
      f.rings.push({ x: origin, y, age: 0, outline });
      for (let i = 0; i < 9 && f.sparks.length < MAX_SPARKS; i++) {
        const ang = Math.random() * TAU;
        const speed = 35 + Math.random() * 110;
        const max = 0.3 + Math.random() * 0.45;
        f.sparks.push({ x: origin, y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed - 20, life: max, max, size: 0.9 + Math.random() * 1.4 });
      }
    };
    if (practice) {
      // 練習：這一組彈完（idx 前進一格）才放，只放要彈的那幾個音
      if (!same || !prevStep || practice.idx !== prevIdx + 1 || !practice.advancedByPlaying) return;
      const got = practice.playedIn(prevIdx);
      // 用對好的符頭（量化偏多一點也找得到）；沒有對照表時退回時間範圍
      const heads = match?.stepHeads[prevIdx];
      if (heads) for (const h of heads) got.includes(h.pitch) && burst(h.y, true);
      else
        for (const ev of strip.events) {
          if (ev.start > prevStep.waitAt + QUANT_SLACK) break;
          if (ev.start < prevStep.time - QUANT_SLACK) continue;
          ev.pitches.forEach((pitch, i) => got.includes(pitch) && burst(ev.ys[i], true));
        }
    } else {
      const d = position - prev;
      if (d <= 0 || d >= JUMP_SEC) return;
      for (const ev of strip.events) {
        if (ev.start > position) break;
        if (ev.start > prev) ev.ys.forEach((y) => burst(y));
      }
    }
    if ((f.sparks.length || f.rings.length) && !f.raf) f.raf = requestAnimationFrame(runFx);
  });

  /** 滑鼠位置對應的跳轉目標：最靠近的音或小節開頭（不會停在兩個音中間）；在譜號區上回傳 null */
  function targetAt(clientX: number): number | null {
    const el = scrollRef.current!;
    const x = clientX - el.getBoundingClientRect().left;
    if (x < clefW) return null;
    const sec = Math.max(0, Math.min(duration, (el.scrollLeft + x - origin) / pxPerSec));
    const ts = strip?.targets;
    if (!ts?.length) return sec;
    let lo = 0;
    let hi = ts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ts[mid] < sec) lo = mid + 1;
      else hi = mid;
    }
    const a = ts[Math.max(0, lo - 1)];
    const b = ts[lo];
    return Math.abs(sec - a) <= Math.abs(b - sec) ? a : b;
  }

  function seekAt(clientX: number) {
    const t = targetAt(clientX);
    if (t === null) return;
    setHover(null);
    glide.current = true;
    onSeek(Math.min(duration, t));
  }

  function zoom(factor: number) {
    const el = scrollRef.current!;
    const at = el.scrollLeft / pxPerSec; // 游標所在的時間，縮放後維持在游標上
    const next = Math.max(60, Math.min(600, pxPerSec * factor));
    setPxPerSec(next);
    requestAnimationFrame(() => (el.scrollLeft = at * next));
  }

  return (
    // data-fifths：畫出來的調號（升記號數，負數是降記號），e2e 拿來對照琴鍵上的音名
    <div className="roll staff" data-fifths={timing.fifths} style={{
        ['--staff-on' as string]: c.on,
        ['--staff-past' as string]: c.past,
        ['--staff-bg' as string]: c.bg,
        ['--staff-glow' as string]: c.glow,
        ['--staff-hit' as string]: c.hit,
        ['--staff-played' as string]: c.played,
        ['--staff-cur' as string]: c.cur,
      }}>
      <div className="roll-tools">
        <span className="view-title">
          五線譜 <span className="muted small hint">譜面往左流到綠線時彈奏，點譜面可以跳到該位置</span>
        </span>
        <span className="roll-zoom">
          {timing.assumed && onBpm && (
            <label className="staff-bpm muted small" title="這份音樂沒有拍子資訊，速度是從音符猜的；不對的話調成曲子實際的速度，音符的長短才會對">
              ♩ =
              <input
                type="number"
                min={30}
                max={260}
                key={Math.round(timing.tempos[0].bpm)}
                defaultValue={Math.round(timing.tempos[0].bpm)}
                onBlur={(e) => onBpm(clampBpm(e.target.valueAsNumber))}
                onKeyDown={(e) => e.key === 'Enter' && onBpm(clampBpm(e.currentTarget.valueAsNumber))}
              />
            </label>
          )}
          <button onClick={() => zoom(1 / 1.4)} aria-label="縮小">－</button>
          <button onClick={() => zoom(1.4)} aria-label="放大">＋</button>
        </span>
      </div>
      <div className="staff-view" ref={viewRef}>
        <div className="staff-lines" aria-hidden>
          {layout.staffLineYs.map((y, i) => (
            <div key={i} style={{ top: y, background: c.line }} />
          ))}
        </div>
        <div
          className="roll-scroll"
          ref={scrollRef}
          onClick={(e) => seekAt(e.clientX)}
          onMouseMove={(e) => setHover(targetAt(e.clientX))}
          onMouseLeave={() => setHover(null)}
        >
          <div style={{ width: contentW, height: layout.height, position: 'relative' }}>
            <div ref={stripRef} className="staff-svg" style={{ left: origin - (strip?.lead ?? LEAD) }} />
            {strip && practice && match && (
              <StaffFeedback
                practice={practice}
                match={match}
                waiting={waiting}
                waitMode={!(practice instanceof RhythmPractice)}
                left={origin - strip.lead}
                width={strip.width}
                height={layout.height}
                gap={10 * S}
                stepX={strip.lead + (step?.waitAt ?? 0) * pxPerSec}
                fifths={timing.fifths}
                lineY={strip.lineY}
                colors={c}
              />
            )}
            <div className="staff-hit" aria-hidden />
            {hover !== null && Math.abs(hover - position) > 1e-3 && (
              <div
                className="staff-hover"
                style={{ left: origin + hover * pxPerSec - 1, top: layout.cursorTop, height: layout.cursorHeight, borderColor: c.head }}
              />
            )}
          </div>
        </div>
        <div className="staff-cursor" style={{ left: origin - 1, top: layout.cursorTop, height: layout.cursorHeight, background: c.head, boxShadow: c.cursorGlow }} />
        <canvas ref={fxRef} className="staff-fx" style={{ width: viewW, height: layout.height }} aria-hidden />
        <div ref={clefRef} className="staff-clefs" style={{ height: layout.height }} />
        {error && <div className="staff-error muted small">{error}</div>}
      </div>
    </div>
  );
}

/**
 * 標指法時譜表上下多留幾列：高音譜最多同時標幾個手指就在上面加幾列，低音譜加在下面。
 * 數字疊在符桿／符頭外面，所以直接加在原本的 above / below 上。
 */
function withFingerRoom(extent: StaffExtent, measures: Measure[], fingers: Map<string, number> | null): StaffExtent {
  if (!fingers?.size) return extent;
  const most = (staff: 'treble' | 'bass') => {
    let n = 0;
    for (const m of measures) for (const ev of m[staff]) n = Math.max(n, ev.pitches.filter((p) => fingers.has(staffFingerKey(ev.start, p))).length);
    return n;
  };
  const t = most('treble');
  const b = most('bass');
  return { ...extent, above: extent.above + (t ? t * FINGER_ROW + 5 : 0), below: extent.below + (b ? b * FINGER_ROW + 5 : 0) };
}

function clampBpm(v: number) {
  return Math.max(30, Math.min(260, Number.isFinite(v) ? Math.round(v) : 120));
}
