import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Midi } from '@tonejs/midi';
import { Accidental, Beam, Dot, Formatter, Renderer, Stave, StaveConnector, StaveNote, StaveTie, Voice } from 'vexflow/bravura';
import type { Note } from './engine';
import { fmtTime } from './fmtTime';
import { buildScore, DURATIONS, Q_PER_BEAT, vexKey, type Measure, type ScoreEvent } from '@arpeglow/midi-core/score'; // pragma: allowlist secret
import { beatToSec, keySpec, secToBeat, type Timing } from '@arpeglow/midi-core/timing';
import type { InstrumentId } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import { encodeMidi, planMidi } from '@arpeglow/midi-core/midiExport';
import { useTheme } from '../theme';
import { useMessages } from '../i18n';
import { fullScoreMessages } from './fullScore.messages';
import { musicXmlFilename, scoreToMusicXml } from './scoreExport';
import { useStringOpen } from '../ukuleleStrings';
import { extentOfMeasures, FULL_SCORE_STAVE_GAP } from './staffLayout';
import { Icon } from '../components/Icon';

/**
 * 深色主題的墨色，和五線譜檢視同一套：高音譜（右手）紫、低音譜（左手）藍、譜線調淡。紙的底色在 CSS。
 * 淺色主題不傳，照 VexFlow 預設的白紙黑字畫。
 */
const DARK_INK = { ink: '#dfe3f2', line: 'rgba(255,255,255,0.28)', ledger: 'rgba(255,255,255,0.55)', treble: '#c4b5ff', bass: '#8fd8fb' };
type Ink = typeof DARK_INK;

/* 版面（px）。VexFlow 的 Stave 第一條線在 y + 40，線距 10（一級 = 5） */
const PAD_X = 28;
const TOP = 16;
/** 曲名佔的高度 */
const TITLE_H = 58;
const LINE_TOP = 40; // Stave y → 第一條線
/** 相鄰兩行大譜表之間（上一行最低的東西 → 下一行最高的東西）至少留這麼多 */
const SYSTEM_SPACE = 34;

const MIN_LOGICAL_W = 520;
const ZOOMS = [0.7, 0.85, 1, 1.15, 1.3, 1.5, 1.75];

interface Built {
  tv: Voice;
  bv: Voice;
  beams: Beam[];
  /** beams 的前幾個是高音譜的（其餘是低音譜） */
  trebleBeams: number;
  drawn: { ev: ScoreEvent; note: StaveNote; staff: 'treble' | 'bass' }[];
}

/** 建一個小節的 VexFlow 物件（音符、聲部、符槓）。VexFlow 的物件只能排版一次，量寬度和正式繪製各建一次 */
function buildMeasure(m: Measure, fifths: number): Built {
  const drawn: Built['drawn'] = [];
  const beams: Beam[] = [];
  let trebleBeams = 0;
  const voices = (['treble', 'bass'] as const).map((staff) => {
    const notes = m[staff].map((ev) => {
      const rest = ev.pitches.length === 0;
      const d = ev.wholeRest ? { code: 'w', dots: 0 } : DURATIONS[ev.dur];
      const note = new StaveNote({
        clef: staff,
        keys: rest ? [staff === 'treble' ? 'b/4' : 'd/3'] : ev.pitches.map((p) => vexKey(p, fifths)),
        duration: d.code + (rest ? 'r' : ''),
        dots: d.dots,
        autoStem: true,
        alignCenter: ev.wholeRest,
      });
      if (d.dots) Dot.buildAndAttach([note], { all: true });
      drawn.push({ ev, note, staff });
      return note;
    });
    const voice = new Voice({ numBeats: m.num, beatValue: m.den }).setMode(Voice.Mode.SOFT).addTickables(notes);
    Accidental.applyAccidentals([voice], keySpec(fifths));
    const bs = Beam.generateBeams(notes, { groups: Beam.getDefaultBeamGroups(`${m.num}/${m.den}`) });
    // 預設的符槓可以很斜（跟著音高大幅上下），放平一點比較好讀
    for (const b of bs) Object.assign(b.renderOptions, { maxSlope: 0.1, minSlope: -0.1 });
    beams.push(...bs);
    if (staff === 'treble') trebleBeams = beams.length;
    return voice;
  });
  return { tv: voices[0], bv: voices[1], beams, trebleBeams, drawn };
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
  /** 每行大譜表從高音譜第一條線到低音譜最後一條線的高度 */
  systemSpan: number[];
  events: { start: number; end: number; el: SVGElement | undefined }[];
}

