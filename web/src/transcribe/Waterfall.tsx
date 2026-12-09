import { useEffect, useRef, useState } from 'react';
import type { Note } from './engine';
import { keyRect } from './PianoKeyboard';
import { HAND_SPLIT, type Practice } from '@arpeglow/midi-core/practice'; // pragma: allowlist secret
import { useTheme } from '../theme';

/** 一種狀態的顏色：base 音符本體、hi 高光、rgb 光暈、spark 火花（後兩個是 "r,g,b"，方便配不同透明度） */
interface Tone {
  base: string;
  hi: string;
  rgb: string;
  spark: string;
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
    hot: 'rgba(255,255,255,0.6)',
    right: { base: '#7c5cff', hi: '#cfc3ff', rgb: '140,110,255', spark: '214,203,255' },
    left: { base: '#0ea5e9', hi: '#bae6fd', rgb: '56,189,248', spark: '186,230,253' },
    on: { base: '#22c55e', hi: '#dcfce7', rgb: '74,222,128', spark: '200,255,220' },
    wrong: { base: '#ef4444', hi: '#fecaca', rgb: '248,113,113', spark: '254,202,202' },
    live: { base: '#f59e0b', hi: '#fef3c7', rgb: '251,191,36', spark: '254,240,180' },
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
    hot: 'rgba(255,255,255,0.45)',
    right: { base: '#6a46f5', hi: '#b7a4ff', rgb: '106,70,245', spark: '106,70,245' },
    left: { base: '#0284c7', hi: '#7dd3fc', rgb: '2,132,199', spark: '2,132,199' },
    on: { base: '#16a34a', hi: '#86efac', rgb: '22,163,74', spark: '22,163,74' },
    wrong: { base: '#dc2626', hi: '#fca5a5', rgb: '220,38,38', spark: '220,38,38' },
    live: { base: '#d97706', hi: '#fcd34d', rgb: '217,119,6', spark: '217,119,6' },
  },
};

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
}

const NO_LIVE = new Set<number>();
/** 實體琴按下的鍵，光柱的高度（px） */
const LIVE_H = 72;
const TAU = Math.PI * 2;
const MAX_PARTICLES = 320;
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
  particles: Particle[];
  flashes: Flash[];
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
}

type Kind = 'plain' | 'lit' | 'target';

const reduceMotion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

/**
 * 瀑布式檢視：音符從上往下落，碰到下方鍵盤時那個鍵亮起、冒出火花。
 * 放在 PianoKeyboard 的 above 裡，和鍵盤同寬、一起捲動，用 keyRect 對齊琴鍵。
 *
 * 平常 props（播放位置）變了才畫；有火花、閃光或練習正在等使用者彈時，自己用 rAF 接著畫，
 * 所以停著等的時候畫面還是會動。都沒有東西在動就停下來。
 */
