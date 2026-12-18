import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Note } from './engine';
import type { Practice } from '@arpeglow/midi-core/practice'; // pragma: allowlist secret
import { RhythmPractice } from '@arpeglow/midi-core/rhythm'; // pragma: allowlist secret
import { stringInstrument, type PracticeMethod } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import { gameScore, sectionAccuracy, type GameJudgement } from '@arpeglow/midi-core/gameScore'; // pragma: allowlist secret
import { useTheme } from '../theme';
import { stagePalette, stageVars } from '../instrumentPalette';
import { defaultShowFingers, fingerSong, noteGroups, saveShowFingers, storedShowFingers, type Fingering } from './instrumentNotes';
import { useStringOpen } from '../ukuleleStrings';
import { pitchName } from './Fretboard';
import {
  burstProgress,
  chordMarks,
  fingerTone,
  formatDelta,
  fxLive,
  judgeAlpha,
  judgeLabel,
  judgementsOf,
  JUDGE_FADE_MS,
  JUDGE_HOLD_MS,
  JudgeTracker,
  mapSteps,
  type JudgeFx,
  hitLineX,
  laneRingR,
  LANE_GUTTER as GUTTER,
  LANE_PAD_BOTTOM as PAD_BOTTOM,
  LANE_PAD_TOP as PAD_TOP,
} from './tabLaneGame';

/**
 * canvas 不吃 CSS 變數，深淺色各一組。
 * 圓球、手指小圓的顏色只代表手指（見 tabLaneGame 的 FINGER_TONES）；判定用亮度、形狀、文字。
 * 下面這組是跑道的中性色（底、弦、字）；
 * 判定線的光、判定區那一欄、目標圈、和弦名稱用樂器色（instrumentPalette，照這條跑道的 instrument，不看頁面）。
 */
const PALETTE = {
  dark: {
    bgTop: '#0a0c10',
    bgBottom: '#0e1118',
    gutter: '#0a0c10',
    stringTop: '#3a4152',
    stringLow: '#454d60',
    beat: 'rgba(255,255,255,0.05)',
    label: '#e7e9ef',
    muted: '#8d95a8',
    time: '#5b6377',
    chip: '#161a22',
    chipBorder: '#333a49',
    guide: '#2c3240',
    ink: '#ffffff',
    inkGlow: 'rgba(255,255,255,0.55)',
    badgeBg: '#0e1014',
    warn: '#f59e0b',
  },
  light: {
    bgTop: '#fbfbfe',
    bgBottom: '#eef0f7',
    gutter: '#f6f7fb',
    stringTop: 'rgba(23,26,35,0.22)',
    stringLow: 'rgba(23,26,35,0.3)',
    beat: 'rgba(23,26,35,0.06)',
    label: '#171a23',
    muted: '#5e6678',
    time: '#5e6678',
    chip: '#ffffff',
    chipBorder: '#c9cede',
    guide: '#d6dae5',
    ink: '#171a23',
    inkGlow: 'rgba(106,70,245,0.35)',
    badgeBg: '#ffffff',
    warn: '#b45309',
  },
};

interface Props {
  instrument: 'guitar' | 'ukulele';
  /** 編好的旋律或和弦（跟指板、跟彈判定同一份） */
  notes: Note[];
  /** 整首的指法（跟指板同一份）。沒給就自己算 */
  fingering?: Fingering | null;
  /** 播放位置（秒）：走到左邊判定線的時間 */
  position: number;
  /** 每秒幾 px，跟瀑布共用同一個設定 */
  pxPerSec: number;
  practice?: Practice | null;
  /** 練習正停著等使用者彈：要彈的那組會呼吸 */
  waiting?: boolean;
  /** 被全譜蓋住看不到：不畫 */
  paused?: boolean;
  /** 練法：使用者沒按過「顯示手指」時，旋律預設顯示手指 */
  method?: PracticeMethod;
  /** 曲子的段落（循環練習的切法）：資訊列顯示「這一段」的準確率。沒給就算整次練習 */
  sections?: readonly { start: number; end: number }[];
  /** 判定線現在的 x（px，從跑道左緣算）：尺寸變了就回報，光軌的球從同一個位置飛上去 */
  onHitLine?: (x: number) => void;
}

/** 還有多久會到判定線的音，那根弦的目標圈會亮起來（秒） */
const ARRIVE_SEC = 0.6;
const TAU = Math.PI * 2;
const reduceMotion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