/** 排版並把整份譜畫進 host（清掉原本的內容） */
function render(host: HTMLDivElement, measures: Measure[], timing: Timing, width: number, title?: string, ink?: Ink): Layout {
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

  // 每一行依實際的音域留空間：加線多的行（很高或很低的音）不要和上下行擠在一起，音域窄的行也不要空太多。
  // gap 是兩行 Stave 的距離（和捲動譜同一套算法，最小距離用全譜原本的 100）
  const extents = systems.map((sys) => extentOfMeasures(measures.slice(sys.from, sys.to), timing.fifths, FULL_SCORE_STAVE_GAP));
  const lineTops: number[] = [];
  let cursorY = TOP + (title ? TITLE_H : 0);
  extents.forEach((e, si) => {
    // 第一行上方還有速度記號，其他行有小節號
    const top = Math.max(e.above, si === 0 ? 40 : 22);
    lineTops.push(cursorY + top);
    // 高音譜第一條線到低音譜最後一條線 = gap + 40
    cursorY += top + e.gap + 40 + e.below + SYSTEM_SPACE;
  });
  const height = cursorY - SYSTEM_SPACE + 16;

  const renderer = new Renderer(host, Renderer.Backends.SVG);
  renderer.resize(width, height);
  host.style.width = ''; // VexFlow 5 的 resize 會把外層也寫死成這個寬度，列印時就不會縮成紙的寬度
  const ctx = renderer.getContext();
  /** 接下來畫的東西用什麼顏色（淺色主題不動，用預設的黑） */
  const pen = (color: string | undefined) => {
    if (!color) return;
    ctx.setFillStyle(color);
    ctx.setStrokeStyle(color);
  };
  pen(ink?.ink);
  if (title) {
    ctx.save();
    ctx.setFont('Georgia, "Times New Roman", serif', 20);
    // 太長的曲名截斷加「…」，不要超出紙面
    let text = title;
    while (text.length > 1 && ctx.measureText(text).width > width - PAD_X * 2) text = text.slice(0, -2) + '…';
    const w = ctx.measureText(text).width;
    ctx.fillText(text, Math.max(PAD_X, (width - w) / 2), TOP + 26);
    ctx.restore();
  }

  const placed: Placed[] = [];
  const systemY: number[] = [];
  const systemSpan: number[] = [];
  const allDrawn: (Built['drawn'][number] & { system: number })[] = [];

  systems.forEach((sys, si) => {
    const y = lineTops[si] - LINE_TOP;
    const BASS_OFFSET = extents[si].gap;
    systemY.push(lineTops[si]);
    systemSpan.push(BASS_OFFSET + 40);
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
      for (const st of [ts, bs]) {
        if (ink) st.setStyle({ strokeStyle: ink.line });
        st.setDefaultLedgerLineStyle({ strokeStyle: ink?.ledger ?? '#444', lineWidth: 1.4 });
      }
      pen(ink?.ink);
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
      ts.setContext(ctx).drawWithStyle();
      bs.setContext(ctx).drawWithStyle();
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
      pen(ink?.treble);
      b.tv.draw(ctx, ts);
      b.beams.slice(0, b.trebleBeams).forEach((beam) => beam.setContext(ctx).draw());
      pen(ink?.bass);
      b.bv.draw(ctx, bs);
      b.beams.slice(b.trebleBeams).forEach((beam) => beam.setContext(ctx).draw());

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
    pen(ink?.[staff]);
    for (let i = 0; i + 1 < list.length; i++) {
      const a = list[i];
      const c = list[i + 1];
      if (!a.ev.tie || c.ev.pitches.length === 0) continue;
      const idx = a.ev.pitches.map((p, k) => [k, c.ev.pitches.indexOf(p)]).filter(([, k2]) => k2 >= 0);
      const firstIndexes = idx.map(([k]) => k);
      const lastIndexes = idx.map(([, k2]) => k2);
      if (!firstIndexes.length) continue;
      if (a.system === c.system) {
        new StaveTie({ firstNote: a.note, lastNote: c.note, firstIndexes, lastIndexes }).setContext(ctx).draw();
      } else {
        new StaveTie({ firstNote: a.note, lastNote: null, firstIndexes, lastIndexes: firstIndexes }).setContext(ctx).draw();
        new StaveTie({ firstNote: null, lastNote: c.note, firstIndexes: lastIndexes, lastIndexes }).setContext(ctx).draw();
      }
    }
  }

  const events = allDrawn
    .filter((d) => d.ev.pitches.length > 0)
    .map((d) => ({ start: d.ev.start, end: d.ev.start + d.ev.dur, el: d.note.getSVGElement() }))
    .sort((a, b) => a.start - b.start);
  return { width, height, placed, systemY, systemSpan, events };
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
  /** 練習選的樂器：吉他、烏克麗麗時 notes 是編好的音，MusicXML 加 TAB，也可以下載這把琴的 MIDI */
  instrument?: InstrumentId;
}

/**
 * 全螢幕的正式樂譜（像 MuseScore）：整首曲子排成多行大譜表，
 * 播放時游標逐拍移動、正在響的音變色，自動捲到目前這一行；點譜面跳到該位置。
 */
export default function FullScore({ notes, timing, title, duration, position, playing, onTogglePlay, onSeek, onClose, onBpm, instrument = 'piano' }: Props) {
  const t = useMessages(fullScoreMessages);
  /** 空弦音高（烏克麗麗低音 G）：匯出的 TAB 照它 */
  const tuning = useStringOpen(instrument);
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
  const [error, setError] = useState(false);
  const lit = useRef<Set<SVGElement>>(new Set());
  /** 滑鼠所在位置會跳到的音，點之前先用虛線框標出來 */
  const [hover, setHover] = useState<{ q: number; x: number; system: number } | null>(null);
  const lastSystem = useRef(-1);
  const theme = useTheme();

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
        setLayout(render(host, measures, timing, logicalW, title, theme === 'dark' ? DARK_INK : undefined));
        setError(false);
      } catch (e) {
        console.error(e);
        setError(true);
      }
    }, 30);
    return () => clearTimeout(id);
  }, [measures, timing, logicalW, ready, title, theme]);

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
    cur.style.height = `${layout.systemSpan[p.system] + 28}px`;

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

  /** 滑鼠位置對應的跳轉目標（最靠近的音，不內插到音和音之間）與它在譜面上的位置 */
  function targetAt(e: MouseEvent<HTMLDivElement>): { q: number; x: number; system: number } | null {
    if (!layout) return null;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / zoom;
    const y = (e.clientY - r.top) / zoom;
    // 最靠近的那一行（點在兩行之間的空白時，算離得近的那行；離太遠就不算）
    let system = -1;
    let best = 80;
    layout.systemY.forEach((sy, i) => {
      const d = y < sy ? sy - y : Math.max(0, y - (sy + layout.systemSpan[i]));
      if (d < best) [best, system] = [d, i];
    });
    if (system < 0) return null;
    const row = layout.placed.filter((p) => p.system === system);
    const p = row.find((pp) => x < pp.x1) ?? row[row.length - 1];
    if (!p) return null;
    const a = p.anchors;
    let k = 0;
    for (let i = 0; i + 1 < a.length; i++) {
      if (x >= a[i].x && x < a[i + 1].x) {
        k = x - a[i].x < a[i + 1].x - x || i + 1 === a.length - 1 ? i : i + 1;
        break;
      }
    }
    return { q: a[k].q, x: a[k].x, system };
  }

  function seekAt(e: MouseEvent<HTMLDivElement>) {
    const t = targetAt(e);
    if (!t) return;
    setHover(null);
    onSeek(Math.max(0, Math.min(duration, beatToSec(timing, t.q / Q_PER_BEAT))));
  }

  function save(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadMusicXml() {
    const xml = scoreToMusicXml(notes, timing, title, instrument, tuning);
    save(new Blob([xml], { type: 'application/vnd.recordare.musicxml+xml' }), musicXmlFilename(title));
  }

  /**
   * 吉他、烏克麗麗：把編好的音（就是畫面上這份）存成這把琴的 MIDI，一軌、吉他音色。
   * 音符時間照秒寫，速度用樂譜的第一個速度，聽起來和這裡播的一樣。
   */
  function downloadMidi() {
    const filename = musicXmlFilename(title).replace(/\.musicxml$/, '.mid');
    const bytes = encodeMidi(planMidi(notes, { bpm: timing.tempos[0].bpm, instrument }), filename.replace(/\.mid$/, ''), Midi);
    save(new Blob([bytes], { type: 'audio/midi' }), filename);
  }

  const meter = timing.meters[0];
  return (
    <div className="score-overlay" role="dialog" aria-modal="true" aria-label={t.title}>
      <div className="score-bar">
        <button className="play" onClick={onTogglePlay} aria-label={playing ? t.pause : t.play}>
          <Icon name={playing ? 'pause' : 'play'} size={18} />
        </button>
        <span className="time">
          {fmtTime(position)} / {fmtTime(duration)}
        </span>
        <span className="score-title">{title ?? t.title}</span>
        <span className="muted small score-meta">
          {t.bars(measures.length)} · {meter.num}/{meter.den}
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
          <button onClick={() => setZi((v) => Math.max(0, v - 1))} disabled={zi === 0} aria-label={t.zoomOut}>
            －
          </button>
          <button onClick={() => setZi((v) => Math.min(ZOOMS.length - 1, v + 1))} disabled={zi === ZOOMS.length - 1} aria-label={t.zoomIn}>
            ＋
          </button>
        </span>
        <span className="score-actions">
          <button type="button" className="btn small" onClick={downloadMusicXml}>
            {t.downloadMusicXml}
          </button>
          {instrument !== 'piano' && (
            <button type="button" className="btn small" onClick={downloadMidi}>
              {t.downloadMidi}
            </button>
          )}
          <button type="button" className="btn small" onClick={() => window.print()}>
            {t.print}
          </button>
        </span>
        <button className="score-close" onClick={onClose} aria-label={t.close}>
          <Icon name="close" size={18} />
        </button>
      </div>
      {timing.assumed && (
        <div className="score-note muted small">
          {timing.estimated
            ? t.tempoEstimated(Math.round(timing.tempos[0].bpm), `${meter.num}/${meter.den}`)
            : t.tempoAssumed(Math.round(timing.tempos[0].bpm), `${meter.num}/${meter.den}`)}
        </div>
      )}
      <div className="score-scroll" ref={scrollRef}>
        <div className="score-paper" style={{ width: width || undefined, height: layout ? layout.height * zoom : undefined }} onClick={seekAt} onMouseMove={(e) => {
            const t = targetAt(e);
            setHover((h) => (h?.q === t?.q && h?.system === t?.system ? h : t));
          }} onMouseLeave={() => setHover(null)}>
          <div className="score-canvas" style={{ width: logicalW, transform: zoom !== 1 ? `scale(${zoom})` : undefined }}>
            <div ref={hostRef} />
            {layout && <div className="score-cursor" ref={cursorRef} />}
            {layout && hover && layout.systemY[hover.system] !== undefined && (
              <div
                className="score-hover"
                style={{
                  transform: `translate(${hover.x - 7}px, ${layout.systemY[hover.system] - 14}px)`,
                  height: layout.systemSpan[hover.system] + 28,
                }}
              />
            )}
          </div>
          {/* 最上層的透明點擊層：點擊、hover 只看座標，命中測試到這裡就停，不用走過上千個 SVG 元素 */}
          <div className="score-hit" aria-hidden />
          {!layout && !error && <div className="score-busy muted">{t.busy}</div>}
          {error && <div className="score-busy">{t.failed}</div>}
        </div>
      </div>
    </div>
  );
}

function clampBpm(v: number) {
  return Math.max(30, Math.min(260, Number.isFinite(v) ? Math.round(v) : 120));
}
