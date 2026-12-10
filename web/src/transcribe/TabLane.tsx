import { useEffect, useMemo, useRef, useState } from 'react';
import type { Note } from './engine';
import type { Practice } from '@arpeglow/midi-core/practice'; // pragma: allowlist secret
import { stringInstrument, type PracticeMethod } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import { useTheme } from '../theme';
import { defaultShowFingers, fingerSong, saveShowFingers, storedShowFingers, type Fingering } from './instrumentNotes';
import { pitchName } from './Fretboard';

/** canvas 不吃 CSS 變數，深淺色各一組（顏色跟瀑布、指板一致） */
const PALETTE = {
  dark: {
    bgTop: '#07080d',
    bgBottom: '#12162a',
    gutter: '#0b0d16',
    string: 'rgba(255,255,255,0.16)',
    beat: 'rgba(255,255,255,0.05)',
    label: '#c9cfdd',
    time: '#5b6377',
    note: { base: '#7c5cff', rgb: '140,110,255' },
    on: { base: '#22c55e', rgb: '74,222,128' },
    text: '#ffffff',
    outline: '#ffffff',
    warn: '#f59e0b',
    finger: '#ffd166',
    fingerText: '#1a1405',
  },
  light: {
    bgTop: '#fbfbfe',
    bgBottom: '#e9ecf7',
    gutter: '#f1f3fa',
    string: 'rgba(23,26,35,0.2)',
    beat: 'rgba(23,26,35,0.06)',
    label: '#1f2333',
    time: '#8a91a3',
    note: { base: '#6a46f5', rgb: '106,70,245' },
    on: { base: '#16a34a', rgb: '22,163,74' },
    text: '#ffffff',
    outline: '#1f2333',
    warn: '#b45309',
    finger: '#1f2333',
    fingerText: '#ffffff',
  },
};

interface Props {
  instrument: 'guitar' | 'ukulele';
  /** 編好的旋律或和弦（跟指板、跟彈判定同一份） */
  notes: Note[];
  /** 整首的指法（跟指板同一份）。沒給就自己算 */
  fingering?: Fingering | null;
  /** 播放位置（秒）：走到左邊那條線的時間 */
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
}

/** 左邊弦名那一欄（跟指板的弦名同寬） */
const GUTTER = 40;
/** 播放線離弦名欄多遠：留一點位置看剛彈過的音 */
const LEAD = 56;
const TAU = Math.PI * 2;
const reduceMotion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

/**
 * 吉他、烏克麗麗的 TAB 捲軸：取代鋼琴的瀑布。弦橫著排（最細的在上面，跟指板、六線譜一樣），
 * 音符從右邊往左走到播放線，上面寫第幾品，手可以先看後面要彈什麼。
 */