export function Waterfall({ notes, position, pxPerSec, live = NO_LIVE, practice = null, waiting = false, paused = false, quiet = null }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 720, h: 320 });
  const theme = useTheme();

  // 每一格都讀最新的值（Practice 的 hit / wrong 是原地修改的，不能當 effect 的依賴）
  const latest = useRef({ notes, position, pxPerSec, live, practice, waiting, paused, quiet, size, theme });
  latest.current = { notes, position, pxPerSec, live, practice, waiting, paused, quiet, size, theme };
  const fx = useRef<Fx>({
    particles: [],
    flashes: [],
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
  });

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 尺寸改變才重設 canvas 大小（重設會清空，也比較慢）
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
    const f = fx.current;
    const cv = canvasRef.current;
    if (!cv || s.paused) {
      f.animating = false;
      f.prevPos = s.position;
      return;
    }
    const { w: W, h: H } = s.size;
    const { notes, position, pxPerSec } = s;
    const dpr = devicePixelRatio || 1;
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.shadowBlur = 0;
    const c = PALETTE[s.theme];
    const still = !!reduceMotion?.matches;
    const dt = f.lastT ? Math.min(0.05, Math.max(0, (now - f.lastT) / 1000)) : 0;
    f.lastT = now;
    const dPos = position - f.prevPos;
    const moving = dPos > 0 && dPos < JUMP_SEC;
    const prevPos = f.prevPos;
    f.prevPos = position;

    const spark = (cx: number, w: number, tone: Tone, power: number) => {
      if (still || f.particles.length >= MAX_PARTICLES) return;
      const max = 0.35 + Math.random() * 0.55;
      f.particles.push({
        x: cx + (Math.random() - 0.5) * w,
        y: H - 2,
        vx: (Math.random() - 0.5) * 70 * power,
        vy: -(50 + Math.random() * 130) * power,
        life: max,
        max,
        size: 1 + Math.random() * 1.6,
        rgb: tone.spark,
      });
    };
    const burst = (pitch: number, tone: Tone) => {
      if (still) return;
      const r = keyRect(pitch, W);
      const cx = r.x + r.w / 2;
      f.flashes.push({ cx, w: r.w, age: 0, rgb: tone.rgb });
      for (let i = 0; i < 12; i++) spark(cx, r.w, tone, 1.5);
    };

    // 練習：比對上一格，剛彈對的音放火花、剛彈錯的鍵放紅光
    const p = s.practice;
    const step = p?.current ?? null;
    if (p) {
      if (p === f.prevPractice) {
        if (p.idx === f.prevIdx) {
          for (const x of p.hit) if (!f.prevHit.has(x)) burst(x, c.on);
        } else if (p.idx === f.prevIdx + 1) {
          // 這一組彈完了（hit 已經清空）：上一格還沒亮的音補上
          for (const x of f.prevStep) if (!f.prevHit.has(x)) burst(x, c.on);
        }
        for (const x of p.wrong) if (!f.prevWrong.has(x)) burst(x, c.wrong);
      }
      f.prevIdx = p.idx;
      f.prevStep = step?.pitches ?? [];
      f.prevHit = new Set(p.hit);
      f.prevWrong = new Set(p.wrong);
    }
    f.prevPractice = p;

    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, c.bgTop);
    bg.addColorStop(1, c.bgBottom);
    g.fillStyle = bg;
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

    // 要彈的音的呼吸：0–1
    const pulse = still ? 1 : 0.5 + 0.5 * Math.sin((now / 1000) * TAU * 1.5);

    // 音符：白鍵的音先畫，黑鍵的音（比較窄）疊在上面
    const impacts: { cx: number; w: number; tone: Tone; strength: number }[] = [];
    for (const pass of [false, true]) {
      for (const n of notes) {
        if (n.start > tTop) break; // notes 依開始時間排序
        const end = n.start + n.duration;
        if (end <= position) continue;
        const r = keyRect(n.pitch, W);
        if (r.black !== pass) continue;
        const inset = r.black ? 0.5 : Math.max(1, r.w * 0.1);
        const x = r.x + inset;
        const w = r.w - inset * 2;
        const yBottom = Math.min(H, yOf(n.start));
        const yTop = yOf(end);
        const h = Math.max(3, yBottom - yTop);
        const y = yBottom - h;
        // 和 activePitches 同一個判定，跟鍵盤亮起的鍵一致
        const sounding = n.start <= position && end > position;
        const hand = n.pitch < HAND_SPLIT ? c.left : c.right;

        let tone = hand;
        let kind: Kind = 'plain';
        let alpha = 0.6 + 0.4 * n.velocity;
        if (p && !p.plays(n)) {
          alpha = 0.26; // 這隻手不用彈（跟樂譜的左右手同一批音符，顏色仍看中央 C）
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
        // 外圈一層淡淡的光（不用 shadowBlur：畫面上音符多的時候太慢）
        g.globalAlpha = alpha * (kind === 'plain' ? 0.2 : 0.38);
        g.fillStyle = `rgb(${tone.rgb})`;
        g.beginPath();
        g.roundRect(x - 2, y - 2, w + 4, h + 4, rad + 2);
        g.fill();
        // 本體；亮著的和要彈的才加真的光暈（同時最多十來個）
        g.globalAlpha = alpha;
        if (kind !== 'plain') {
          g.shadowColor = `rgba(${tone.rgb},0.95)`;
          g.shadowBlur = kind === 'target' ? 8 + 16 * pulse : 18;
        }
        g.fillStyle = tone.base;
        g.beginPath();
        g.roundRect(x, y, w, h, rad);
        g.fill();
        g.shadowBlur = 0;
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
        g.fill();
        if (kind === 'lit') {
          // 貼著琴鍵的那一段燒得發白
          const top = Math.max(y, H - 46);
          const hot = g.createLinearGradient(0, top, 0, H);
          hot.addColorStop(0, 'rgba(255,255,255,0)');
          hot.addColorStop(1, c.hot);
          g.fillStyle = hot;
          g.fillRect(x, top, w, yBottom - top);
        } else if (kind === 'target') {
          g.globalAlpha = 0.4 + 0.6 * pulse;
          g.strokeStyle = c.outline;
          g.lineWidth = 1.5;
          g.beginPath();
          g.roundRect(x - 1, y - 1, w + 2, h + 2, rad + 1);
          g.stroke();
        }
        g.globalAlpha = 1;

        if (kind !== 'plain') {
          const cx = x + w / 2;
          impacts.push({ cx, w, tone, strength: kind === 'target' ? 0.35 + 0.65 * pulse : 1 });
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
    const band = g.createLinearGradient(0, H - 34, 0, H);
    band.addColorStop(0, `rgba(${c.on.rgb},0)`);
    band.addColorStop(1, `rgba(${c.on.rgb},0.16)`);
    g.fillStyle = band;
    g.fillRect(0, H - 34, W, 34);
    g.fillStyle = `rgba(${c.on.rgb},0.85)`;
    g.fillRect(0, H - 2, W, 2);
    for (const { cx, w, tone, strength } of impacts) {
      const rr = Math.max(22, w * 2);
      const rg = g.createRadialGradient(cx, H, 0, cx, H, rr);
      rg.addColorStop(0, `rgba(${tone.rgb},${0.85 * strength})`);
      rg.addColorStop(1, `rgba(${tone.rgb},0)`);
      g.fillStyle = rg;
      g.fillRect(cx - rr, H - rr, rr * 2, rr);
    }

    // 實體琴正在按的鍵：從琴鍵往上的光柱（練習時彈錯的是紅的）
    for (const pitch of s.live) {
      const r = keyRect(pitch, W);
      const rgb = (p?.wrong.has(pitch) ? c.wrong : c.live).rgb;
      const lg = g.createLinearGradient(0, H - LIVE_H, 0, H);
      lg.addColorStop(0, `rgba(${rgb},0)`);
      lg.addColorStop(1, `rgba(${rgb},0.9)`);
      g.fillStyle = lg;
      g.fillRect(r.x, H - LIVE_H, r.w, LIVE_H);
    }

    // 閃光：一圈往外擴的光，加上一道往上竄的光
    let keep = 0;
    for (const fl of f.flashes) {
      fl.age += dt;
      if (fl.age >= FLASH_SEC) continue;
      f.flashes[keep++] = fl;
      const t = fl.age / FLASH_SEC;
      const a = (1 - t) * (1 - t);
      const rr = Math.max(20, fl.w * 1.6) + 46 * t;
      const rg = g.createRadialGradient(fl.cx, H, 0, fl.cx, H, rr);
      rg.addColorStop(0, `rgba(${fl.rgb},${0.9 * a})`);
      rg.addColorStop(1, `rgba(${fl.rgb},0)`);
      g.fillStyle = rg;
      g.fillRect(fl.cx - rr, H - rr, rr * 2, rr);
      const sh = 60 + 90 * t;
      const sg = g.createLinearGradient(0, H - sh, 0, H);
      sg.addColorStop(0, `rgba(${fl.rgb},0)`);
      sg.addColorStop(1, `rgba(${fl.rgb},${0.7 * a})`);
      g.fillStyle = sg;
      g.fillRect(fl.cx - fl.w * 0.3, H - sh, fl.w * 0.6, sh);
    }
    f.flashes.length = keep;

    // 火花
    keep = 0;
    for (const q of f.particles) {
      q.life -= dt;
      if (q.life <= 0) continue;
      f.particles[keep++] = q;
      q.vy += GRAVITY * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      const a = q.life / q.max;
      g.globalAlpha = a;
      g.fillStyle = `rgb(${q.rgb})`;
      g.beginPath();
      g.arc(q.x, q.y, q.size * (0.5 + 0.5 * a), 0, TAU);
      g.fill();
    }
    f.particles.length = keep;
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';

    f.animating = f.particles.length > 0 || f.flashes.length > 0 || (!still && !!p && s.waiting && impacts.length > 0);
    if (f.animating && !f.raf) f.raf = requestAnimationFrame(tick);
  };

  /** 自己的動畫迴圈：props 剛畫過（播放中每一格都會）就讓給它，不重複畫 */
  const tick = (now: number) => {
    const f = fx.current;
    f.raf = 0;
    if (now - f.propT > 60) drawRef.current(now);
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
    <div className="fall" ref={boxRef}>
      <canvas ref={canvasRef} style={{ width: size.w, height: size.h }} />
    </div>
  );
}
