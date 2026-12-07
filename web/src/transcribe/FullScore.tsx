import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Accidental, Beam, Dot, Formatter, Renderer, Stave, StaveConnector, StaveNote, StaveTie, Voice } from 'vexflow/bravura';
import type { Note } from './engine';
import { fmtTime } from './MidiPreview';
import { buildScore, DURATIONS, Q_PER_BEAT, type Measure, type ScoreEvent } from './score';
import { beatToSec, keySpec, secToBeat, type Timing } from './timing';

/* 版面（px）。VexFlow 的 Stave 第一條線在 y + 40 */
const PAD_X = 28;
const TOP = 30;
const BASS_OFFSET = 100; // 低音譜 Stave 相對高音譜的 y
const SYSTEM_GAP = 250; // 相鄰兩行大譜表的 y 間距
const LINE_TOP = 40; // Stave y → 第一條線
const STAFF_SPAN = BASS_OFFSET + 80; // 高音譜第一條線 → 低音譜最後一條線（+40）

const MIN_LOGICAL_W = 520;
const ZOOMS = [0.7, 0.85, 1, 1.15, 1.3, 1.5, 1.75];

const SHARP_NAMES = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
const FLAT_NAMES = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'];

interface Built {
  tv: Voice;
  bv: Voice;
  beams: Beam[];
  drawn: { ev: ScoreEvent; note: StaveNote; staff: 'treble' | 'bass' }[];
}

/** 建一個小節的 VexFlow 物件（音符、聲部、符槓）。VexFlow 的物件只能排版一次，量寬度和正式繪製各建一次 */
function buildMeasure(m: Measure, fifths: number): Built {
  const names = fifths < 0 ? FLAT_NAMES : SHARP_NAMES;
  const drawn: Built['drawn'] = [];
  const beams: Beam[] = [];
  const voices = (['treble', 'bass'] as const).map((staff) => {
    const notes = m[staff].map((ev) => {
      const rest = ev.pitches.length === 0;
      const d = ev.wholeRest ? { code: 'w', dots: 0 } : DURATIONS[ev.dur];
      const note = new StaveNote({
        clef: staff,
        keys: rest ? [staff === 'treble' ? 'b/4' : 'd/3'] : ev.pitches.map((p) => `${names[p % 12]}/${Math.floor(p / 12) - 1}`),
        duration: d.code + (rest ? 'r' : ''),
        dots: d.dots,
        auto_stem: true,
        align_center: ev.wholeRest,
      });
      if (d.dots) Dot.buildAndAttach([note], { all: true });
      drawn.push({ ev, note, staff });
      return note;
    });
    const voice = new Voice({ num_beats: m.num, beat_value: m.den }).setMode(Voice.Mode.SOFT).addTickables(notes);
    Accidental.applyAccidentals([voice], keySpec(fifths));
    beams.push(...Beam.generateBeams(notes, { groups: Beam.getDefaultBeamGroups(`${m.num}/${m.den}`) }));
    return voice;
  });
  return { tv: voices[0], bv: voices[1], beams, drawn };
}

/** 一個小節排版後在頁面上的位置，用來對播放游標、點譜跳轉 */
interface Placed {
  m: Measure;
  system: number;
  /** 小節的第一個音和最後的小節線 */
  x0: number;
  x1: number;
  /** 各個音的開始位置（q）→ x */
  anchors: { q: number; x: number }[];
}

interface Layout {
  width: number;
  height: number;
  placed: Placed[];
  /** 每行大譜表的高音譜第一條線 y */
  systemY: number[];
  events: { start: number; end: number; el: SVGElement | undefined }[];
}

