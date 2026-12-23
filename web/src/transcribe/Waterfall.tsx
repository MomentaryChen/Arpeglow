import { useEffect, useMemo, useRef, useState } from 'react';
import type { Note } from './engine';
import { keyRect } from './PianoKeyboard';
import type { Practice } from '@arpeglow/midi-core/practice'; // pragma: allowlist secret
import { leftHandNotes } from '@arpeglow/midi-core/score'; // pragma: allowlist secret
import { useTheme } from '../theme';
import { RhythmPractice } from '@arpeglow/midi-core/rhythm';
import { FrameBudget, LABEL_SIZES, firstSounding, fxLevel, pickLabelSize, quantizeBlur, type FxPref } from './waterfallFx';
import { clearGlowSprites, drawDot, drawFadeUp, drawGlow, drawRadialUp, LabelAtlas, type LabelSlot } from './waterfallSprites';
import { drawPedalLane } from './pedalLane';
import type { PedalSpan } from '@arpeglow/midi-core/recording';
import { FingerAtlas, pickFingerSize, type FingerColors } from './waterfallFingers';

/** 一種狀態的顏色：base 音符本體、hi 高光、rgb 光暈、spark 火花（後兩個是 "r,g,b"，方便配不同透明度）；fill 是 rgb(...)，先組好不用每格拼字串 */
interface Tone {
  base: string;
  hi: string;
  rgb: string;
  spark: string;
  fill: string;
  /** 有的話描一圈邊（譜紙配色的左手：空心的音符，不靠顏色也分得出左右手） */
  edge?: string;
}

function tone(base: string, hi: string, rgb: string, spark: string): Tone {
  return { base, hi, rgb, spark, fill: `rgb(${rgb})` };
}

/** canvas 不吃 CSS 變數，深淺色各準備一組。深色用加色混合（越疊越亮），淺色底上加色會糊成白的，用一般混合 */
const PALETTE = {
  dark: {
    bgTop: '#07080d',
    bgBottom: '#12162a',
    lane: 'rgba(255,255,255,0.035)',
    octave: 'rgba(255,255,255,0.09)',
    beat: 'rgba(255,255,255,0.045)',
    label: '#5b6377',
    blend: 'lighter' as GlobalCompositeOperation,
    outline: '#ffffff',
    /** 貼著琴鍵那段發白的光，最亮的透明度 */
    hotA: 0.6,
    right: tone('#7c5cff', '#cfc3ff', '140,110,255', '214,203,255'),
    left: tone('#0ea5e9', '#bae6fd', '56,189,248', '186,230,253'),
    on: tone('#22c55e', '#dcfce7', '74,222,128', '200,255,220'),
    wrong: tone('#ef4444', '#fecaca', '248,113,113', '254,202,202'),
    live: tone('#f59e0b', '#fef3c7', '251,191,36', '254,240,180'),
  },
  light: {
    bgTop: '#fbfbfe',
    bgBottom: '#e9ecf7',
    lane: 'rgba(23,26,35,0.035)',
    octave: 'rgba(23,26,35,0.1)',
    beat: 'rgba(23,26,35,0.05)',
    label: '#8a91a3',
    blend: 'source-over' as GlobalCompositeOperation,
    outline: '#1f2333',
    hotA: 0.45,
    right: tone('#6a46f5', '#b7a4ff', '106,70,245', '106,70,245'),
    left: tone('#0284c7', '#7dd3fc', '2,132,199', '2,132,199'),
    on: tone('#16a34a', '#86efac', '22,163,74', '22,163,74'),
    wrong: tone('#dc2626', '#fca5a5', '220,38,38', '220,38,38'),
    live: tone('#d97706', '#fcd34d', '217,119,6', '217,119,6'),
  },
};
type Palette = Omit<(typeof PALETTE)['dark'], 'right' | 'left' | 'on' | 'wrong' | 'live'> & Record<'right' | 'left' | 'on' | 'wrong' | 'live', Tone> & { /** 琴鍵上緣的播放線 */ line?: string; fingers?: FingerColors };

