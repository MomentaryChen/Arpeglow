import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Accidental, Beam, Dot, ModifierContext, Renderer, Stave, StaveNote, StaveTie, TickContext, Voice } from 'vexflow/bravura';
import type { Note } from './engine';
import type { Practice, Step } from '@arpeglow/midi-core/practice';
import { buildScore, DURATIONS, quantizeNote, vexKey, type Measure, type ScoreEvent } from '@arpeglow/midi-core/score';
import { beatToSec, keySpec, type Timing } from '@arpeglow/midi-core/timing';
import { useTheme } from '../theme';
import { readScoreColors } from './scoreColors';
import { FOCUS_PADS, FOCUS_STRIP_SCALE, focusPxPerSec, shortNoteGap, staffBoxScale, stripGeometry, stripExtent, STRIP_SCALE, type StaffExtent, type StripGeometry } from './staffLayout';
import { staffFingerKey, staffFingerMap } from './pianoFingers';
import { matchHeads, type StaffName } from './staffHeadMatch';
import StaffFeedback from './StaffFeedback';
import { barBounds } from './staffLoop';
import { LoopBand, LoopControls, useScreenUnit, useStaffLoop, type LoopGeometry } from './StaffLoopOverlay';
import { RhythmPractice } from '@arpeglow/midi-core/rhythm';
import type { NoteNameStyle } from '@arpeglow/midi-core/noteNames'; // pragma: allowlist secret

/** 時間 0（或第一小節開頭，如果比較早）前面留的空間（px），放第一個音的升降記號 */
const LEAD = 30;
/** 小節線畫在下一小節第一拍前面這麼多（VexFlow 單位），不要和拍點上的音疊在一起 */
const BAR_GAP = 13;
/** 播放線固定在譜號區右邊、可視寬度的這個比例處（像 Simply Piano：譜往左流、游標不動） */
const CURSOR_AT = 0.25;
/** 指法數字一列的高度與字級（VexFlow 單位） */
const FINGER_ROW = 9;
const FINGER_FONT = 9;
/** 長音光帶的高度（VexFlow 單位，一間 = 10）；光帶尾巴離下一個拍點留的空隙 */
const RIBBON_H = 5.6;
const RIBBON_GAP = 4;
/**
 * 什麼音畫光帶（q，十六分音符 = 1）：拆成連結線的一定畫（連結線畫淡了，長度靠光帶）；
 * 二分音符以上的一定畫；譜上被截短的音至少要響一拍才畫，密的曲子才不會每個音都拖一條
 */
const RIBBON_LONG_Q = 8;
const RIBBON_CUT_Q = 4;
/** 連結線接下去的那一段（不是新的一下）淡一點；連結線本身也淡一點，長度交給光帶表示 */
const TIED_OPACITY = 0.5;
const TIE_ARC_OPACITY = 0.4;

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
    /** 長音光帶：底色（手的顏色）的不透明度、按住時填色的不透明度 */
    ribbon: 0.2,
    ribbonOn: 0.6,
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
    ribbon: 0.13,
    ribbonOn: 0.45,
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

/** 譜紙配色（鋼琴練習頁）：紙和墨，播放線是樂器色，綠、紅只留給彈對、彈錯，「下一個」是藍鉛筆 */
function scorePalette(): Colors {
  const { v, rgb } = readScoreColors(document.querySelector('.app') ?? document.documentElement);
  return {
    bg: v('paper'),
    line: v('rule'),
    bar: v('rule'),
    ledger: v('rule'),
    ink: v('ink'),
    treble: v('ink'),
    bass: v('ink'),
    past: v('rule'),
    on: v('inst'),
    glow: 'none',
    head: v('inst'),
    cursorGlow: 'none',
    spark: rgb('v-ok'),
    blend: 'source-over',
    num: v('faint'),
    finger: v('ink2'),
    ribbon: 0.16,
    ribbonOn: 0.5,
    hit: v('v-ok'),
    played: `rgba(${rgb('v-ok')},0.6)`,
    cur: 'none',
    ring: v('blue'),
    name: v('ink'),
    nameHalo: v('paper'),
    wrong: v('v-miss'),
  };
}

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
  /** 連結線接下去的那幾段（依開始時間排序）：不是新的一下，播放線經過時不亮綠色，直接變成彈過；也不放進 events */
  tied: { start: number; el: SVGElement | undefined }[];
  /** 長音光帶（依開始時間排序） */
  ribbons: Ribbon[];
  /** 最長的一條光帶（秒）：開始得比播放線早這麼多以上的一定已經彈過，每格只要看播放線附近的幾條 */
  ribbonSpan: number;
  /** 上次畫到哪：ribbons[0, past) 都已經畫成彈過；[past, hi) 之外沒有亮著的 */
  ribbonMark: { past: number; hi: number };
  /** 時間（秒）→ SVG 裡的 x（VexFlow 單位） */
  xAt: (sec: number) => number;
}