/** 排版並把整份譜畫進 host（清掉原本的內容） */
function render(host: HTMLDivElement, measures: Measure[], timing: Timing, width: number): Layout {
  host.innerHTML = '';
  const key = keySpec(timing.fifths);
  const avail = width - PAD_X * 2;

  // 行首（譜號 + 調號 + 拍號）佔的寬度
  const prefixW = (meter: boolean) => {
    const s = new Stave(0, 0, 500).addClef('treble').addKeySignature(key);
    if (meter) s.addTimeSignature('4/4');
    return s.getNoteStartX() + 6;
  };
  const meterW = prefixW(true) - prefixW(false);
  const minW = measures.map((m) => {
    const b = buildMeasure(m, timing.fifths);
    const f = new Formatter().joinVoices([b.tv]).joinVoices([b.bv]);
    return Math.max(70, f.preCalculateMinTotalWidth([b.tv, b.bv]) * 1.25 + 30);
  });

  // 一行放得下幾個小節
  const systems: { from: number; to: number }[] = [];
  for (let i = 0; i < measures.length; ) {
    let used = prefixW(measures[i].showMeter);
    let j = i;
    while (j < measures.length) {
      const extra = minW[j] + (j > i && measures[j].showMeter ? meterW : 0);
      if (j > i && used + extra > avail) break;
      used += extra;
      j++;
    }
    systems.push({ from: i, to: j });
    i = j;
  }

  const height = TOP + systems.length * SYSTEM_GAP + 10;
  const renderer = new Renderer(host, Renderer.Backends.SVG);
  renderer.resize(width, height);
  const ctx = renderer.getContext();

  const placed: Placed[] = [];
  const systemY: number[] = [];
  const allDrawn: (Built['drawn'][number] & { system: number })[] = [];

  systems.forEach((sys, si) => {
    const y = TOP + si * SYSTEM_GAP;
    systemY.push(y + LINE_TOP);
    const natural = minW.slice(sys.from, sys.to).reduce((a, b) => a + b, 0);
    const fixed = prefixW(measures[sys.from].showMeter) + measures.slice(sys.from + 1, sys.to).filter((m) => m.showMeter).length * meterW;
    const last = si === systems.length - 1;
    // 最後一行太短就不要硬拉滿
    const scale = last && natural + fixed < avail * 0.7 ? 1 : (avail - fixed) / natural;
    let x = PAD_X;
    for (let i = sys.from; i < sys.to; i++) {
      const m = measures[i];
      const first = i === sys.from;
      let w = minW[i] * scale + (m.showMeter && !first ? meterW : 0);
      if (first) w += prefixW(m.showMeter);
      const ts = new Stave(x, y, w);
      const bs = new Stave(x, y + BASS_OFFSET, w);
      if (first) {
        ts.addClef('treble').addKeySignature(key);
        bs.addClef('bass').addKeySignature(key);
        if (i > 0) ts.setMeasure(i + 1);
      }
      if (m.showMeter) {
        ts.addTimeSignature(`${m.num}/${m.den}`);
        bs.addTimeSignature(`${m.num}/${m.den}`);
      }
      if (i === 0) ts.setTempo({ duration: 'q', bpm: Math.round(timing.tempos[0].bpm) }, -12);
      ts.setContext(ctx).draw();
      bs.setContext(ctx).draw();
      if (first) {
        new StaveConnector(ts, bs).setType('brace').setContext(ctx).draw();
        new StaveConnector(ts, bs).setType('singleLeft').setContext(ctx).draw();
      }
      new StaveConnector(ts, bs).setType(i === measures.length - 1 ? 'boldDoubleRight' : 'singleRight').setContext(ctx).draw();

      const startX = Math.max(ts.getNoteStartX(), bs.getNoteStartX());
      ts.setNoteStartX(startX);
      bs.setNoteStartX(startX);
      const b = buildMeasure(m, timing.fifths);
      new Formatter().joinVoices([b.tv]).joinVoices([b.bv]).format([b.tv, b.bv], ts.getNoteEndX() - startX - Stave.defaultPadding);
      b.tv.draw(ctx, ts);
      b.bv.draw(ctx, bs);
      b.beams.forEach((beam) => beam.setContext(ctx).draw());

      const byQ = new Map<number, number>();
      for (const d of b.drawn) {
        allDrawn.push({ ...d, system: si });
        if (d.ev.wholeRest) continue;
        const nx = d.note.getAbsoluteX() + 5;
        byQ.set(d.ev.start, Math.min(byQ.get(d.ev.start) ?? Infinity, nx));
      }
      if (!byQ.has(m.start)) byQ.set(m.start, startX);
      const x1 = x + w;
      const anchors = [...byQ].map(([q, ax]) => ({ q, x: ax })).sort((a, c) => a.q - c.q);
      anchors.push({ q: m.start + m.length, x: x1 });
      placed.push({ m, system: si, x0: startX, x1, anchors });
      x += w;
    }
  });

  // 連結線：同一個音被拆成兩段（跨小節或拆成兩個音符值）
  for (const staff of ['treble', 'bass'] as const) {
    const list = allDrawn.filter((d) => d.staff === staff);
    for (let i = 0; i + 1 < list.length; i++) {
      const a = list[i];
      const c = list[i + 1];
      if (!a.ev.tie || c.ev.pitches.length === 0) continue;
      const idx = a.ev.pitches.map((p, k) => [k, c.ev.pitches.indexOf(p)]).filter(([, k2]) => k2 >= 0);
      const first_indices = idx.map(([k]) => k);
      const last_indices = idx.map(([, k2]) => k2);
      if (!first_indices.length) continue;
      if (a.system === c.system) {
        new StaveTie({ first_note: a.note, last_note: c.note, first_indices, last_indices }).setContext(ctx).draw();
      } else {
        new StaveTie({ first_note: a.note, last_note: null, first_indices, last_indices: first_indices }).setContext(ctx).draw();
        new StaveTie({ first_note: null, last_note: c.note, first_indices: last_indices, last_indices }).setContext(ctx).draw();
      }
    }
  }

  const events = allDrawn
    .filter((d) => d.ev.pitches.length > 0)
    .map((d) => ({ start: d.ev.start, end: d.ev.start + d.ev.dur, el: d.note.getSVGElement() }))
    .sort((a, b) => a.start - b.start);
  return { width, height, placed, systemY, events };
}