/**
 * 譜紙配色：從元素的 --sc-* 讀（scoreTokens.css）。右手是樂器色的實心音符，左手是描邊的灰墨音符；
 * 綠、紅只留給彈對、彈錯，正在按的鍵用墨色，不用「早」「晚」的顏色
 */
function scorePalette(el: Element, dark: boolean): Palette {
  const css = getComputedStyle(el);
  const v = (name: string) => css.getPropertyValue(`--sc-${name}`).trim();
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',');
  const flat = (name: string, spark = name): Tone => tone(v(name), v(name), rgb(v(name)), rgb(v(spark)));
  const ink = rgb(v('ink'));
  return {
    bgTop: v('paper'),
    bgBottom: v('paper'),
    lane: `rgba(${ink},0.05)`,
    octave: `rgba(${ink},0.14)`,
    beat: `rgba(${ink},0.07)`,
    label: v('faint'),
    blend: 'source-over',
    outline: v('ink'),
    hotA: dark ? 0.3 : 0.2,
    right: flat('inst'),
    left: { ...tone(v('ghost'), v('ghost'), rgb(v('ink2')), rgb(v('ink2'))), edge: v('ink2') },
    on: flat('v-ok'),
    wrong: flat('v-miss'),
    live: flat('ink2'),
    line: v('inst'),
    fingers: { bg: v('paper'), edge: v('ink'), text: v('ink') },
  };
}
const WHITE = '255,255,255';

interface Props {
  notes: Note[];
  /** 播放位置（秒）：落到畫面底端（琴鍵上緣）的時間 */
  position: number;
  /** 每秒幾 px：越大落得越慢、看得越細 */
  pxPerSec: number;
  /** 實體琴上正在按的鍵：在琴鍵上方畫一道光 */
  live?: Set<number>;
  /** 跟彈練習中：要彈的音會閃、彈對冒火花、彈錯亮紅光、不用彈的那隻手變淡 */
  practice?: Practice | null;
  /** 練習正停著等使用者彈 */
  waiting?: boolean;
  /** 被全譜蓋住看不到：不畫、也不跑動畫 */
  paused?: boolean;
  /** 試聽時關掉的那隻手（跟樂譜 splitHands 的同一批物件）。練習中不看這個 */
  quiet?: Set<Note> | null;
  /** 正在播放（或跟彈中）：只有這時候的畫格拿來判斷會不會太慢 */
  running?: boolean;
  /** 特效：auto（預設，太慢時自動改簡潔）、full、simple（不放火花與閃光、不畫柔光） */
  effects?: FxPref;
  /** auto 模式下因為畫面太慢自動改成簡潔特效時呼叫一次 */
  onAutoSimple?: () => void;
  /** 音符上標的音名：12 個音級（C 開始）的名字；null = 不標。音高已經是移調後的，標的就是要按的鍵 */
  labels?: readonly string[] | null;
  /** 曲子的延音踏板（踩著的區間，依時間排序）：畫在最右邊一條細條。沒有就不畫 */
  pedal?: readonly PedalSpan[] | null;
  /** 建議指法：fingers[i] 是 notes[i] 的手指（1–5，0 = 不標）；null = 不標。要跟 notes 同一份算出來的 */
  fingers?: Uint8Array | null;
  /** 用譜紙配色（--sc-*）；不給就是原本的配色 */
  score?: boolean;
}

/** 這次開網頁已經自動降級過：換一首曲子（元件重新掛載）不用再卡兩秒重新判斷。不寫進 localStorage */
let autoSimpleSession = false;
export function waterfallAutoSimple() {
  return autoSimpleSession;
}

const NO_LIVE = new Set<number>();
/** 實體琴按下的鍵，光柱的高度（px） */
const LIVE_H = 72;
const TAU = Math.PI * 2;
const MAX_PARTICLES = 320;
const MAX_FLASHES = 64;
/** 一格最多記幾個打光點（亮著的音） */
const MAX_IMPACTS = 128;
/** 位置一格前進超過這麼多秒當成跳轉（拖進度條），不放火花 */
const JUMP_SEC = 0.25;
/** 火花往下掉的加速度（px/s²） */
const GRAVITY = 170;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  rgb: string;
}