/** 一個音從符頭拉到真正結束的光帶：x1 是符頭右緣、x2 是結尾（VexFlow 單位），fill 是按住時填色的那條（用到才建） */
interface Ribbon {
  start: number;
  end: number;
  x1: number;
  x2: number;
  pitch: number;
  staff: StaffName;
  base: SVGRectElement;
  fill: SVGRectElement | null;
  color: string;
  c: Colors;
  state: RibbonState;
  /** 跟彈時按著這個鍵填到哪（VexFlow 單位）；還沒按過是 null */
  heldTo: number | null;
}
/**
 * null = 還沒彈到；on = 正在響（跟彈時是正在按著），填色到 x；part = 跟彈時按了一段就放開，填色停在放開的地方；past = 彈過，變淡
 */
type RibbonState = 'on' | 'part' | 'past' | null;

const SVG_NS = 'http://www.w3.org/2000/svg';
function ribbonRect(parent: Element, x: number, y: number, w: number, fill: string, opacity: number, pitch: number): SVGRectElement {
  const r = document.createElementNS(SVG_NS, 'rect');
  const attrs = { class: 'staff-ribbon', 'data-pitch': pitch, x: x.toFixed(1), y: (y - RIBBON_H / 2).toFixed(1), width: Math.max(0, w).toFixed(1), height: RIBBON_H, rx: RIBBON_H / 2, fill, opacity };
  for (const [k, v] of Object.entries(attrs)) r.setAttribute(k, String(v));
  parent.appendChild(r);
  return r;
}

/**
 * 每個音真正結束的位置（q）：key 是「開始 q:音高」。譜上每個譜表只有一個聲部，按住的音遇到同一譜表的下一個和弦就被截短，
 * 這裡從原本的音符（和 buildScore 同一套量化）找回真正的長度；同一個音高下一次彈之前一定結束。
 */