export function TabLane({ instrument, notes, fingering = null, position, pxPerSec, practice = null, waiting = false, paused = false, method }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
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
  const fingered = useMemo(() => fingering ?? fingerSong(notes, instrument), [fingering, notes, instrument]);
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
  const inst = stringInstrument(instrument);

  const latest = useRef({ notes, position, pxPerSec, practice, waiting, paused, size, theme, spots, ends, unplaced, showFingers });
  latest.current = { notes, position, pxPerSec, practice, waiting, paused, size, theme, spots, ends, unplaced, showFingers };
  const raf = useRef(0);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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
    const still = !!reduceMotion?.matches;
    const pulse = still ? 1 : 0.5 + 0.5 * Math.sin((now / 1000) * TAU * 1.5);

    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, c.bgTop);
    bg.addColorStop(1, c.bgBottom);
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    const rows = inst.open.length;
    // 上面留一條給「數字＝第幾品」的說明，不蓋到最細那根弦上的音
    const padTop = 28;
    const padBottom = 14;
    const rowH = (H - padTop - padBottom) / rows;
    // 顯示第 row 列 = 第 open.length-1-row 根弦（最細的在上面）
    const yOfString = (stringIndex: number) => padTop + (rows - 1 - stringIndex + 0.5) * rowH;
    const playX = GUTTER + LEAD;
    const xOf = (t: number) => playX + (t - s.position) * s.pxPerSec;
    const tLeft = s.position - (playX - GUTTER) / s.pxPerSec;
    const tRight = s.position + (W - playX) / s.pxPerSec;

    // 每秒一條直線，跟著音符往左移，看得出速度
    g.font = '10px system-ui';
    for (let sec = Math.ceil(tLeft); sec <= tRight; sec++) {
      const x = Math.round(xOf(sec));
      if (x < GUTTER) continue;
      g.fillStyle = c.beat;
      g.fillRect(x, 0, 1, H);
      if (sec % 5 === 0) {
        g.fillStyle = c.time;
        g.fillText(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`, x + 3, H - 3);
      }
    }

    // 弦
    for (let i = 0; i < rows; i++) {
      g.fillStyle = c.string;
      g.fillRect(GUTTER, Math.round(yOfString(i)), W - GUTTER, 1 + (i < rows / 2 && instrument === 'guitar' ? 1 : 0));
    }

    const p = s.practice;
    const step = p?.current ?? null;
    const barH = Math.max(6, Math.min(12, rowH * 0.32));
    const badge = Math.max(16, Math.min(24, rowH * 0.72));
    g.font = `700 ${Math.round(badge * 0.58)}px system-ui`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';

    /** 按不下去的音：放在音高最接近（空弦不高於它）的那根弦，空心框加 ✕，不寫品數 */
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
      if (x < GUTTER + badge / 2 - 2 || x > W + badge) return;
      const y = yOfString(row);
      g.globalAlpha = 0.9;
      g.strokeStyle = c.warn;
      g.lineWidth = 1.5;
      g.setLineDash([3, 2]);
      g.beginPath();
      g.roundRect(x - badge / 2, y - badge / 2, badge, badge, 6);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = c.warn;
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

      let tone = c.note;
      let alpha = 0.8;
      let target = false;
      if (p && !p.plays(n)) {
        alpha = 0.3;
      } else if (p && step && n.start >= step.time - 1e-6 && n.start <= step.waitAt + 1e-6) {
        // 現在這一組：彈對的變綠，還沒彈的會呼吸
        if (p.hit.has(n.pitch)) {
          tone = c.on;
          alpha = 1;
        } else {
          target = true;
          alpha = 1;
        }
      } else if (p && n.start < (step?.time ?? Infinity)) {
        // 已經彈過的組
        tone = c.on;
        alpha = 0.55;
      } else if (!p && sounding) {
        alpha = 1;
      }

      // 延音：沿著弦的一條
      const left = Math.max(GUTTER, x0);
      if (x1 > left) {
        g.globalAlpha = alpha * 0.55;
        g.fillStyle = tone.base;
        g.beginPath();
        g.roundRect(left, y - barH / 2, x1 - left, barH, barH / 2);
        g.fill();
      }

      // 品數：音還在響就停在播放線上，看得到現在按哪一格
      const bx = sounding || target ? Math.max(playX, x0) : x0;
      if (bx < GUTTER + badge / 2 - 2) continue;
      g.globalAlpha = alpha;
      if (target || (sounding && alpha === 1)) {
        g.shadowColor = `rgba(${tone.rgb},0.9)`;
        g.shadowBlur = target ? 6 + 14 * pulse : 12;
      }
      g.fillStyle = tone.base;
      g.beginPath();
      g.roundRect(bx - badge / 2, y - badge / 2, badge, badge, 6);
      g.fill();
      g.shadowBlur = 0;
      if (target) {
        g.globalAlpha = 0.4 + 0.6 * pulse;
        g.strokeStyle = c.outline;
        g.lineWidth = 1.5;
        g.beginPath();
        g.roundRect(bx - badge / 2 - 1.5, y - badge / 2 - 1.5, badge + 3, badge + 3, 7);
        g.stroke();
        g.globalAlpha = alpha;
      }
      g.fillStyle = c.text;
      g.fillText(String(spot.fret), bx, y + 0.5);
      // 手指：品數方塊右下角一個小圓，寫 1–4（空弦不寫）
      if (s.showFingers && spot.finger > 0) {
        const r = Math.max(6, Math.round(badge * 0.3));
        const fx = bx + badge / 2;
        const fy = y + badge / 2 - 1;
        g.fillStyle = c.finger;
        g.beginPath();
        g.arc(fx, fy, r, 0, TAU);
        g.fill();
        g.fillStyle = c.fingerText;
        g.font = `700 ${Math.round(r * 1.5)}px system-ui`;
        g.fillText(String(spot.finger), fx, fy + 0.5);
        g.font = `700 ${Math.round(badge * 0.58)}px system-ui`;
        g.fillStyle = c.text;
      }
    }
    g.globalAlpha = 1;
    g.textAlign = 'start';
    g.textBaseline = 'alphabetic';

    // 播放線
    const glow = g.createLinearGradient(playX - 14, 0, playX + 14, 0);
    glow.addColorStop(0, `rgba(${c.on.rgb},0)`);
    glow.addColorStop(0.5, `rgba(${c.on.rgb},0.18)`);
    glow.addColorStop(1, `rgba(${c.on.rgb},0)`);
    g.fillStyle = glow;
    g.fillRect(playX - 14, 0, 28, H);
    g.fillStyle = `rgba(${c.on.rgb},0.9)`;
    g.fillRect(playX - 1, 0, 2, H);

    // 弦名欄（蓋在走過頭的音符上面）
    g.fillStyle = c.gutter;
    g.fillRect(0, 0, GUTTER, H);
    g.fillStyle = c.label;
    g.font = '700 12px system-ui';
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    for (let i = 0; i < rows; i++) g.fillText(pitchName(inst.open[i]), GUTTER - 8, yOfString(i));
    g.textAlign = 'start';
    g.textBaseline = 'alphabetic';

    // 停著等使用者彈：自己接著畫，讓要彈的那組呼吸
    if (!still && p && s.waiting && !raf.current) {
      raf.current = requestAnimationFrame((t) => {
        raf.current = 0;
        drawRef.current(t);
      });
    }
  };

  useEffect(() => {
    drawRef.current(performance.now());
  });

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  return (
    <div className={`tab-lane ${instrument}`} ref={boxRef} data-fingers={showFingers ? 'on' : 'off'}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={`${instrument === 'guitar' ? '吉他' : '烏克麗麗'}指法捲軸：數字是第幾品${showFingers ? '，右下小圓是手指（程式推算）' : ''}，往左走到線上時彈`}
      />
      <span className="tab-lane-tools">
        <span className="tab-lane-hint" aria-hidden="true">
          {showFingers ? '小圓＝手指（程式推算）' : '數字＝第幾品，0＝空弦'}
        </span>
        <button type="button" className="tab-lane-fingers" aria-pressed={showFingers} onClick={toggleFingers}>
          顯示手指
        </button>
      </span>
    </div>
  );
}
