import { useEffect, useMemo, useRef, useState } from 'react';
import { Accidental, Beam, Dot, ModifierContext, Renderer, Stave, StaveNote, StaveTie, TickContext, Voice } from 'vexflow/bravura';
import type { Note } from './engine';
import { buildScore, DURATIONS, vexKey, type Measure, type ScoreEvent } from './score';
import { beatToSec, keySpec, type Timing } from './timing';
import { useTheme } from '../theme';

/** VexFlow 的線距是 10，整張譜放大這麼多倍畫 */
const S = 1.15;
/** 高音譜 / 低音譜 Stave 的 y（VexFlow 單位）。Stave 的第一條線在 y + 40 */
const TREBLE_Y = 0;
const BASS_Y = 90;
const LINE_TOP = 40;
const TREBLE_TOP = TREBLE_Y + LINE_TOP;
const BASS_BOTTOM = BASS_Y + LINE_TOP + 40;
/** 整條譜的高度（px） */
const HEIGHT = Math.round((BASS_BOTTOM + 70) * S);
/** 十條譜線的 y（px） */
const STAFF_LINE_YS = [TREBLE_TOP, BASS_Y + LINE_TOP].flatMap((top) => [0, 1, 2, 3, 4].map((i) => Math.round((top + i * 10) * S)));
/** 時間 0（或第一小節開頭，如果比較早）前面留的空間（px），放第一個音的升降記號 */
const LEAD = 30;
/** 小節號那一列的 y（VexFlow 單位）：在譜表上方、和音符分開 */
const NUMBER_Y = 11;
/** 小節線畫在下一小節第一拍前面這麼多（VexFlow 單位），不要和拍點上的音疊在一起 */
const BAR_GAP = 13;
/** 播放線固定在譜號區右邊、可視寬度的這個比例處（像 Simply Piano：譜往左流、游標不動） */
const CURSOR_AT = 0.25;

const PALETTE = {
  dark: { line: '#8b93a7', ink: '#f4f6fb', past: '#79819a', on: '#4ade80', head: '#22c55e', num: '#6b7387' },
  light: { line: '#5e6678', ink: '#0f1115', past: '#9aa1b1', on: '#16a34a', head: '#16a34a', num: '#8a91a3' },
};
type Colors = (typeof PALETTE)['dark'];

interface Strip {
  /** SVG 寬度（px） */
  width: number;
  /** 時間 0 在 SVG 裡的 x（px） */
  lead: number;
  /** 依開始時間排序的音符（秒），用來把正在響 / 已經彈過的音變色 */
  events: { start: number; end: number; el: SVGElement | undefined }[];
  /** 點譜面可以跳到的時間（秒，排序過）：每個音的開始和每小節的開頭 */
  targets: number[];
}

/**
 * 把整首曲子畫成一條長長的大譜表（SVG）：正規的音符圖形（符頭、符桿、符尾、符槓、休止符、連結線、升降記號），
 * 水平位置依拍子的時間排，所以譜面往左流時每個音剛好在彈的那一刻碰到播放線。
 */