function sustainEnds(notes: Note[], timing: Timing): Map<string, number> {
  const byPitch = new Map<number, { start: number; end: number }[]>();
  for (const n of notes) {
    const q = quantizeNote(n, timing);
    const list = byPitch.get(n.pitch);
    if (list) list.push(q);
    else byPitch.set(n.pitch, [q]);
  }
  const out = new Map<string, number>();
  for (const [pitch, list] of byPitch) {
    list.sort((a, b) => a.start - b.start);
    for (let i = 0; i < list.length; i++) {
      const { start } = list[i];
      let next = Infinity;
      for (let j = i + 1; j < list.length; j++) if (list[j].start > start) { next = list[j].start; break; }
      const k = `${start}:${pitch}`;
      out.set(k, Math.max(out.get(k) ?? 0, Math.min(list[i].end, next)));
    }
  }
  return out;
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
  realEnds: Map<string, number>,
): Strip {
  // 滿版縮小譜時（fit），符頭、譜線、小節線都照同一個倍數畫，跟 .staff-lines 對齊
  const S = layout.scale;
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

  // 長音光帶的那一層：在小節線之後、音符之前，所以壓在符頭底下。音符排好版知道 y 之後才把光帶放進來
  const ribbonLayer = ctx.openGroup('staff-ribbons');
  ctx.closeGroup();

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

  // 連結線：同一個音被拆成兩段（跨小節或拆成兩個音符值）。長度已經由光帶表示，連結線和接下去的那段符頭都畫淡一點，
  // 才不會看起來像要再彈一下；符頭還是留著，小節裡的拍子才加得起來、譜也還是正確的譜
  const tieLayer = ctx.openGroup('staff-ties');
  tieLayer?.setAttribute('opacity', String(TIE_ARC_OPACITY));
  /** 連結線接下去的那幾段 */
  const continued = new Set<StaveNote>();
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
      continued.add(b.note);
      new StaveTie({ first_note: a.note, last_note: b.note, first_indices: idx.map(([k]) => k), last_indices: idx.map(([, k2]) => k2) })
        .setContext(ctx)
        .draw();
    }
  }
  ctx.closeGroup();

  // 長音光帶：從符頭拉到這個音真正結束的地方（不是譜上被截短、拆開的那一段）
  const ribbons: Ribbon[] = [];
  const barStarts = new Set(measures.map((m) => m.start));
  if (last) barStarts.add(last.start + last.length);
  /** 每個符頭（不是接下去的那段）亮綠色到什麼時候（秒）：和光帶一樣到音真正結束 */
  const heldUntil = new Map<StaveNote, number>();
  if (ribbonLayer) {
    for (const { ev, note, staff } of drawn) {
      if (!ev.pitches.length || continued.has(note)) continue;
      const pieceEnd = ev.start + ev.dur;
      const pitches = [...ev.pitches].sort((a, b) => a - b);
      // getYs 和 keys 的順序一樣是由低到高排的音，越低的音 y 越大
      const ys = note.getYs().slice().sort((a, b) => b - a);
      // 光帶從符頭右緣開始（空心的二分、全音符才不會被光帶透過去）
      const x1 = xOf(qSec(ev.start)) + note.getGlyphWidth() / 2 + 0.5;
      let until = pieceEnd;
      pitches.forEach((p, k) => {
        const end = realEnds.get(`${ev.start}:${p}`) ?? pieceEnd;
        until = Math.max(until, end);
        const len = end - ev.start;
        if (!ev.tie && len < RIBBON_LONG_Q && (end <= pieceEnd || len < RIBBON_CUT_Q)) return;
        // 剛好在小節開頭結束的音停在小節線前面，不要看起來像延到下一小節
        const x2 = xOf(qSec(end)) - (barStarts.has(end) ? BAR_GAP + 3 : RIBBON_GAP);
        if (x2 - x1 < RIBBON_GAP || ys[k] === undefined) return;
        ribbons.push({
          start: qSec(ev.start),
          end: qSec(end),
          x1,
          x2,
          pitch: p,
          staff,
          heldTo: null,
          base: ribbonRect(ribbonLayer, x1, ys[k], x2 - x1, c[staff], c.ribbon, p),
          fill: null,
          color: c[staff],
          c,
          state: null,
        });
      });
      heldUntil.set(note, qSec(until));
    }
    ribbons.sort((a, b) => a.start - b.start);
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

  // 連結線接下去的那段不是新的一下：不放進 events（不亮綠色、不放煙火、不對到跟彈的組、不是點譜面跳轉的目標）
  const events = drawn
    .filter((d) => d.ev.pitches.length > 0 && !continued.has(d.note))
    .map((d) => ({
      start: qSec(d.ev.start),
      end: heldUntil.get(d.note) ?? qSec(d.ev.start + d.ev.dur),
      el: d.note.getSVGElement(),
      staff: d.staff,
      heads: headsOf(d.ev, d.note, d.staff, xOf(qSec(d.ev.start)) * S, S),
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
  const tied = drawn
    .filter((d) => continued.has(d.note))
    .map((d) => {
      const el = d.note.getSVGElement();
      el?.classList.add('staff-tied');
      el?.setAttribute('opacity', String(TIED_OPACITY));
      return { start: qSec(d.ev.start), el };
    })
    .sort((a, b) => a.start - b.start);
  const ribbonSpan = ribbons.reduce((m, r) => Math.max(m, r.end - r.start), 0);
  return {
    width,
    lead,
    events,
    targets,
    lineY: (staff, line) => staves[staff].getYForNote(line) * S,
    tied,
    ribbons,
    ribbonSpan,
    ribbonMark: { past: 0, hi: 0 },
    xAt: xOf,
  };
}

/**
 * 光帶的狀態：null = 還沒彈到；on = 正在響，從符頭填綠色到 x（減少動態效果時整條直接亮，不跟著長）；
 * part = 跟彈時按了一段就放開：填色停在 x（放開的地方），不發光；past = 彈過，變淡。
 */
function paintRibbon(r: Ribbon, state: RibbonState, x: number) {
  if (state === r.state && state !== 'on' && state !== 'part') return;
  if (state === null) r.heldTo = null;
  r.state = state;
  const { c } = r;
  r.base.setAttribute('fill', state === 'past' ? c.past : r.color);
  r.base.classList.toggle('staff-ribbon-on', state === 'on');
  r.base.classList.toggle('staff-ribbon-part', state === 'part');
  r.base.classList.toggle('staff-ribbon-past', state === 'past');
  if (state !== 'on' && state !== 'part') {
    r.fill?.setAttribute('width', '0');
    return;
  }
  if (!r.fill) {
    r.fill = document.createElementNS(SVG_NS, 'rect');
    for (const a of ['x', 'y', 'height', 'rx']) r.fill.setAttribute(a, r.base.getAttribute(a)!);
    r.fill.setAttribute('class', 'staff-ribbon-fill');
    r.fill.setAttribute('fill', c.on);
    r.fill.setAttribute('opacity', String(c.ribbonOn));
    r.base.after(r.fill);
  }
  const full = r.x2 - r.x1;
  const w = reduceMotion?.matches && state === 'on' ? full : Math.max(0, Math.min(full, x - r.x1));
  r.fill.setAttribute('width', w.toFixed(1));
  r.fill.style.filter = state === 'on' && c.glow !== 'none' ? c.glow : '';
}

/** 第一條開始時間晚於 sec 的光帶的位置（二分搜尋） */
function firstAfter(rs: Ribbon[], sec: number): number {
  let lo = 0;
  let hi = rs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (rs[mid].start > sec) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** 每個符頭的音高、位置和 SVG 元素，由低到高。noteHeads 照建立時 keys 的順序（= ev.pitches 的順序） */
function headsOf(ev: ScoreEvent, note: StaveNote, staff: StaffName, cx: number, S: number): StaffHead[] {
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
  const S = layout.scale;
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
  /** 跟彈時譜上的音名（等你彈、按錯的音）寫字母還是唱名：跟「音名」設定，關掉時寫字母 */
  noteNames?: NoteNameStyle;
  /**
   * 跟彈的專注版面（外層用 CSS zoom 放大）：低音譜下面不留一大片空白；橫向疏密改成播放線右邊大約看得到 5–6 拍，
   * 不跟著放大倍數變稀（＋－縮放在這個版面看不到）
   */
  focus?: boolean;
  /** 目前的循環範圍（秒），畫在譜上 */
  loop?: { a: number; b: number } | null;
  /** 在譜上拖一段就循環那幾小節（貼齊小節線）；null = 取消。沒給就不能拖 */
  onLoop?: (range: { a: number; b: number } | null) => void;
  /** 用譜紙配色（--sc-*）；不給就是原本的配色 */
  score?: boolean;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  /** true：x 是畫面上的位置（停在播放線上）；false：x 是捲動內容裡的位置（跟著符頭往左流），畫的時候才減掉捲動量 */
  fixed: boolean;
}
/** 符頭上往外擴的一圈光。x 的意思同 Spark.fixed */
interface Ring {
  x: number;
  y: number;
  age: number;
  fixed: boolean;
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
export default function StaffView({ notes, timing, duration, position, onSeek, onBpm, practice = null, fitToBox = false, fingers = null, noteNames = 'letter', focus = false, loop = null, onLoop, score = false }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const clefRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  /** 使用者用 ＋－ 調的疏密（每秒幾 px）；專注版面不用這個，見下面的 pxPerSec */
  const [userPx, setUserPx] = useState(180);
  const [viewW, setViewW] = useState(800);
  const [clefW, setClefW] = useState(80);
  const [strip, setStrip] = useState<Strip | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lit = useRef<Map<SVGElement, 'on' | 'past' | 'cur'>>(new Map());
  /** 滑鼠所在位置會跳到的時間（秒），顯示成一條虛線讓人點之前就知道 */
  const [hover, setHover] = useState<number | null>(null);
  const theme = useTheme();
  // theme 換了 --sc-* 也跟著換，所以要重讀
  const c = useMemo(() => (score ? scorePalette() : PALETTE[theme]), [score, theme]);

  const measures = useMemo(() => buildScore(notes, timing), [notes, timing]);
  const realEnds = useMemo(() => sustainEnds(notes, timing), [notes, timing]);
  // 整首用同一個高度：捲動譜是一條連續的大譜表，取全曲最高、最低、兩行中間加線的最大值
  const fingerMap = useMemo(() => (fingers ? staffFingerMap(notes, fingers, timing) : null), [notes, fingers, timing]);
  const extent = useMemo(() => withFingerRoom(stripExtent(measures, timing.fifths), measures, fingerMap), [measures, timing.fifths, fingerMap]);
  const naturalH = useMemo(() => stripGeometry(extent).height, [extent]);
  const [fit, setFit] = useState(1);
  const layout = useMemo(() => (focus ? stripGeometry(extent, FOCUS_STRIP_SCALE * fit, FOCUS_PADS) : stripGeometry(extent, STRIP_SCALE * fit)), [extent, fit, focus]);
  // 專注版面的橫向疏密要用的：平均一拍幾秒、常見的最短音符間距（秒）
  const pace = useMemo(() => {
    if (!focus) return null;
    const qSec = (q: number) => beatToSec(timing, q / 4);
    const last = measures[measures.length - 1];
    const endQ = last ? last.start + last.length : 0;
    const secPerBeat = endQ > 0 ? (qSec(endQ) - qSec(0)) / (endQ / 4) : 0.5;
    const starts = (['treble', 'bass'] as const).map((staff) => measures.flatMap((m) => m[staff].filter((ev) => ev.pitches.length > 0).map((ev) => qSec(ev.start))));
    return { secPerBeat, shortGap: shortNoteGap(starts) };
  }, [focus, measures, timing]);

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
  // viewW 是放大前的寬度（外層的 CSS zoom 不影響），所以放大越多，每秒的 px 越少，畫面上看得到的拍數不變
  const pxPerSec = pace ? focusPxPerSec(viewW - origin, pace.secPerBeat, pace.shortGap) : userPx;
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
        setStrip(renderStrip(host, measures, timing, pxPerSec, duration, c, layout, fingerMap, realEnds));
        setError(null);
      } catch (e) {
        console.error(e);
        setError('這首曲子排版失敗了');
      }
    }, 0);
    return () => clearTimeout(id);
  }, [measures, timing, pxPerSec, duration, c, layout, fingerMap, realEnds]);

  // 位置一變（播放、拖進度條、點譜面）譜面就對齊到游標，游標本身不動。
  // 點譜面跳轉時用平滑捲動：直接瞬移的話，剛點的音會從滑鼠底下消失，看不出跳去哪
  const glide = useRef(false);

  // 在譜上拖一段就循環那幾小節（只有給了 onLoop 才有；沒給時下面的 DOM、class、事件都和以前一樣）
  const loopable = !!onLoop;
  const lastBar = measures[measures.length - 1];
  const scoreEnd = lastBar ? beatToSec(timing, (lastBar.start + lastBar.length) / 4) : 0;
  const bounds = useMemo(() => (loopable ? barBounds(timing, duration, scoreEnd) : []), [loopable, timing, duration, scoreEnd]);
  const loopGeom: LoopGeometry = {
    bounds,
    clefW,
    viewW,
    origin,
    pxPerSec,
    barGap: BAR_GAP * layout.scale,
    endSec: Math.max(scoreEnd, bounds[bounds.length - 1] ?? 0),
    position,
  };
  const staffLoop = useStaffLoop({
    scrollRef,
    geometry: loopGeom,
    loop,
    onLoop,
    onDragStart: () => setHover(null),
    onWillSeek: () => {
      glide.current = true;
    },
  });
  const unit = useScreenUnit(scrollRef, loopable, viewW);

  useEffect(() => {
    const el = scrollRef.current;
    // 正在拖循環、已經捲到邊緣外面：放開才跟上播放位置
    if (!el || staffLoop.holding.current) return;
    if (glide.current) el.scrollTo({ left: position * pxPerSec, behavior: 'smooth' });
    else el.scrollLeft = position * pxPerSec;
    glide.current = false;
    // holding 是 ref，不用列
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, pxPerSec, viewW, strip]);

  // 跟彈：每一組對到譜上的符頭（一個一個符頭對，和弦可以分在兩行譜、量化後可以偏左偏右一點）
  const match = useMemo(() => (strip && practice ? matchHeads(strip.events, practice.steps, practice.hand) : null), [strip, practice]);
  const step = practice?.current ?? null;
  /** 等待模式、播放線停在這一組等你彈 */
  const waiting = !!(practice && step && !(practice instanceof RhythmPractice) && position >= step.waitAt - 1e-3);
  const curHeads = waiting && match ? (match.stepHeads[practice!.idx] ?? []) : null;

  /** 等待模式彈完一組，畫面可能還在追（waitClock.ts）：符頭的顏色不等畫面，彈完的那一組馬上算到了 */
  const litPos =
    practice && !(practice instanceof RhythmPractice) && practice.idx > practice.startStep ? Math.max(position, practice.steps[practice.idx - 1].waitAt) : position;

  // 正在響的音變綠、彈過的音變淡。跟彈停著等的那一組維持原本的顏色（cur），彈對的符頭才一個一個變綠
  useEffect(() => {
    if (!strip) return;
    const prev = lit.current;
    const now = new Map<SVGElement, 'on' | 'past' | 'cur'>();
    for (const ev of strip.events) {
      if (ev.start > litPos + 1e-3) break;
      if (ev.el) now.set(ev.el, ev.end > litPos + 1e-3 ? 'on' : 'past');
    }
    // 連結線接下去的那段不是新的一下：不亮綠色，播放線經過就算彈過
    for (const t of strip.tied) {
      if (t.start > litPos + 1e-3) break;
      if (t.el) now.set(t.el, 'past');
    }
    // 譜上的音對齊到拍子，這一組有的符頭會在播放線右邊一點點：一樣算這一組
    for (const h of curHeads ?? []) if (h.note) now.set(h.note, 'cur');
    for (const [el, cls] of prev) if (now.get(el) !== cls) el.classList.remove(cls);
    for (const [el, cls] of now) if (prev.get(el) !== cls) el.classList.add(cls);
    lit.current = now;
  }, [strip, litPos, curHeads]);

  // 長音光帶：只看播放線附近的那幾條（開始得比播放線早超過最長一條的，一定已經彈過），密的曲子每格才不會掃過全部。
  // 正在響的每一格都要重填到播放線，其他的只在狀態變了才動。
  // 跟彈時，正在練的那隻手的光帶跟著琴鍵：按著這個音才往前填，放開就停在放開的地方（另一隻手照播放位置填）
  const held = practice?.held;
  const ribbonOwner = useRef<{ strip: Strip | null; practice: Practice | null }>({ strip: null, practice: null });
  const heldKey = held ? [...held].sort((a, b) => a - b).join(',') : '';
  useEffect(() => {
    if (!strip) return;
    const rs = strip.ribbons;
    const mark = strip.ribbonMark;
    const p = position + 1e-3;
    const hi = firstAfter(rs, p);
    const lo = Math.min(hi, firstAfter(rs, p - strip.ribbonSpan - 1e-3));
    const x = strip.xAt(position);
    const hand = practice?.hand;
    // 換了一次練習：上一輪按著填到哪不算數
    if (ribbonOwner.current.strip !== strip || ribbonOwner.current.practice !== practice) {
      for (const r of rs) r.heldTo = null;
      ribbonOwner.current = { strip, practice };
    }
    const followsKeys = (r: Ribbon) => !!held && (hand === 'both' || (hand === 'right') === (r.staff === 'treble'));
    for (let i = hi; i < mark.hi; i++) paintRibbon(rs[i], null, x);
    for (let i = mark.past; i < lo; i++) paintRibbon(rs[i], 'past', x);
    for (let i = lo; i < hi; i++) {
      const r = rs[i];
      if (r.end <= p) paintRibbon(r, 'past', x);
      else if (!followsKeys(r)) paintRibbon(r, 'on', x);
      else {
        // 播放位置往回跳（重新開始、往回拖、循環回到 A）：比播放線右邊的填色是上一輪的，不算
        if (r.heldTo !== null && r.heldTo > x + 0.5) r.heldTo = null;
        if (held!.has(r.pitch)) {
          r.heldTo = Math.max(r.heldTo ?? r.x1, x);
          paintRibbon(r, 'on', r.heldTo);
        } else paintRibbon(r, r.heldTo === null ? null : 'part', r.heldTo ?? x);
      }
    }
    mark.past = lo;
    mark.hi = hi;
    // heldKey：按著的鍵變了（例如等你彈時放開長音）也要重畫；held 本身是同一個物件
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strip, position, practice, heldKey]);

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
    // 跟彈的火花跟著符頭：譜面往左流（彈完這一組、播放繼續）時一起移，不會留在播放線上往右飄
    const scroll = scrollRef.current?.scrollLeft ?? 0;
    const ox = (p: { fixed: boolean }) => (p.fixed ? 0 : -scroll);
    g.globalCompositeOperation = col.blend;
    let keep = 0;
    for (const r of f.rings) {
      r.age += dt;
      if (r.age >= RING_SEC) continue;
      f.rings[keep++] = r;
      const t = r.age / RING_SEC;
      const rad = 7 + 22 * t;
      const x = r.x + ox(r);
      const rg = g.createRadialGradient(x, r.y, 0, x, r.y, rad);
      rg.addColorStop(0, `rgba(${col.spark},${0.75 * (1 - t) * (1 - t)})`);
      rg.addColorStop(1, `rgba(${col.spark},0)`);
      g.fillStyle = rg;
      g.fillRect(x - rad, r.y - rad, rad * 2, rad * 2);
      // 外面再擴散一圈細細的光環
      g.strokeStyle = `rgba(${col.spark},${0.8 * (1 - t)})`;
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(x, r.y, 9 + 26 * t, 0, TAU);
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
      g.arc(q.x + ox(q), q.y, q.size * (0.5 + 0.5 * a), 0, TAU);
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
    // x、y：符頭的位置（px）。fixed = false 時 x 是捲動內容裡的位置，跟著譜往左流；true 時是畫面上的位置
    const burst = (x: number, y: number, fixed = false) => {
      f.rings.push({ x, y, age: 0, fixed });
      for (let i = 0; i < 9 && f.sparks.length < MAX_SPARKS; i++) {
        const ang = Math.random() * TAU;
        const speed = 35 + Math.random() * 110;
        const max = 0.3 + Math.random() * 0.45;
        f.sparks.push({ x, y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed - 20, life: max, max, size: 0.9 + Math.random() * 1.4, fixed });
      }
    };
    /** 譜的 SVG 在捲動內容裡的左邊 */
    const svgLeft = origin - strip.lead;
    if (practice) {
      // 練習：這一組彈完（idx 前進一格）才放，只放要彈的那幾個音，放在對到的符頭上（不是播放線上：符頭可以量化得偏一點）
      if (!same || !prevStep || practice.idx !== prevIdx + 1 || !practice.advancedByPlaying) return;
      const got = practice.playedIn(prevIdx);
      const heads = match?.stepHeads[prevIdx];
      if (heads?.length) {
        for (const h of heads) if (got.includes(h.pitch)) burst(svgLeft + h.x, h.y);
      } else {
        // 對不到符頭（例如被連結線接著）：退回這一組時間附近的音符
        for (const ev of strip.events) {
          if (ev.start > prevStep.waitAt + QUANT_SLACK) break;
          if (ev.start < prevStep.time - QUANT_SLACK) continue;
          ev.pitches.forEach((pitch, i) => got.includes(pitch) && burst(origin + ev.start * pxPerSec, ev.ys[i]));
        }
      }
    } else {
      const d = position - prev;
      if (d <= 0 || d >= JUMP_SEC) return;
      for (const ev of strip.events) {
        if (ev.start > position) break;
        // 一般播放：音符碰到播放線那一下，火花留在播放線上
        if (ev.start > prev) for (const y of ev.ys) burst(origin, y, true);
      }
    }
    if ((f.sparks.length || f.rings.length) && !f.raf) f.raf = requestAnimationFrame(runFx);
  });

  /** 滑鼠位置對應的跳轉目標：最靠近的音或小節開頭（不會停在兩個音中間）；在譜號區上回傳 null */
  function targetAt(clientX: number): number | null {
    const el = scrollRef.current!;
    const r = el.getBoundingClientRect();
    // 外層用 CSS zoom 放大（「畫面」大小、跟彈的專注版面）時，畫面上的 px 要換回譜自己的 px
    const x = (clientX - r.left) / (el.offsetWidth > 0 ? r.width / el.offsetWidth : 1);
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
    setUserPx(next);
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
          五線譜 <span className="muted small hint">譜面往左流到{score ? '播放線' : '綠線'}時彈奏，點譜面可以跳到該位置</span>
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
          className={loopable ? 'roll-scroll staff-loopable' : 'roll-scroll'}
          ref={scrollRef}
          onClick={(e) => {
            if (loopable && staffLoop.takeClick()) return;
            seekAt(e.clientX);
          }}
          onMouseMove={(e) => setHover(loopable && (staffLoop.busy() || (e.target as Element).closest('.staff-loop-handle, .staff-loop-clear')) ? null : targetAt(e.clientX))}
          onMouseLeave={() => setHover(null)}
          {...(staffLoop.enabled ? { ...staffLoop.handlers, style: { touchAction: 'none' } } : null)}
        >
          <div style={{ width: contentW, height: layout.height, position: 'relative' }}>
            {loopable && <LoopBand state={staffLoop} geometry={loopGeom} top={layout.cursorTop} height={layout.cursorHeight} lineYs={layout.staffLineYs} lineColor={c.line} unit={unit} />}
            <div ref={stripRef} className="staff-svg" style={{ left: origin - (strip?.lead ?? LEAD) }} />
            {strip && practice && match && (
              <StaffFeedback
                practice={practice}
                match={match}
                waiting={waiting}
                rhythm={practice instanceof RhythmPractice ? practice : null}
                position={position}
                xAt={(sec) => strip.lead + sec * pxPerSec}
                left={origin - strip.lead}
                width={strip.width}
                height={layout.height}
                gap={10 * layout.scale}
                stepX={strip.lead + (step?.waitAt ?? 0) * pxPerSec}
                fifths={timing.fifths}
                nameStyle={noteNames}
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
            {loopable && <LoopControls state={staffLoop} geometry={loopGeom} midY={(layout.staffLineYs[4] + layout.staffLineYs[5]) / 2} unit={unit} />}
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
 * 數字疊在符桿／符頭外面，所以直接加在原本算好的空間上。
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
  const up = t ? t * FINGER_ROW + 5 : 0;
  const down = b ? b * FINGER_ROW + 5 : 0;
  return {
    ...extent,
    above: extent.above + up,
    below: extent.below + down,
    fingerAbove: up,
    fingerBelow: down,
  };
}

function clampBpm(v: number) {
  return Math.max(30, Math.min(260, Number.isFinite(v) ? Math.round(v) : 120));
}