/** 預先畫好的圓形光暈（中心亮到邊緣透明），貼的時候用 globalAlpha 調強弱，每格不用 shadowBlur */
const GLOW = 96;
const glowSprites = new Map<string, HTMLCanvasElement>();
function glowSprite(rgb: string): HTMLCanvasElement {
  let cv = glowSprites.get(rgb);
  if (cv) return cv;
  cv = document.createElement('canvas');
  cv.width = cv.height = GLOW;
  const g = cv.getContext('2d')!;
  const grad = g.createRadialGradient(GLOW / 2, GLOW / 2, 0, GLOW / 2, GLOW / 2, GLOW / 2);
  grad.addColorStop(0, `rgba(${rgb},0.85)`);
  grad.addColorStop(0.45, `rgba(${rgb},0.35)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, GLOW, GLOW);
  glowSprites.set(rgb, cv);
  return cv;
}

/**
 * 吉他、烏克麗麗的 TAB 跑道（節奏遊戲）：弦橫著排（1 弦在最上面，跟六線譜一樣），
 * 音符是發光的圓球，裡面寫第幾品、顏色是手指；從右往左滑到左邊 18% 的判定線時彈。
 * 判完的組在判定區顯示「準／早／晚／漏掉」和時間差，彈中時目標圈爆開一下，漏掉的音變暗滑過去。
 * 等待模式彈對才會往下走，所以彈完一組不寫字，只有爆開的圈（減少動態效果時是一圈不動的圈）。
 */
export function TabLane({ instrument, notes, fingering = null, position, pxPerSec, practice = null, waiting = false, paused = false, method, sections, onHitLine }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 720, h: 220 });
  const theme = useTheme();
  /** 使用者按過「顯示手指」的選擇；沒按過是 null，照練法決定 */
  const [fingerChoice, setFingerChoice] = useState<boolean | null>(storedShowFingers);
  const showFingers = fingerChoice ?? defaultShowFingers(method);
  const toggleFingers = () => {
    const next = !showFingers;
    setFingerChoice(next);
    saveShowFingers(next);
  };
  /** 空弦音高：烏克麗麗低音 G 時 4 弦是 G3 */
  const tuning = useStringOpen(instrument);
  const fingered = useMemo(() => fingering ?? fingerSong(notes, instrument, tuning), [fingering, notes, instrument, tuning]);
  const spots = fingered.spots;
  /** 跟同一組其他音一起按不下去的音：畫在最接近的弦上，用 ✕ 標出來 */
  const unplaced = fingered.unplaced;
  /** 一根弦一次只響一個音：下一個音在同一根弦上開始時，前一個的延音就畫到那裡為止 */
  const ends = useMemo(() => {
    const out = new Map<Note, number>();
    const last = new Map<number, Note>();
    for (const n of notes) {
      const spot = spots.get(n);
      if (!spot) continue;
      const prev = last.get(spot.string);
      if (prev && prev.start < n.start) out.set(prev, Math.min(out.get(prev)!, n.start));
      out.set(n, n.start + n.duration);
      last.set(spot.string, n);
    }
    return out;
  }, [notes, spots]);
  /** 和弦名稱（三個音以上的組認得出和弦才標；旋律沒有） */
  const chords = useMemo(() => chordMarks(noteGroups(notes).map((grp) => ({ start: grp[0].start, pitches: grp.map((n) => n.pitch) }))), [notes]);
  const inst = stringInstrument(instrument, tuning);
  /** 烏克麗麗低音 G：4 弦比 3 弦低，弦名寫「低G」 */
  const lowG = instrument === 'ukulele' && !!inst && inst.open[0] < inst.open[1];

  const rhythm = practice instanceof RhythmPractice;
  /** 每個音屬於哪一組（判定是一組一組給的） */
  const stepMap = useMemo(() => (practice ? mapSteps(notes, practice.steps, (n) => practice.plays(n)) : null), [notes, practice]);
  // 練習物件是就地改的：每次畫面更新（usePractice 判完一組會 bump）重新讀一次判定
  const judgements: GameJudgement[] = practice ? judgementsOf(practice, rhythm) : [];
  const score = gameScore(judgements);
  const lastJudged = judgements[judgements.length - 1];
  const sectionAt = lastJudged?.time ?? position;
  const section = sections?.find((sec) => sectionAt >= sec.start - 1e-6 && sectionAt < sec.end - 1e-6);
  const accuracy = practice ? sectionAccuracy(judgements, section ?? { start: -Infinity, end: Infinity }) : null;

  const latest = useRef({ notes, position, pxPerSec, practice, waiting, paused, size, theme, spots, ends, unplaced, showFingers, chords, stepMap, judgements });
  latest.current = { notes, position, pxPerSec, practice, waiting, paused, size, theme, spots, ends, unplaced, showFingers, chords, stepMap, judgements };
  const raf = useRef(0);
  const clearTimer = useRef(0);
  const tracker = useRef(new JudgeTracker());
  /** 判定區現在顯示的判定（字、爆開的圈） */
  const fx = useRef<JudgeFx | null>(null);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 判定線的位置跟畫的時候同一個算法（hitLineX），尺寸變了才回報
  const hitPx = inst ? hitLineX(size.w, laneRingR(size.h, inst.open.length)) : null;
  useEffect(() => {
    if (hitPx !== null) onHitLine?.(hitPx);
  }, [hitPx, onHitLine]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = devicePixelRatio || 1;
    cv.width = Math.round(size.w * dpr);
    cv.height = Math.round(size.h * dpr);
  }, [size]);

  const drawRef = useRef<(now: number) => void>(() => {});
  drawRef.current = (now: number) => {
    const s = latest.current;
    const cv = canvasRef.current;
    if (!cv || !inst || s.paused) return;
    const { w: W, h: H } = s.size;
    const dpr = devicePixelRatio || 1;
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalAlpha = 1;
    g.shadowBlur = 0;
    const c = PALETTE[s.theme];
    /** 樂器色：判定線的光、判定區、目標圈、和弦名稱（圓球、手指、判定字不用） */
    const tint = stagePalette(instrument, s.theme);
    const still = !!reduceMotion?.matches;
    const pulse = still ? 1 : 0.5 + 0.5 * Math.sin((now / 1000) * TAU * 1.5);
    const p = s.practice;
    const isRhythm = p instanceof RhythmPractice;

    // 新判完的組：放到判定區（第一次看到這個練習物件時不放，免得把舊的判定全放一次）
    if (p) {
      const fresh = tracker.current.update(p, s.judgements);
      const last = fresh[fresh.length - 1];
      if (last) fx.current = { index: last.index, kind: last.verdict as JudgeFx['kind'], deltaMs: last.deltaMs ?? null, at: now };
    } else {
      tracker.current.update(null, []);
      fx.current = null;
    }

    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, c.bgTop);
    bg.addColorStop(1, c.bgBottom);
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    const rows = inst.open.length;
    const rowH = (H - PAD_TOP - PAD_BOTTOM) / rows;
    // 顯示第 row 列 = 第 open.length-1-row 根弦（最細的在上面）
    const yOfString = (stringIndex: number) => PAD_TOP + (rows - 1 - stringIndex + 0.5) * rowH;
    const ringR = laneRingR(H, rows);
    const orbR = Math.max(10, Math.round(ringR * 0.86));
    const playX = hitLineX(W, ringR);
    const xOf = (t: number) => playX + (t - s.position) * s.pxPerSec;
    const tLeft = s.position - (playX - GUTTER) / s.pxPerSec;
    const tRight = s.position + (W - playX) / s.pxPerSec;

    // 判定區那一欄（樂器色的淡底）
    g.fillStyle = tint.hitCol;
    g.fillRect(playX - ringR - 12, PAD_TOP, (ringR + 12) * 2, H - PAD_TOP);

    // 每秒一條直線，跟著音符往左移，看得出速度
    g.font = '10px system-ui';
    for (let sec = Math.ceil(tLeft); sec <= tRight; sec++) {
      const x = Math.round(xOf(sec));
      if (x < GUTTER) continue;
      g.fillStyle = c.beat;
      g.fillRect(x, PAD_TOP, 1, H - PAD_TOP);
      if (sec % 5 === 0) {
        g.fillStyle = c.time;
        g.fillText(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`, x + 3, H - 3);
      }
    }

    // 和弦名稱：上面一條小方塊，往下一條虛線；過了判定線變淡
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '700 13px system-ui';
    for (const m of s.chords) {
      if (m.time > tRight + 1) break;
      const x = Math.round(xOf(m.time));
      if (x < GUTTER + 12 || x > W + 40) continue;
      g.globalAlpha = x < playX - 8 ? 0.35 : 1;
      g.strokeStyle = c.guide;
      g.lineWidth = 1;
      g.setLineDash([4, 4]);
      g.beginPath();
      g.moveTo(x + 0.5, PAD_TOP);
      g.lineTo(x + 0.5, H);
      g.stroke();
      g.setLineDash([]);
      const tw = Math.max(24, g.measureText(m.name).width + 16);
      g.fillStyle = c.chip;
      g.strokeStyle = c.chipBorder;
      g.beginPath();
      g.roundRect(x - tw / 2, 4, tw, PAD_TOP - 8, 6);
      g.fill();
      g.stroke();
      g.fillStyle = tint.text;
      g.fillText(m.name, x, PAD_TOP / 2 + 0.5);
    }
    g.globalAlpha = 1;

    // 弦：越粗的弦越亮一點
    for (let i = 0; i < rows; i++) {
      const fromTop = rows - 1 - i;
      g.fillStyle = fromTop < rows / 2 ? c.stringTop : c.stringLow;
      const th = 1.5 + fromTop * (instrument === 'guitar' ? 0.4 : 0.3);
      g.fillRect(GUTTER, Math.round(yOfString(i) - th / 2), W - GUTTER, th);
    }

    const step = p?.current ?? null;
    const stepOf = s.stepMap?.stepOf;
    /** 第 i 組的結果：節奏模式看 result；等待模式 idx 之前的都彈完了 */
    const verdictOf = (i: number | undefined): string | null => {
      if (!p || i === undefined) return null;
      if (isRhythm) return (p as RhythmPractice).result(i)?.verdict ?? null;
      return i < p.idx ? 'hit' : null;
    };

    // 目標圈：每根弦一個；那根弦快有音到（或正在等它）就亮起來、呼吸
    const arriving = new Set<number>();
    for (const n of s.notes) {
      if (n.start > s.position + ARRIVE_SEC) break;
      if (n.start < s.position - 0.15) continue;
      const spot = s.spots.get(n);
      if (!spot || (p && !p.plays(n))) continue;
      if (verdictOf(stepOf?.get(n)) !== null) continue;
      arriving.add(spot.string);
    }
    if (p && step && s.waiting) {
      for (const n of s.stepMap?.notesOf[p.idx] ?? []) {
        const spot = s.spots.get(n);
        if (spot) arriving.add(spot.string);
      }
    }
    for (let i = 0; i < rows; i++) {
      const hot = arriving.has(i);
      g.globalAlpha = hot ? 0.45 + 0.55 * pulse : 1;
      g.strokeStyle = hot ? `rgb(${tint.targetHot})` : tint.targetRing;
      g.lineWidth = hot ? 2.5 : 1.5;
      g.beginPath();
      g.arc(playX, yOfString(i), ringR, 0, TAU);
      g.stroke();
    }
    g.globalAlpha = 1;

    // 判定線：接近白的細線加一圈樂器色的光（畫在音符下面，停在線上的圓球才看得到品數）
    const glowW = 22;
    const lg = g.createLinearGradient(playX - glowW, 0, playX + glowW, 0);
    lg.addColorStop(0, `rgba(${tint.hitGlow},0)`);
    lg.addColorStop(0.5, `rgba(${tint.hitGlow},0.28)`);
    lg.addColorStop(1, `rgba(${tint.hitGlow},0)`);
    g.fillStyle = lg;
    g.fillRect(playX - glowW, PAD_TOP - 6, glowW * 2, H - PAD_TOP + 6);
    g.fillStyle = tint.hitLine;
    g.fillRect(playX - 1.5, PAD_TOP - 6, 3, H - PAD_TOP + 6);

    const barH = Math.max(5, Math.min(10, orbR * 0.42));
    const fretFont = `800 ${Math.round(orbR * 0.95)}px system-ui`;
    const badgeR = Math.max(8, Math.round(orbR * 0.45));
    const badgeFont = `700 ${Math.max(11, Math.round(badgeR * 1.3))}px system-ui`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';

    /** 按不下去的音：放在音高最接近（空弦不高於它）的那根弦，虛線圓加 ✕，不寫品數 */
    const drawUnplaced = (n: Note) => {
      let row = 0;
      let gap = Infinity;
      inst.open.forEach((open, i) => {
        const d = n.pitch - open;
        if (d >= 0 && d < gap) {
          gap = d;
          row = i;
        }
      });
      const x = xOf(n.start);
      if (x < GUTTER + orbR || x > W + orbR) return;
      const y = yOfString(row);
      g.globalAlpha = 0.9;
      g.strokeStyle = c.warn;
      g.lineWidth = 1.5;
      g.setLineDash([3, 3]);
      g.beginPath();
      g.arc(x, y, orbR, 0, TAU);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = c.warn;
      g.font = fretFont;
      g.fillText('✕', x, y + 0.5);
    };

    for (const n of s.notes) {
      if (n.start > tRight + 0.5) break; // notes 依開始時間排序
      const spot = s.spots.get(n);
      if (!spot) {
        if (s.unplaced.has(n)) drawUnplaced(n);
        continue;
      }
      const end = s.ends.get(n) ?? n.start + n.duration;
      if (end < tLeft) continue;
      const y = yOfString(spot.string);
      const x0 = xOf(n.start);
      const x1 = Math.max(x0 + 4, xOf(end));
      const sounding = n.start <= s.position && end > s.position;
      const { tone, open } = fingerTone(s.theme, spot.fret, spot.finger);
      const verdict = verdictOf(stepOf?.get(n));

      let alpha = 1;
      let glow = 0.55;
      let target = false;
      let partHit = false;
      if (p && !p.plays(n)) {
        // 另一隻手（或不用彈）的音
        alpha = 0.3;
        glow = 0;
      } else if (verdict === 'missed') {
        // 漏掉：變暗滑過去，不發光
        alpha = 0.28;
        glow = 0;
      } else if (verdict !== null) {
        // 彈中了：過了判定線就淡掉（光留在判定區爆開的圈）
        const past = Math.max(0, playX - x0);
        alpha = sounding ? 0.9 : Math.max(0, 1 - past / (ringR * 2.5));
        glow = sounding ? 0.9 : 0.3;
      } else if (p && step && n.start >= step.time - 1e-6 && n.start <= step.waitAt + 1e-6) {
        // 現在這一組：還沒彈的會呼吸，已經按到的外面套一圈
        target = true;
        partHit = p.hit.has(n.pitch);
        glow = 0.6 + 0.4 * pulse;
      } else if (!p && sounding) {
        glow = 0.9;
      } else if (!p && x0 < playX - 2) {
        // 沒在練：走過頭的音淡掉
        alpha = Math.max(0.25, 1 - (playX - x0) / (ringR * 3));
      }
      if (alpha <= 0.01) continue;

      // 延音：沿著弦的一條
      const left = Math.max(GUTTER, x0);
      if (x1 > left) {
        g.globalAlpha = alpha * 0.5;
        g.fillStyle = tone.fill;
        g.beginPath();
        g.roundRect(left, y - barH / 2, x1 - left, barH, barH / 2);
        g.fill();
      }

      // 品數：音還在響（或正在等它）就停在判定線上，看得到現在按哪一格
      const bx = sounding || target ? Math.max(playX, x0) : x0;
      if (bx < GUTTER + orbR) continue;
      if (glow > 0) {
        // 淺色背景上光暈只要一點點（不然像一團灰）；空弦的光更淡
        const gr = orbR * 2.6;
        g.globalAlpha = alpha * glow * (s.theme === 'light' ? 0.4 : 1) * (open ? 0.45 : 1);
        g.drawImage(glowSprite(tone.rgb), bx - gr, y - gr, gr * 2, gr * 2);
      }
      g.globalAlpha = alpha;
      g.beginPath();
      g.arc(bx, y, open ? orbR - 1.5 : orbR, 0, TAU);
      if (open) {
        // 空弦：空心圈寫 0
        g.fillStyle = c.bgTop;
        g.fill();
        g.strokeStyle = tone.fill;
        g.lineWidth = 3;
        g.stroke();
      } else {
        g.fillStyle = tone.fill;
        g.fill();
      }
      if (partHit) {
        g.strokeStyle = c.ink;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(bx, y, orbR + 4, 0, TAU);
        g.stroke();
      }
      g.fillStyle = tone.text;
      g.font = fretFont;
      g.fillText(String(spot.fret), bx, y + 1);
      // 手指：圓球右下角一個小圓，寫 1–4（空弦不寫）
      if (s.showFingers && spot.finger > 0) {
        const bx2 = bx + orbR * 0.72;
        const by2 = y + orbR * 0.72;
        g.fillStyle = c.badgeBg;
        g.strokeStyle = tone.fill;
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(bx2, by2, badgeR, 0, TAU);
        g.fill();
        g.stroke();
        g.fillStyle = tone.fill;
        g.font = badgeFont;
        g.fillText(String(spot.finger), bx2, by2 + 0.5);
      }
    }
    g.globalAlpha = 1;

    // 判定：爆開的圈（彈中才有，減少動態效果時不放）、判定字與時間差
    const judgeRows = (index: number) => {
      const ys: number[] = [];
      for (const n of s.stepMap?.notesOf[index] ?? []) {
        const spot = s.spots.get(n);
        if (spot) ys.push(yOfString(spot.string));
      }
      return ys.length ? ys : [PAD_TOP + (H - PAD_TOP - PAD_BOTTOM) / 2];
    };
    const drawJudge = (text: string, sub: string, y: number, alpha: number, strong: boolean, dim: boolean) => {
      const size = Math.round(Math.max(16, Math.min(34, rowH * 0.85)));
      // 左邊放得下就靠著目標圈的左邊；太窄（手機）改放在判定線上方那一條
      const side = playX - ringR - 10 - GUTTER >= size * 2.2;
      g.globalAlpha = alpha;
      g.textBaseline = 'middle';
      if (side) {
        const tx = playX - ringR - 10;
        const ty = sub ? y - size * 0.22 : y;
        g.textAlign = 'right';
        g.font = `900 ${size}px system-ui`;
        if (strong && !still) {
          g.shadowColor = c.inkGlow;
          g.shadowBlur = 16;
        }
        g.fillStyle = dim ? c.muted : c.ink;
        g.fillText(text, tx, ty);
        g.shadowBlur = 0;
        if (sub) {
          g.font = '600 13px system-ui';
          g.fillStyle = c.label;
          g.fillText(sub, tx, ty + size * 0.5 + 8);
        }
      } else {
        // 上方那一條可能有和弦方塊：先墊一塊底
        const label = sub ? `${text} ${sub}` : text;
        g.textAlign = 'center';
        g.font = '800 13px system-ui';
        const tw = g.measureText(label).width + 14;
        g.fillStyle = c.chip;
        g.beginPath();
        g.roundRect(playX - tw / 2, 3, tw, PAD_TOP - 6, 6);
        g.fill();
        g.fillStyle = dim ? c.muted : c.ink;
        g.fillText(label, playX, PAD_TOP / 2 + 1);
      }
      g.globalAlpha = 1;
    };
    const f = fx.current;
    let shownJudge = '';
    if (p && !isRhythm && p.wrong.size > 0) {
      // 等待模式按著錯的音：在等的那一組旁邊寫「錯音」
      drawJudge(judgeLabel('wrong'), '', judgeRows(p.idx)[0], 1, false, true);
      shownJudge = 'wrong';
    } else if (f) {
      const age = now - f.at;
      const a = judgeAlpha(age);
      const ys = judgeRows(f.index);
      const hit = f.kind !== 'missed';
      /** 等待模式彈完一組：彈對才會往下走，不寫「彈對」，只留爆開的圈 */
      const done = !isRhythm && f.kind === 'hit';
      const bp = burstProgress(age);
      if (hit && bp !== null && !still) {
        for (const y of ys) {
          g.globalAlpha = 1 - bp;
          g.strokeStyle = `rgb(${tint.targetHot})`;
          g.lineWidth = 3 * (1 - bp) + 0.5;
          g.beginPath();
          g.arc(playX, y, ringR * (1 + 0.7 * bp), 0, TAU);
          g.stroke();
        }
        g.globalAlpha = 1;
      }
      if (done && still && a > 0) {
        // 減少動態效果時沒有爆開的圈：判定字停留的時間內，在那根弦的目標圈外面畫一圈不動的圈
        // （畫在外面：下一組的目標圈就在原本的位置亮著，同一個大小會看不出來）
        g.strokeStyle = `rgb(${tint.targetHot})`;
        g.lineWidth = 2;
        for (const y of ys) {
          g.beginPath();
          g.arc(playX, y, ringR + 5, 0, TAU);
          g.stroke();
        }
      }
      if (a > 0) {
        if (done) shownJudge = 'done';
        else {
          drawJudge(judgeLabel(f.kind), formatDelta(f.deltaMs), ys[0], a, f.kind === 'onTime', !hit);
          shownJudge = f.kind;
        }
      }
    }
    // 給測試看現在判定區寫什麼（畫在 canvas 上讀不到）
    const box = boxRef.current;
    if (box && box.dataset.judge !== shownJudge) box.dataset.judge = shownJudge;

    // 弦號欄（蓋在走過頭的音符上面）：「1 e」＝第 1 弦、空弦音
    g.fillStyle = c.gutter;
    g.fillRect(0, PAD_TOP, GUTTER, H - PAD_TOP);
    g.textBaseline = 'middle';
    for (let i = 0; i < rows; i++) {
      const y = yOfString(i);
      const num = rows - i;
      g.textAlign = 'right';
      g.font = '700 13px system-ui';
      g.fillStyle = c.label;
      g.fillText(String(num), 20, y);
      g.textAlign = 'left';
      g.font = '12px system-ui';
      g.fillStyle = c.muted;
      const name = pitchName(inst.open[i]).replace(/-?\d+$/, '');
      if (lowG && i === 0) {
        // 低音 G 的 4 弦寫「低G」：字小一點，擠在弦號欄裡
        g.font = '10px system-ui';
        g.fillText(`低${name}`, 24, y, GUTTER - 25);
      } else g.fillText(instrument === 'guitar' && num === 1 ? name.toLowerCase() : name, 25, y);
    }
    g.textAlign = 'start';
    g.textBaseline = 'alphabetic';

    // 停著等使用者彈、或判定特效還在動：自己接著畫（減少動態效果時不動）
    if (!still && ((p && s.waiting) || fxLive(fx.current, now)) && !raf.current) {
      raf.current = requestAnimationFrame((t) => {
        raf.current = 0;
        drawRef.current(t);
      });
    }
    // 減少動態效果：不一格一格淡出，判定字停完後重畫一次把它收掉
    if (still && fxLive(fx.current, now) && !clearTimer.current) {
      clearTimer.current = window.setTimeout(() => {
        clearTimer.current = 0;
        drawRef.current(performance.now());
      }, JUDGE_HOLD_MS + JUDGE_FADE_MS - (now - fx.current!.at) + 20);
    }
  };

  useEffect(() => {
    drawRef.current(performance.now());
  });

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      clearTimeout(clearTimer.current);
    },
    [],
  );

  const instName = instrument === 'guitar' ? '吉他' : '烏克麗麗';
  return (
    <div className={`tab-lane ${instrument}`} ref={boxRef} style={stageVars(instrument, theme) as CSSProperties} data-fingers={showFingers ? 'on' : 'off'} data-hit-x={hitPx ?? undefined} data-strings={inst?.open.length} data-tuning={lowG ? 'low-g' : undefined}>
      <div className="tab-lane-stage" ref={stageRef}>
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`${instName}指法跑道：1 弦在最上面，圓球裡的數字是第幾品、顏色是手指（青食指、藍中指、紫無名指、粉小指，空心圈是空弦）${showFingers ? '，右下小圓寫手指號碼' : ''}，往左滑到判定線時彈`}
        />
      </div>
      <div className="tab-lane-bar">
        {practice && (
          <dl className="tab-lane-stats" aria-label="這次練習的成績">
            <div>
              <dt>分數</dt>
              <dd className="num">{score.score.toLocaleString('en-US')}</dd>
            </div>
            <div>
              <dt>連擊</dt>
              <dd className="num">×{score.combo}</dd>
            </div>
            <div>
              <dt>{section ? '這一段準確率' : '準確率'}</dt>
              <dd className="num">{accuracy === null ? '—' : `${Math.round(accuracy * 100)}%`}</dd>
            </div>
          </dl>
        )}
        <span className="tab-lane-tools">
          <span className="tab-lane-hint" aria-hidden="true">
            {showFingers ? '小圓＝手指（程式推算）' : '數字＝第幾品，0＝空弦'}
          </span>
          <button type="button" className="tab-lane-fingers" aria-pressed={showFingers} onClick={toggleFingers}>
            顯示手指
          </button>
        </span>
      </div>
    </div>
  );
}
