import { useEffect, useRef, useState } from 'react';
import type { Note } from './engine';
import { useTheme } from '../theme';

/** 線距（px），整張譜的尺寸都以它為基準 */
const G = 12;
const HEIGHT = 330;
/** 左側譜號區寬度 */
const CLEF_W = 58;
/** 播放線固定在譜號區右邊、可視寬度的這個比例處（像 Simply Piano：譜往左流、游標不動） */
const CURSOR_AT = 0.25;
/** 高音譜表最上線（F5）與最下線（E4）的 y */
const TREBLE_TOP = 84;
const TREBLE_BOTTOM = TREBLE_TOP + 4 * G;
/** 低音譜表最上線（A3）與最下線（G2）的 y；中間留給中央 C 附近的加線 */
const BASS_TOP = TREBLE_BOTTOM + 6 * G;
const BASS_BOTTOM = BASS_TOP + 4 * G;

/** 自然音級：音高 → 第幾個白鍵（C0 = 0）與是否升記號。黑鍵一律寫成升記號 */
const LETTER = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
const SHARP = new Set([1, 3, 6, 8, 10]);
/** 以自然音級計：E4 = 30（高音譜最下線）、G2 = 18（低音譜最下線） */
const step = (pitch: number) => (Math.floor(pitch / 12) - 1) * 7 + LETTER[pitch % 12];
const TREBLE_LO = 30; // E4
const TREBLE_HI = 38; // F5
const BASS_LO = 18; // G2
const BASS_HI = 26; // A3
/** 超出這麼多條加線就移八度畫並標 8va / 8vb，免得加線疊成一座塔 */
const MAX_LEDGER_STEPS = 10;

const PALETTE = {
  dark: { bg: '#161a22', line: '#8b93a7', ink: '#f4f6fb', past: '#79819a', on: '#4ade80', head: '#22c55e', tail: 0.35, label: '#79819a', grid: '#232836', panel: '#161a22' },
  light: { bg: '#ffffff', line: '#5e6678', ink: '#0f1115', past: '#9aa1b1', on: '#16a34a', head: '#16a34a', tail: 0.3, label: '#5e6678', grid: '#eef0f5', panel: '#ffffff' },
};

/** 這台裝置的字型畫不畫得出 𝄞 / 𝄢（畫不出來就退回字母 G / F） */
let clefGlyphsOk: boolean | null = null;
function hasClefGlyphs(): boolean {
  if (clefGlyphsOk !== null) return clefGlyphsOk;
  try {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 40;
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    const draw = (ch: string) => {
      g.clearRect(0, 0, 40, 40);
      g.font = `30px ${CLEF_FONT}`;
      g.fillText(ch, 4, 32);
      return g.getImageData(0, 0, 40, 40).data.join(',');
    };
    // 和一個一定沒有字形的私用區字元比較：一樣就代表畫出來的是「豆腐」
    clefGlyphsOk = draw('𝄞') !== draw('\u{10FFFD}');
  } catch {
    clefGlyphsOk = false;
  }
  return clefGlyphsOk;
}
const CLEF_FONT = '"Noto Music", "Segoe UI Symbol", "Apple Symbols", "Bravura", serif';

interface Placed {
  note: Note;
  y: number;
  sharp: boolean;
  /** 偏移幾個符頭寬（和弦裡相鄰二度要錯開） */
  shift: number;
  ledgers: number[];
  octaveMark: '' | '8va' | '8vb';
}

/** 把一個音放到大譜表上：中央 C 以上高音譜、以下低音譜 */
function place(n: Note): Omit<Placed, 'shift'> {
  const sharp = SHARP.has(n.pitch % 12);
  let s = step(n.pitch);
  const treble = n.pitch >= 60;
  let octaveMark: Placed['octaveMark'] = '';
  if (treble && s > TREBLE_HI + MAX_LEDGER_STEPS) {
    s -= 7;
    octaveMark = '8va';
  } else if (!treble && s < BASS_LO - MAX_LEDGER_STEPS) {
    s += 7;
    octaveMark = '8vb';
  }
  const [lo, hi, bottom] = treble ? [TREBLE_LO, TREBLE_HI, TREBLE_BOTTOM] : [BASS_LO, BASS_HI, BASS_BOTTOM];
  const yOf = (st: number) => bottom - ((st - lo) * G) / 2;
  const ledgers: number[] = [];
  for (let l = lo - 2; l >= s; l -= 2) ledgers.push(yOf(l));
  for (let l = hi + 2; l <= s; l += 2) ledgers.push(yOf(l));
  return { note: n, y: yOf(s), sharp, ledgers, octaveMark };
}