/** 音符碰到琴鍵那一下的閃光 */
interface Flash {
  cx: number;
  w: number;
  age: number;
  rgb: string;
}

const FLASH_SEC = 0.38;

interface Fx {
  /** 預先配好的粒子池：前 nParticles 個是活的，死掉的跟最後一個交換，不用每格 new 物件 */
  particles: Particle[];
  nParticles: number;
  flashes: Flash[];
  nFlashes: number;
  /** 這一格的打光點（亮著或要彈的音），也是重複用的陣列 */
  impCx: Float64Array;
  impW: Float64Array;
  impStrength: Float64Array;
  impTone: Tone[];
  nImp: number;
  /** canvas 目前用的像素倍率 */
  dpr: number;
  /** 每格不變的漸層（背景、底部光帶）：主題或高度變了才重建 */
  gradKey: string;
  bg: CanvasGradient | null;
  band: CanvasGradient | null;
  budget: FrameBudget;
  /** 上一格的時間（performance.now 的時基） */
  lastT: number;
  /** 上一次因為 props 改變而畫的時間：那段期間自己的 rAF 不重複畫 */
  propT: number;
  prevPos: number;
  prevPractice: Practice | null;
  prevIdx: number;
  prevStep: number[];
  prevHit: Set<number>;
  prevWrong: Set<number>;
  animating: boolean;
  raf: number;
  /** 音名：labels 或像素倍率變了就換新的 atlas；用到哪個音級才取。labelTable[音級][字級] */
  labelKey: readonly string[] | null;
  atlas: LabelAtlas | null;
  labelTable: (LabelSlot[] | undefined)[];
  labelW: (number[] | undefined)[];
  /** 指法數字的 atlas：像素倍率變了才換 */
  fingerAtlas: FingerAtlas | null;
  /** 目前的配色；主題換了才重新讀 */
  palette: Palette;
  paletteKey: string;
}

type Kind = 'plain' | 'lit' | 'target';

const newParticle = (): Particle => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 1, rgb: WHITE });
const newFlash = (): Flash => ({ cx: 0, w: 0, age: 0, rgb: WHITE });

function cachedGradients(f: Fx, g: CanvasRenderingContext2D, theme: string, c: Palette, H: number) {
  const key = `${theme}|${H}`;
  if (f.gradKey === key && f.bg && f.band) return;
  f.gradKey = key;
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, c.bgTop);
  bg.addColorStop(1, c.bgBottom);
  const band = g.createLinearGradient(0, H - 34, 0, H);
  band.addColorStop(0, `rgba(${c.on.rgb},0)`);
  band.addColorStop(1, `rgba(${c.on.rgb},0.16)`);
  f.bg = bg;
  f.band = band;
}

const reduceMotion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

/**
 * 瀑布式檢視：音符從上往下落，碰到下方鍵盤時那個鍵亮起、冒出火花。
 * 放在 PianoKeyboard 的 above 裡，和鍵盤同寬、一起捲動，用 keyRect 對齊琴鍵。
 *
 * 平常 props（播放位置）變了才畫；有火花、閃光或練習正在等使用者彈時，自己用 rAF 接著畫，
 * 所以停著等的時候畫面還是會動。都沒有東西在動就停下來。
 *
 * 效能：每格不建漸層、不用 shadowBlur（手機上很慢），光都是預先畫好的 sprite 用 drawImage 貼；
 * 粒子、閃光用固定的池子；只看畫面內的音符。effects 是 auto 時，連續兩秒一格超過 20 ms 就自動改簡潔特效。
 */