function renderStrip(host: HTMLDivElement, measures: Measure[], timing: Timing, pxPerSec: number, duration: number, c: Colors): Strip {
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
  renderer.resize(width, HEIGHT);
  const ctx = renderer.getContext();
  ctx.scale(S, S);
  ctx.setFillStyle(c.ink);
  ctx.setStrokeStyle(c.ink);

  const staveW = width / S;
  const staves = {
    treble: new Stave(0, TREBLE_Y, staveW, { left_bar: false, right_bar: false, fill_style: c.line }),
    bass: new Stave(0, BASS_Y, staveW, { left_bar: false, right_bar: false, fill_style: c.line }),
  };
  // 五線本身由元件底下那層 .staff-lines 畫（橫跨整個可視寬度，譜的開頭前、結尾後也有線），這裡只用 Stave 定位音高
  for (const st of Object.values(staves)) st.setDefaultLedgerLineStyle({ strokeStyle: c.line, lineWidth: 1.4 });

  // 小節線：貫穿高低音譜，畫在每小節第一拍前一點。小節號放在譜表上方獨立的一列，不和高音的音符、連結線撞在一起
  ctx.save();
  ctx.setFillStyle(c.line);
  for (const m of measures) {
    if (m.index === 0) continue;
    const x = xOf(qSec(m.start)) - BAR_GAP;
    ctx.fillRect(x, TREBLE_TOP, 1, BASS_BOTTOM - TREBLE_TOP);
  }
  ctx.setFillStyle(c.num);
  ctx.setFont('system-ui, sans-serif', 8.5);
  for (const m of measures) if (m.index > 0) ctx.fillText(String(m.index + 1), xOf(qSec(m.start)) - BAR_GAP + 2, NUMBER_Y);
  if (last) {
    const x = xOf(qSec(last.start + last.length)) - BAR_GAP;
    ctx.fillRect(x - 4, TREBLE_TOP, 1, BASS_BOTTOM - TREBLE_TOP);
    ctx.fillRect(x, TREBLE_TOP, 3, BASS_BOTTOM - TREBLE_TOP);
  }
  ctx.restore();

  const key = keySpec(timing.fifths);
  const drawn: { ev: ScoreEvent; note: StaveNote; staff: 'treble' | 'bass' }[] = [];

  for (const m of measures) {
    for (const staff of ['treble', 'bass'] as const) {
      const stave = staves[staff];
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

  const events = drawn
    .filter((d) => d.ev.pitches.length > 0)
    .map((d) => ({ start: qSec(d.ev.start), end: qSec(d.ev.start + d.ev.dur), el: d.note.getSVGElement() }))
    .sort((a, b) => a.start - b.start);
  const targets = [...new Set([...events.map((e) => e.start), ...measures.map((m) => qSec(m.start))])]
    .filter((t) => t >= 0)
    .sort((a, b) => a - b);
  return { width, lead, events, targets };
}

/** 左側固定的譜號區：大譜表連接線 + 高低音譜號 + 調號 + 拍號。回傳寬度（px） */
function renderClefs(host: HTMLDivElement, timing: Timing, c: Colors): number {
  host.innerHTML = '';
  const key = keySpec(timing.fifths);
  const meter = timing.meters[0];
  const make = (y: number, clef: string) =>
    new Stave(4, y, 400, { right_bar: false, fill_style: c.line }).addClef(clef).addKeySignature(key).addTimeSignature(`${meter.num}/${meter.den}`);
  const w = Math.ceil(Math.max(make(TREBLE_Y, 'treble').getNoteStartX(), make(BASS_Y, 'bass').getNoteStartX()) + 8);
  const renderer = new Renderer(host, Renderer.Backends.SVG);
  renderer.resize(Math.ceil(w * S), HEIGHT);
  const ctx = renderer.getContext();
  ctx.scale(S, S);
  ctx.setFillStyle(c.ink);
  ctx.setStrokeStyle(c.ink);
  for (const [y, clef] of [[TREBLE_Y, 'treble'], [BASS_Y, 'bass']] as const) {
    const st = make(y, clef);
    st.setWidth(w - 4);
    st.setContext(ctx).draw();
  }
  ctx.save();
  ctx.setFillStyle(c.line);
  ctx.fillRect(4, TREBLE_TOP, 1.5, BASS_BOTTOM - TREBLE_TOP);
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
}

/**
 * 會流動的大譜表（像 Simply Piano）：用正規的音符圖形（四分、八分、十六分音符、符槓、休止符…）畫譜，
 * 音和音之間依拍子自然地留空，不再拖一條代表長度的尾巴。
 * 播放時游標固定、譜面連續往左流；暫停時可以自己左右捲動看譜，點譜面就把那個位置拉到游標上。
 */
export default function StaffView({ notes, timing, duration, position, onSeek, onBpm }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const clefRef = useRef<HTMLDivElement>(null);
  const [pxPerSec, setPxPerSec] = useState(180);
  const [viewW, setViewW] = useState(800);
  const [clefW, setClefW] = useState(80);
  const [strip, setStrip] = useState<Strip | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lit = useRef<Map<SVGElement, 'on' | 'past'>>(new Map());
  /** 滑鼠所在位置會跳到的時間（秒），顯示成一條虛線讓人點之前就知道 */
  const [hover, setHover] = useState<number | null>(null);
  const theme = useTheme();
  const c = PALETTE[theme];

  const measures = useMemo(() => buildScore(notes, timing), [notes, timing]);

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
    if (clefRef.current) setClefW(renderClefs(clefRef.current, timing, c));
  }, [timing, c]);

  // 排版整條譜（不便宜：縮放、換主題、換曲子才重排）
  useEffect(() => {
    const host = stripRef.current;
    if (!host) return;
    const id = window.setTimeout(() => {
      try {
        lit.current.clear();
        setStrip(renderStrip(host, measures, timing, pxPerSec, duration, c));
        setError(null);
      } catch (e) {
        console.error(e);
        setError('這首曲子排版失敗了');
      }
    }, 0);
    return () => clearTimeout(id);
  }, [measures, timing, pxPerSec, duration, c]);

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

  // 正在響的音變綠、彈過的音變淡
  useEffect(() => {
    if (!strip) return;
    const prev = lit.current;
    const now = new Map<SVGElement, 'on' | 'past'>();
    for (const ev of strip.events) {
      if (ev.start > position + 1e-3) break;
      if (ev.el) now.set(ev.el, ev.end > position + 1e-3 ? 'on' : 'past');
    }
    for (const [el, cls] of prev) if (now.get(el) !== cls) el.classList.remove(cls);
    for (const [el, cls] of now) if (prev.get(el) !== cls) el.classList.add(cls);
    lit.current = now;
  }, [strip, position]);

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
    <div className="roll staff" style={{ ['--staff-on' as string]: c.on, ['--staff-past' as string]: c.past }}>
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
      <div className="staff-view">
        <div className="staff-lines" aria-hidden>
          {STAFF_LINE_YS.map((y) => (
            <div key={y} style={{ top: y, background: c.line }} />
          ))}
        </div>
        <div
          className="roll-scroll"
          ref={scrollRef}
          onClick={(e) => seekAt(e.clientX)}
          onMouseMove={(e) => setHover(targetAt(e.clientX))}
          onMouseLeave={() => setHover(null)}
        >
          <div style={{ width: contentW, height: HEIGHT, position: 'relative' }}>
            <div ref={stripRef} className="staff-svg" style={{ left: origin - (strip?.lead ?? LEAD) }} />
            <div className="staff-hit" aria-hidden />
            {hover !== null && Math.abs(hover - position) > 1e-3 && (
              <div
                className="staff-hover"
                style={{ left: origin + hover * pxPerSec - 1, top: (TREBLE_TOP - 22) * S, height: (BASS_BOTTOM - TREBLE_TOP + 44) * S, borderColor: c.head }}
              />
            )}
          </div>
        </div>
        <div className="staff-cursor" style={{ left: origin - 1, top: (TREBLE_TOP - 22) * S, height: (BASS_BOTTOM - TREBLE_TOP + 44) * S, background: c.head }} />
        <div ref={clefRef} className="staff-clefs" style={{ height: HEIGHT }} />
        {error && <div className="staff-error muted small">{error}</div>}
      </div>
    </div>
  );
}

function clampBpm(v: number) {
  return Math.max(30, Math.min(260, Number.isFinite(v) ? Math.round(v) : 120));
}