interface Props {
  notes: Note[];
  timing: Timing;
  title?: string;
  duration: number;
  position: number;
  playing: boolean;
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;
  onClose: () => void;
  /** 拍子是假設的（轉譜結果）時，讓使用者自己設速度 */
  onBpm?: (bpm: number) => void;
}

/**
 * 全螢幕的正式樂譜（像 MuseScore）：整首曲子排成多行大譜表，
 * 播放時游標逐拍移動、正在響的音變色，自動捲到目前這一行；點譜面跳到該位置。
 */
export default function FullScore({ notes, timing, title, duration, position, playing, onTogglePlay, onSeek, onClose, onBpm }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  /** 使用者的縮放：越大字越大、一行放的小節越少 */
  const [zi, setZi] = useState(2);
  /**
   * 排版寬度：窄螢幕先以 MIN_LOGICAL_W 排（一行兩三個小節）再縮到螢幕寬，
   * 使用者放大就用更窄的寬度排版，畫出來的字就變大。
   */
  const logicalW = Math.max(300, Math.round(Math.max(width, MIN_LOGICAL_W) / ZOOMS[zi]));
  const zoom = width ? width / logicalW : 1;
  /** 量到容器寬度後才排版（窄螢幕時 logicalW 從頭到尾都是 MIN_LOGICAL_W，不能只看它） */
  const ready = width > 0;
  const [layout, setLayout] = useState<Layout | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lit = useRef<Set<SVGElement>>(new Set());
  const lastSystem = useRef(-1);

  const measures = useMemo(() => buildScore(notes, timing), [notes, timing]);

  // 紙張寬度跟著視窗，改變後等一下再重排（排版不便宜）
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let t = 0;
    // 只在寬度真的改變時更新（捲軸出現 / 消失會微幅改變 clientWidth，忽略小於 20px 的變動避免反覆重排）
    const update = () => {
      const w = Math.min(1100, Math.max(300, el.clientWidth - 24));
      setWidth((prev) => (Math.abs(prev - w) < 20 ? prev : w));
    };
    update();
    const ro = new ResizeObserver(() => {
      clearTimeout(t);
      t = window.setTimeout(update, 200);
    });
    ro.observe(el);
    return () => (ro.disconnect(), clearTimeout(t));
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !ready) return;
    // 重排時保留舊的版面（不要閃成空白）；第一次才會顯示「排版中」
    // 用 setTimeout 讓「排版中」先畫出來
    const id = window.setTimeout(() => {
      try {
        lit.current.clear();
        lastSystem.current = -1;
        setLayout(render(host, measures, timing, logicalW));
        setError(null);
      } catch (e) {
        console.error(e);
        setError('這首曲子排版失敗了');
      }
    }, 30);
    return () => clearTimeout(id);
  }, [measures, timing, logicalW, ready]);

  // Esc 關閉、空白鍵播放 / 暫停；開著時背後的頁面不要捲
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === ' ' && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        onTogglePlay();
      }
    };
    addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose, onTogglePlay]);

  // 游標、亮起的音、自動捲動
  useEffect(() => {
    const cur = cursorRef.current;
    if (!layout || !cur) return;
    const q = secToBeat(timing, position) * Q_PER_BEAT;
    const p = layout.placed.find((x) => q < x.m.start + x.m.length) ?? layout.placed[layout.placed.length - 1];
    if (!p) return;
    let x = p.x0;
    const a = p.anchors;
    for (let i = 0; i + 1 < a.length; i++) {
      if (q >= a[i].q && q < a[i + 1].q) {
        x = a[i].x + ((q - a[i].q) / (a[i + 1].q - a[i].q)) * (a[i + 1].x - a[i].x);
        break;
      }
    }
    if (q >= a[a.length - 1].q) x = a[a.length - 1].x;
    const y = layout.systemY[p.system];
    cur.style.transform = `translate(${x - 7}px, ${y - 14}px)`;
    cur.style.height = `${STAFF_SPAN + 28}px`;

    const now = new Set<SVGElement>();
    for (const ev of layout.events) {
      if (ev.start > q) break;
      if (ev.end > q && ev.el) now.add(ev.el);
    }
    for (const el of lit.current) if (!now.has(el)) el.classList.remove('on');
    for (const el of now) el.classList.add('on');
    lit.current = now;

    if (p.system !== lastSystem.current) {
      lastSystem.current = p.system;
      const sc = scrollRef.current;
      if (sc && playing) {
        const paper = cur.parentElement!.parentElement as HTMLElement;
        const top = paper.offsetTop + y * zoom - sc.clientHeight * 0.25;
        sc.scrollTo({ top, behavior: 'smooth' });
      }
    }
  }, [layout, position, timing, playing, zoom]);

  function seekAt(e: MouseEvent<HTMLDivElement>) {
    if (!layout) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / zoom;
    const y = (e.clientY - r.top) / zoom;
    const system = layout.systemY.findIndex((sy) => y >= sy - 60 && y < sy + STAFF_SPAN + 60);
    if (system < 0) return;
    const row = layout.placed.filter((p) => p.system === system);
    const p = row.find((pp) => x < pp.x1) ?? row[row.length - 1];
    if (!p) return;
    let q = p.m.start;
    const a = p.anchors;
    for (let i = 0; i + 1 < a.length; i++) {
      if (x >= a[i].x && x < a[i + 1].x) {
        // 點在哪個音附近就跳到那個音，不內插到音和音之間
        q = x - a[i].x < a[i + 1].x - x || i + 1 === a.length - 1 ? a[i].q : a[i + 1].q;
        break;
      }
    }
    onSeek(Math.max(0, Math.min(duration, beatToSec(timing, q / Q_PER_BEAT))));
  }

  const meter = timing.meters[0];
  return (
    <div className="score-overlay" role="dialog" aria-modal="true" aria-label="全譜">
      <div className="score-bar">
        <button className="play" onClick={onTogglePlay} aria-label={playing ? '暫停' : '播放'}>
          {playing ? '⏸' : '▶'}
        </button>
        <span className="time">
          {fmtTime(position)} / {fmtTime(duration)}
        </span>
        <span className="score-title">{title ?? '全譜'}</span>
        <span className="muted small score-meta">
          {measures.length} 小節 · {meter.num}/{meter.den}
          {timing.assumed && onBpm ? (
            <label className="bpm">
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
          ) : (
            <> · ♩ = {Math.round(timing.tempos[0].bpm)}</>
          )}
        </span>
        <span className="roll-zoom score-zoom">
          <button onClick={() => setZi((v) => Math.max(0, v - 1))} disabled={zi === 0} aria-label="縮小樂譜">
            －
          </button>
          <button onClick={() => setZi((v) => Math.min(ZOOMS.length - 1, v + 1))} disabled={zi === ZOOMS.length - 1} aria-label="放大樂譜">
            ＋
          </button>
        </span>
        <button className="score-close" onClick={onClose} aria-label="關閉全譜">
          ✕
        </button>
      </div>
      {timing.assumed && (
        <div className="score-note muted small">
          {timing.estimated
            ? `速度 ♩ = ${Math.round(timing.tempos[0].bpm)} 是從音符自動估計的，拍號假設 4/4；不對的話可以改成曲子實際的速度。`
            : `這份音樂沒有拍子資訊，先假設 4/4 拍、♩ = ${Math.round(timing.tempos[0].bpm)}。調成曲子實際的速度，小節才會對得準。`}
        </div>
      )}
      <div className="score-scroll" ref={scrollRef}>
        <div className="score-paper" style={{ width: width || undefined, height: layout ? layout.height * zoom : undefined }} onClick={seekAt}>
          <div className="score-canvas" style={{ width: logicalW, transform: zoom !== 1 ? `scale(${zoom})` : undefined }}>
            <div ref={hostRef} />
            {layout && <div className="score-cursor" ref={cursorRef} />}
          </div>
          {!layout && !error && <div className="score-busy muted">排版中…</div>}
          {error && <div className="score-busy">{error}</div>}
        </div>
      </div>
    </div>
  );
}

function clampBpm(v: number) {
  return Math.max(30, Math.min(260, Number.isFinite(v) ? Math.round(v) : 120));
}