interface Props {
  notes: Note[];
  duration: number;
  position: number;
  onSeek: (sec: number) => void;
}

/**
 * 依時間比例排列的大譜表（高音譜 + 低音譜）。
 * 音符的水平位置就是它的時間，後面拖一條淡淡的尾巴代表長度；
 * 沒有拍子 / 小節資訊，所以不畫符桿和小節線。
 * 外殼和 PianoRoll 一樣（外層捲動、canvas sticky），但不翻頁：播放時游標固定、譜面連續往左流。
 * 暫停時可以自己左右捲動看譜，點譜面就把那個位置拉到游標上。
 */
export function StaffView({ notes, duration, position, onSeek }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pxPerSec, setPxPerSec] = useState(120);
  const [scrollX, setScrollX] = useState(0);
  const [viewW, setViewW] = useState(800);
  const theme = useTheme();
  /** 時間 0 在捲動內容中的 x。前面留出游標左邊那段空白，從頭播放時游標就已經在固定位置 */
  const origin = CLEF_W + Math.max(22, (viewW - CLEF_W) * CURSOR_AT);
  // 右邊也補一段，播到最後一個音時游標仍停在同一個位置
  const contentW = origin + duration * pxPerSec + (viewW - origin);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = devicePixelRatio || 1;
    cv.width = Math.round(viewW * dpr);
    cv.height = Math.round(HEIGHT * dpr);
  }, [viewW]);

  // 位置一變（播放、拖進度條、點譜面）譜面就對齊到游標，游標本身不動。
  // scrollLeft = position * pxPerSec 時游標正好在 origin
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = position * pxPerSec;
  }, [position, pxPerSec, viewW]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = devicePixelRatio || 1;
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const c = PALETTE[theme];
    g.fillStyle = c.bg;
    g.fillRect(0, 0, viewW, HEIGHT);

    const t0 = scrollX / pxPerSec;
    const t1 = (scrollX + viewW) / pxPerSec;
    const xOf = (t: number) => origin + (t - t0) * pxPerSec;

    // 時間刻度：淡淡的直線 + 上方標籤
    const stepSec = pxPerSec >= 60 ? 1 : pxPerSec >= 20 ? 5 : 10;
    g.font = '10px system-ui';
    for (let s = Math.ceil(t0 / stepSec) * stepSec; s <= t1; s += stepSec) {
      const x = Math.round(xOf(s));
      if (s % (stepSec * 5) === 0) {
        g.fillStyle = c.grid;
        g.fillRect(x, TREBLE_TOP - 2 * G, 1, BASS_BOTTOM - TREBLE_TOP + 4 * G);
        g.fillStyle = c.label;
        g.fillText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, x + 3, 12);
      }
    }

    // 五線
    g.fillStyle = c.line;
    for (const top of [TREBLE_TOP, BASS_TOP]) {
      for (let i = 0; i < 5; i++) g.fillRect(0, top + i * G, viewW, 1);
    }

    // 音符
    const rx = G * 0.66;
    const ry = G * 0.47;
    const placed: Placed[] = [];
    for (const n of notes) {
      if (n.start > t1 + 0.1) break; // notes 依開始時間排序
      if (n.start + n.duration < t0 - 0.1) continue;
      const p = place(n);
      // 和弦（幾乎同時開始）裡相差二度的兩個音，符頭左右錯開
      let shift = 0;
      for (let i = placed.length - 1; i >= 0 && n.start - placed[i].note.start < 0.03; i--) {
        const q = placed[i];
        if (Math.abs(q.y - p.y) < G * 0.6 && q.shift === 0 && (q.note.pitch >= 60) === (n.pitch >= 60)) shift = 1;
      }
      placed.push({ ...p, shift });
    }
    for (const p of placed) {
      const { note: n } = p;
      const end = n.start + n.duration;
      const sounding = n.start <= position && end > position;
      const color = sounding ? c.on : end <= position ? c.past : c.ink;
      const x = xOf(n.start) + p.shift * rx * 1.9;

      // 時值尾巴
      g.globalAlpha = c.tail + 0.25 * n.velocity;
      g.fillStyle = color;
      g.fillRect(x, p.y - G * 0.17, Math.max(0, n.duration * pxPerSec - rx), G * 0.34);
      g.globalAlpha = 1;

      // 加線
      g.fillStyle = c.line;
      for (const ly of p.ledgers) g.fillRect(x - rx * 1.6, Math.round(ly), rx * 3.2, 1.5);

      // 符頭
      g.fillStyle = color;
      g.beginPath();
      g.ellipse(x, p.y + 0.5, rx, ry, -0.35, 0, Math.PI * 2);
      g.fill();
      if (p.sharp) {
        g.font = `${G * 1.7}px serif`;
        g.textAlign = 'right';
        g.textBaseline = 'middle';
        g.fillText('♯', x - rx - 2, p.y + 1);
      }
      if (p.octaveMark) {
        g.font = `italic ${G * 1.1}px serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(p.octaveMark, x, p.octaveMark === '8va' ? p.y - G * 1.8 : p.y + G * 1.8);
      }
      g.textAlign = 'left';
      g.textBaseline = 'alphabetic';
    }

    // 播放線
    const px = xOf(position);
    if (px >= CLEF_W && px <= viewW) {
      g.fillStyle = c.head;
      g.fillRect(px, TREBLE_TOP - 3 * G, 2, BASS_BOTTOM - TREBLE_TOP + 6 * G);
    }

    // 左側固定的譜號區：蓋住捲到左邊的音符
    g.fillStyle = c.panel;
    g.fillRect(0, 0, CLEF_W, HEIGHT);
    g.fillStyle = c.line;
    for (const top of [TREBLE_TOP, BASS_TOP]) {
      for (let i = 0; i < 5; i++) g.fillRect(8, top + i * G, CLEF_W - 8, 1);
    }
    g.fillRect(8, TREBLE_TOP, 2, BASS_BOTTOM - TREBLE_TOP + 1); // 大譜表左邊的連接線
    g.fillStyle = c.ink;
    if (hasClefGlyphs()) {
      g.font = `${G * 6.6}px ${CLEF_FONT}`;
      g.textBaseline = 'alphabetic';
      g.fillText('𝄞', 14, TREBLE_BOTTOM + G * 1.45);
      g.font = `${G * 3.7}px ${CLEF_FONT}`;
      g.fillText('𝄢', 14, BASS_TOP + G * 3.05);
    } else {
      g.font = `bold ${G * 3}px serif`;
      g.textBaseline = 'middle';
      g.fillText('G', 18, TREBLE_TOP + G * 3);
      g.fillText('F', 18, BASS_TOP + G);
      g.textBaseline = 'alphabetic';
    }
  }, [notes, pxPerSec, scrollX, viewW, position, theme, origin]);

  function seekAt(clientX: number) {
    const el = scrollRef.current!;
    const x = clientX - el.getBoundingClientRect().left;
    if (x < CLEF_W) return;
    onSeek(Math.max(0, Math.min(duration, (scrollX + x - origin) / pxPerSec)));
  }

  function zoom(factor: number) {
    const el = scrollRef.current!;
    const at = el.scrollLeft / pxPerSec; // 游標所在的時間，縮放後維持在游標上
    const next = Math.max(15, Math.min(400, pxPerSec * factor));
    setPxPerSec(next);
    requestAnimationFrame(() => (el.scrollLeft = at * next));
  }

  return (
    <div className="roll staff">
      <div className="roll-tools">
        <span className="view-title">
          五線譜 <span className="muted small hint">譜面往左流到綠線時彈奏，點譜面可以跳到該位置</span>
        </span>
        <span className="roll-zoom">
          <button onClick={() => zoom(1 / 1.5)} aria-label="縮小">－</button>
          <button onClick={() => zoom(1.5)} aria-label="放大">＋</button>
        </span>
      </div>
      <div className="roll-scroll" ref={scrollRef} onScroll={(e) => setScrollX(e.currentTarget.scrollLeft)} onClick={(e) => seekAt(e.clientX)}>
        <div style={{ width: contentW, height: HEIGHT }}>
          <canvas ref={canvasRef} style={{ width: viewW, height: HEIGHT }} />
        </div>
      </div>
    </div>
  );
}