export function Waterfall({ notes, position, pxPerSec, live = NO_LIVE, practice = null, waiting = false, paused = false, quiet = null, running = false, effects = 'auto', onAutoSimple, labels = null, pedal = null, fingers = null, score = false }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 720, h: 320 });
  const theme = useTheme();
  const [autoSimple, setAutoSimple] = useState(autoSimpleSession);
  const level = fxLevel(effects, autoSimple, !!reduceMotion?.matches);

  // 左右手的顏色：跟樂譜、練習同一套分法。整首只算一次，畫的時候每個音只查表
  const leftHand = useMemo(() => leftHandNotes(notes), [notes]);

  // 每一格都讀最新的值（Practice 的 hit / wrong 是原地修改的，不能當 effect 的依賴）
  const latest = useRef({ notes, leftHand, position, pxPerSec, live, practice, waiting, paused, quiet, size, theme, running, effects, autoSimple, onAutoSimple, labels, pedal, fingers, score });
  latest.current = { notes, leftHand, position, pxPerSec, live, practice, waiting, paused, quiet, size, theme, running, effects, autoSimple, onAutoSimple, labels, pedal, fingers, score };
  const fx = useRef<Fx>({
    particles: Array.from({ length: MAX_PARTICLES }, newParticle),
    nParticles: 0,
    flashes: Array.from({ length: MAX_FLASHES }, newFlash),
    nFlashes: 0,
    impCx: new Float64Array(MAX_IMPACTS),
    impW: new Float64Array(MAX_IMPACTS),
    impStrength: new Float64Array(MAX_IMPACTS),
    impTone: [],
    nImp: 0,
    dpr: 0,
    gradKey: '',
    bg: null,
    band: null,
    budget: new FrameBudget(),
    lastT: 0,
    propT: 0,
    prevPos: position,
    prevPractice: null,
    prevIdx: 0,
    prevStep: [],
    prevHit: new Set(),
    prevWrong: new Set(),
    animating: false,
    raf: 0,
    labelKey: null,
    atlas: null,
    labelTable: [],
    labelW: [],
    fingerAtlas: null,
    palette: PALETTE[theme],
    paletteKey: '',
  });

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const drawRef = useRef<(now: number, fromRaf?: boolean) => void>(() => {});
  drawRef.current = (now: number, fromRaf = false) => {
    const s = latest.current;
    const f = fx.current;
    const cv = canvasRef.current;
    if (!cv || s.paused) {
      f.animating = false;
      f.prevPos = s.position;
      return;
    }
    const { w: W, h: H } = s.size;
    const { notes, leftHand, position, pxPerSec } = s;
    const still = !!reduceMotion?.matches;
    const lv = fxLevel(s.effects, s.autoSimple, still);
    const paletteKey = `${s.theme}|${s.score}`;
    if (paletteKey !== f.paletteKey) {
      f.paletteKey = paletteKey;
      f.palette = s.score ? scorePalette(cv, s.theme === 'dark') : PALETTE[s.theme];
      f.fingerAtlas = null;
    }
    const c = f.palette;

    // 掉格偵測：只在 auto 模式、還沒降級時看，而且只看連續動畫的畫格（播放中，或自己的 rAF 在放火花、呼吸）。
    // 停著拖進度條、點琴鍵時畫的那幾格間隔很長，不能算成掉格
    if (s.effects === 'auto' && !s.autoSimple) {
      if (!(s.running || fromRaf)) f.budget.pause();
      else if (f.budget.frame(now)) {
        autoSimpleSession = true;
        setAutoSimple(true);
        s.onAutoSimple?.();
      }
    }

    // 像素倍率有上限；尺寸或倍率變了才重設 canvas 大小（重設會清空，也比較慢）
    const dpr = Math.min(devicePixelRatio || 1, lv.maxDpr);
    const pw = Math.round(W * dpr);
    const ph = Math.round(H * dpr);
    if (cv.width !== pw || cv.height !== ph) {
      cv.width = pw;
      cv.height = ph;
    }
    if (dpr !== f.dpr) {
      f.dpr = dpr;
      clearGlowSprites();
    }
    // 音名：每個音級第一次用到時畫進 atlas，之後畫音符只查表，不組字串、不量字
    const labels = s.labels;
    if (labels !== f.labelKey || (labels && f.atlas?.dpr !== dpr)) {
      f.labelTable = [];
      f.labelW = [];
      f.labelKey = labels;
      f.atlas = labels ? new LabelAtlas(LABEL_SIZES, dpr) : null;
    }
    const atlas = f.atlas;
    // 指法：跟這份 notes 一起算的才用（長度對不上就是還沒重算，不標）
    const fingers = s.fingers && s.fingers.length === notes.length ? s.fingers : null;
    if (fingers && f.fingerAtlas?.dpr !== dpr) f.fingerAtlas = new FingerAtlas(dpr, c.fingers);
    const fAtlas = f.fingerAtlas;
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    cachedGradients(f, g, f.paletteKey, c, H);
    const dt = f.lastT ? Math.min(0.05, Math.max(0, (now - f.lastT) / 1000)) : 0;
    f.lastT = now;
    const dPos = position - f.prevPos;
    const moving = dPos > 0 && dPos < JUMP_SEC;
    const prevPos = f.prevPos;
    f.prevPos = position;
    if (!lv.sparks) f.nParticles = 0;
    if (!lv.flashes) f.nFlashes = 0;

    const spark = (cx: number, w: number, tone: Tone, power: number) => {
      if (!lv.sparks || f.nParticles >= MAX_PARTICLES) return;
      const q = f.particles[f.nParticles++];
      const max = 0.35 + Math.random() * 0.55;
      q.x = cx + (Math.random() - 0.5) * w;
      q.y = H - 2;
      q.vx = (Math.random() - 0.5) * 70 * power;
      q.vy = -(50 + Math.random() * 130) * power;
      q.life = max;
      q.max = max;
      q.size = 1 + Math.random() * 1.6;
      q.rgb = tone.spark;
    };
    const burst = (pitch: number, tone: Tone) => {
      if (!lv.flashes) return;
      const r = keyRect(pitch, W);
      const cx = r.x + r.w / 2;
      if (f.nFlashes < MAX_FLASHES) {
        const fl = f.flashes[f.nFlashes++];
        fl.cx = cx;
        fl.w = r.w;
        fl.age = 0;
        fl.rgb = tone.rgb;
      }
      for (let i = 0; i < 12; i++) spark(cx, r.w, tone, 1.5);
    };

    // 練習：比對上一格，剛彈對的音放火花、剛彈錯的鍵放紅光
    const p = s.practice;
    const step = p?.current ?? null;
    if (p) {
      if (p === f.prevPractice) {
        if (p.idx === f.prevIdx) {
          for (const x of p.hit) if (!f.prevHit.has(x)) burst(x, c.on);
        } else if (p.idx === f.prevIdx + 1 && p.advancedByPlaying) {
          // 這一組彈完了（hit 已經清空）：上一格還沒亮的音補上。節奏模式和弦沒彈齊也會前進，只補真的彈到的音
          const played = p.playedIn(f.prevIdx);
          for (const x of f.prevStep) if (!f.prevHit.has(x) && played.includes(x)) burst(x, c.on);
        }
        for (const x of p.wrong) if (!f.prevWrong.has(x)) burst(x, c.wrong);
      }
      f.prevIdx = p.idx;
      f.prevStep = step?.pitches ?? [];
      // 重複用同一個 Set，不每格 new
      f.prevHit.clear();
      for (const x of p.hit) f.prevHit.add(x);
      f.prevWrong.clear();
      for (const x of p.wrong) f.prevWrong.add(x);
    }
    f.prevPractice = p;

    g.fillStyle = f.bg!;
    g.fillRect(0, 0, W, H);

    // 直線：每個 C 和 F 的左緣（鍵盤上 B|C、E|F 沒有黑鍵的分隔處）
    for (let pitch = 21; pitch <= 108; pitch++) {
      const pc = pitch % 12;
      if (pc !== 0 && pc !== 5) continue;
      const { x } = keyRect(pitch, W);
      g.fillStyle = pc === 0 ? c.octave : c.lane;
      g.fillRect(Math.round(x), 0, 1, H);
    }

    const tTop = position + H / pxPerSec; // 畫面最上方對應的時間
    const yOf = (t: number) => H - (t - position) * pxPerSec;

    // 每秒一條橫線，跟著音符一起往下移，看得出速度
    g.font = '10px system-ui';
    for (let sec = Math.ceil(position); sec <= tTop; sec++) {
      const y = Math.round(yOf(sec));
      g.fillStyle = c.beat;
      g.fillRect(0, y, W, 1);
      if (sec % 5 === 0) {
        g.fillStyle = c.label;
        g.fillText(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`, 4, y - 3);
      }
    }

    // 曲子的延音踏板：最右邊一條細條，跟音符一起落下
    if (s.pedal) drawPedalLane(g, s.pedal, position, pxPerSec, W, H, c.label);

    // 要彈的音的呼吸：0–1
    const pulse = lv.pulse ? 0.5 + 0.5 * Math.sin((now / 1000) * TAU * 1.5) : 1;

    // 等待模式提早彈完一組，畫面可能還在追（waitClock.ts）：顏色不等畫面，彈完的那一組馬上算到了
    const litPos = p && !(p instanceof RhythmPractice) && p.idx > p.startStep ? Math.max(position, p.steps[p.idx - 1].waitAt) : position;

    // 音符：白鍵的音先畫，黑鍵的音（比較窄）疊在上面。已經結束的音直接跳過（二分搜尋）
    f.nImp = 0;
    const first = firstSounding(notes, position);
    for (let pass = 0; pass < 2; pass++) {
      const blackPass = pass === 1;
      for (let i = first; i < notes.length; i++) {
        const n = notes[i];
        if (n.start > tTop) break; // notes 依開始時間排序
        const end = n.start + n.duration;
        if (end <= position) continue;
        const r = keyRect(n.pitch, W);
        if (r.black !== blackPass) continue;
        const inset = r.black ? 0.5 : Math.max(1, r.w * 0.1);
        const x = r.x + inset;
        const w = r.w - inset * 2;
        const yBottom = Math.min(H, yOf(n.start));
        const yTop = yOf(end);
        const h = Math.max(3, yBottom - yTop);
        const y = yBottom - h;
        // 和 activePitches 同一個判定，跟鍵盤亮起的鍵一致
        const sounding = n.start <= litPos && end > position;
        const hand = leftHand.has(n) ? c.left : c.right;

        let tone = hand;
        let kind: Kind = 'plain';
        let alpha = 0.6 + 0.4 * n.velocity;
        if (p && !p.plays(n)) {
          alpha = 0.26; // 這隻手不用彈（跟顏色、樂譜的左右手同一批音符）
        } else if (!p && s.quiet?.has(n)) {
          alpha = 0.26; // 試聽只開一隻手：另一隻手變淡，檔案本身不變
        } else if (p && step && n.start >= step.time - 1e-6 && n.start <= step.waitAt + 1e-6) {
          // 現在這一組：彈對的變綠，還沒彈的到了琴鍵就閃
          if (p.hit.has(n.pitch)) {
            tone = c.on;
            kind = 'lit';
            alpha = 1;
          } else if (sounding) {
            kind = 'target';
            alpha = 1;
          }
        } else if (sounding) {
          tone = c.on;
          kind = 'lit';
          alpha = 1;
        }

        const rad = Math.min(5, w / 2, h / 2);
        // 外圈一層淡淡的光
        g.globalAlpha = alpha * (kind === 'plain' ? 0.2 : 0.38);
        g.fillStyle = tone.fill;
        g.beginPath();
        g.roundRect(x - 2, y - 2, w + 4, h + 4, rad + 2);
        g.fill();
        g.globalAlpha = alpha;
        // 亮著的和要彈的才加柔光：預先畫好的 sprite（以前是 shadowBlur，手機上很慢）
        if (kind !== 'plain' && lv.glow) {
          drawGlow(g, tone.rgb, kind === 'target' ? quantizeBlur(8 + 16 * pulse) : 18, dpr, x, y, w, h);
        }
        // 本體
        g.fillStyle = tone.base;
        g.beginPath();
        g.roundRect(x, y, w, h, rad);
        g.fill();
        if (tone.edge) {
          g.strokeStyle = tone.edge;
          g.lineWidth = 1.5;
          g.beginPath();
          g.roundRect(x + 0.75, y + 0.75, Math.max(1, w - 1.5), Math.max(1, h - 1.5), rad);
          g.stroke();
        }
        // 左側高光，看起來是圓的、會反光
        if (h > 7 && w > 4) {
          g.globalAlpha = alpha * (kind === 'plain' ? 0.38 : 0.62);
          g.fillStyle = tone.hi;
          g.beginPath();
          g.roundRect(x + w * 0.16, y + 2, Math.max(1.5, w * 0.26), h - 4, 2);
          g.fill();
        }
        // 最先碰到琴鍵的那一頭比較亮
        const cap = Math.min(4, h);
        g.globalAlpha = alpha;
        g.fillStyle = tone.hi;
        g.beginPath();
        g.roundRect(x, y + h - cap, w, cap, [0, 0, rad, rad]);
        if (!tone.edge) g.fill();
        if (kind === 'lit') {
          // 貼著琴鍵的那一段燒得發白
          const top = Math.max(y, H - 46);
          g.globalAlpha = alpha * c.hotA;
          // 漸層從 top 到琴鍵（H）；提早彈對、還沒落到琴鍵的音只畫到自己的下緣
          drawFadeUp(g, WHITE, x, top, w, H - top, yBottom - top);
        } else if (kind === 'target') {
          g.globalAlpha = 0.4 + 0.6 * pulse;
          g.strokeStyle = c.outline;
          g.lineWidth = 1.5;
          g.beginPath();
          g.roundRect(x - 1, y - 1, w + 2, h + 2, rad + 1);
          g.stroke();
        }
        // 音名：貼在最先碰到琴鍵的那一頭；太窄（黑鍵上的長唱名）或太短的音不標
        let labelTop = yBottom - 2;
        if (labels && atlas) {
          const pc = n.pitch % 12;
          let row = f.labelTable[pc];
          if (!row) {
            row = f.labelTable[pc] = LABEL_SIZES.map((_, i) => atlas.slot(pc, i, labels[pc]));
            f.labelW[pc] = row.map((sp) => sp.w);
          }
          const li = pickLabelSize(w, h, f.labelW[pc]!);
          if (li >= 0) {
            const sp = row[li];
            g.globalAlpha = Math.max(alpha, 0.55);
            // 對齊裝置像素：貼上去不用重新取樣，字也比較銳利
            const dx = Math.round((x + (w - sp.w) / 2) * dpr) / dpr;
            const dy = Math.round((yBottom - sp.h - 2) * dpr) / dpr;
            g.drawImage(atlas.cv, sp.sx, sp.sy, sp.sw, sp.sh, dx, dy, sp.w, sp.h);
            labelTop = dy;
          }
        }
        // 指法：琥珀色圓底的數字，在音名上面（沒標音名就貼在最先碰到琴鍵的那一頭）。
        // 圓底可以比音符寬一點（不超過一個白鍵寬，手機的窄鍵盤也放得下）；放不下就不標，音名優先
        const finger = fingers ? fingers[i] : 0;
        if (finger && fAtlas) {
          const fi = pickFingerSize(r.black ? r.w / 0.6 : r.w, labelTop - y);
          if (fi >= 0) {
            const sp = fAtlas.slot(finger, fi);
            g.globalAlpha = Math.max(alpha, 0.55);
            const dx = Math.round((x + (w - sp.w) / 2) * dpr) / dpr;
            const dy = Math.round((labelTop - sp.h) * dpr) / dpr;
            g.drawImage(fAtlas.cv, sp.sx, sp.sy, sp.sw, sp.sh, dx, dy, sp.w, sp.h);
          }
        }
        g.globalAlpha = 1;

        if (kind !== 'plain') {
          const cx = x + w / 2;
          if (f.nImp < MAX_IMPACTS) {
            const k = f.nImp++;
            f.impCx[k] = cx;
            f.impW[k] = w;
            f.impStrength[k] = kind === 'target' ? 0.35 + 0.65 * pulse : 1;
            f.impTone[k] = tone;
          }
          if (kind === 'lit' && moving) {
            // 一般播放：音符剛碰到琴鍵那一下（練習時由上面的比對負責）
            if (!p && n.start > prevPos) burst(n.pitch, c.on);
            // 按住的期間持續冒一點火花
            if (Math.random() < dt * 14) spark(cx, w, tone, 1);
          }
        }
      }
    }

    // 以下都是光：深色主題用加色混合
    g.globalCompositeOperation = c.blend;

    // 底部：琴鍵上緣一條光帶，亮著的音在這裡打光
    g.fillStyle = f.band!;
    g.fillRect(0, H - 34, W, 34);
    g.fillStyle = c.line ?? c.on.fill;
    g.globalAlpha = c.line ? 1 : 0.85;
    g.fillRect(0, H - 2, W, 2);
    for (let k = 0; k < f.nImp; k++) {
      g.globalAlpha = 0.85 * f.impStrength[k];
      drawRadialUp(g, f.impTone[k].rgb, f.impCx[k], H, Math.max(22, f.impW[k] * 2));
    }

    // 實體琴正在按的鍵：從琴鍵往上的光柱（練習時彈錯的是紅的）
    g.globalAlpha = 0.9;
    for (const pitch of s.live) {
      const r = keyRect(pitch, W);
      drawFadeUp(g, (p?.wrong.has(pitch) ? c.wrong : c.live).rgb, r.x, H - LIVE_H, r.w, LIVE_H);
    }

    // 閃光：一圈往外擴的光，加上一道往上竄的光
    for (let k = 0; k < f.nFlashes; ) {
      const fl = f.flashes[k];
      fl.age += dt;
      if (fl.age >= FLASH_SEC) {
        // 跟最後一個交換，池子裡的物件留著下次用
        f.flashes[k] = f.flashes[--f.nFlashes];
        f.flashes[f.nFlashes] = fl;
        continue;
      }
      k++;
      const t = fl.age / FLASH_SEC;
      const a = (1 - t) * (1 - t);
      g.globalAlpha = 0.9 * a;
      drawRadialUp(g, fl.rgb, fl.cx, H, Math.max(20, fl.w * 1.6) + 46 * t);
      const sh = 60 + 90 * t;
      g.globalAlpha = 0.7 * a;
      drawFadeUp(g, fl.rgb, fl.cx - fl.w * 0.3, H - sh, fl.w * 0.6, sh);
    }

    // 火花
    for (let k = 0; k < f.nParticles; ) {
      const q = f.particles[k];
      q.life -= dt;
      if (q.life <= 0) {
        f.particles[k] = f.particles[--f.nParticles];
        f.particles[f.nParticles] = q;
        continue;
      }
      k++;
      q.vy += GRAVITY * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      const a = q.life / q.max;
      g.globalAlpha = a;
      drawDot(g, q.rgb, q.x, q.y, q.size * (0.5 + 0.5 * a));
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';

    f.animating = f.nParticles > 0 || f.nFlashes > 0 || (lv.pulse && !!p && s.waiting && f.nImp > 0);
    if (f.animating && !f.raf) f.raf = requestAnimationFrame(tick);
  };

  /** 自己的動畫迴圈：props 剛畫過（播放中每一格都會）就讓給它，不重複畫 */
  const tick = (now: number) => {
    const f = fx.current;
    f.raf = 0;
    if (now - f.propT > 60) drawRef.current(now, true);
    else if (f.animating) f.raf = requestAnimationFrame(tick);
  };

  // 每次 render 都畫（位置、尺寸、主題變了，或練習那邊按了鍵）
  useEffect(() => {
    const now = performance.now();
    fx.current.propT = now;
    drawRef.current(now);
  });

  useEffect(
    () => () => {
      cancelAnimationFrame(fx.current.raf);
      fx.current.raf = 0;
    },
    [],
  );

  return (
    <div className="fall" ref={boxRef} data-quality={level.quality} data-pedal-spans={pedal?.length || undefined}>
      <canvas ref={canvasRef} />
    </div>
  );
}
