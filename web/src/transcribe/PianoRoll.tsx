import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useMessages } from '../i18n';
import { pianoRollMessages } from './pianoRoll.messages';
import type { Note } from './engine';
import { useTheme } from '../theme';
import { clampPitch } from './noteEdit';
import { useNoteEdit } from './noteEditContext';
import { readScoreColors } from './scoreColors';

const HEIGHT = 320;
const KEYS_W = 36; // 左側音名欄寬
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const BLACK = new Set([1, 3, 6, 8, 10]);

function pitchLabel(pitch: number): string {
  const name = NAMES[((pitch % 12) + 12) % 12];
  return `${name}${Math.floor(pitch / 12) - 1}`;
}

/** 拖曳中的音高（還沒寫回音符列表，避免每移動一點就重算整頁） */
interface DragPitch {
  index: number;
  pitch: number;
}

/** canvas 不吃 CSS 變數，深淺色各準備一組 */
const PALETTE = {
  dark: { bg: '#12141a', blackRow: '#0d0f13', octave: '#262b36', gridMajor: '#2e3442', gridMinor: '#1c2029', label: '#5b6377', keys: '#161a22', keyText: '#8d95a8', note: (v: number) => `hsl(258 90% ${45 + v * 30}%)`, sounding: '#4ade80', head: '#22c55e' },
  light: { bg: '#ffffff', blackRow: '#f1f2f7', octave: '#d5d9e4', gridMajor: '#d5d9e4', gridMinor: '#eceef4', label: '#8a91a3', keys: '#f6f7fb', keyText: '#5e6678', note: (v: number) => `hsl(258 85% ${68 - v * 26}%)`, sounding: '#16a34a', head: '#16a34a' },
};

/** 轉譜頁的卷簾用譜紙的配色（scoreTokens.css）：綠色留給練習時彈對的音，正在響的音用墨色 */
function scorePalette(el: Element): (typeof PALETTE)['dark'] {
  const { v, rgb } = readScoreColors(el);
  const inst = rgb('inst');
  return { bg: v('paper'), blackRow: v('fold'), octave: v('ghost'), gridMajor: v('ghost'), gridMinor: v('sheet2'), label: v('faint'), keys: v('sheet2'), keyText: v('ink2'), note: (vel) => `rgba(${inst},${0.5 + vel * 0.5})`, sounding: v('ink'), head: v('ink') };
}

interface Props {
  notes: Note[];
  duration: number;
  /** 播放位置（秒） */
  position: number;
  /** 播放中時自動捲動跟著播放線 */
  follow: boolean;
  onSeek: (sec: number) => void;
}

/**
 * 鋼琴卷簾。外層 div 負責水平捲動（內含一個撐開寬度的空白元素），
 * canvas 用 sticky 固定在可視範圍，只畫看得到的那一段，長曲子也不會超過 canvas 尺寸上限。
 */
export function PianoRoll({ notes, duration, position, follow, onSeek }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pxPerSec, setPxPerSec] = useState(80);
  const [scrollX, setScrollX] = useState(0);
  const [viewW, setViewW] = useState(800);
  const [dragPitch, setDragPitch] = useState<DragPitch | null>(null);
  const theme = useTheme();
  const edit = useNoteEdit();
  const onScorePaper = !!edit;
  const editing = edit?.editing ?? false;
  const selected = editing && edit && edit.selected != null && edit.selected < notes.length ? edit.selected : null;
  /** 拖曳過程的幾何與待寫回的音高。notes 被換掉（例如重算門檻）時放棄，避免改到別的音 */
  const dragRef = useRef<{ index: number; startY: number; startPitch: number; rowH: number; pending: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const editRef = useRef(edit);
  editRef.current = edit;
  const liveDrag = dragPitch && dragPitch.index < notes.length ? dragPitch : null;

  // 音域：依音符決定，上下各留一點空間。88 鍵以內的曲子跟以前一樣；
  // 編輯把音高拉到 0–127 的邊界外時，把視窗拉開，那個音才點得到。
  let minPitch = 127;
  let maxPitch = 0;
  for (const n of notes) {
    if (n.pitch < minPitch) minPitch = n.pitch;
    if (n.pitch > maxPitch) maxPitch = n.pitch;
  }
  if (liveDrag) {
    if (liveDrag.pitch < minPitch) minPitch = liveDrag.pitch;
    if (liveDrag.pitch > maxPitch) maxPitch = liveDrag.pitch;
  }
  let lo: number;
  let hi: number;
  if (minPitch > maxPitch) {
    lo = 48;
    hi = 84;
  } else {
    lo = Math.max(21, minPitch - 2);
    hi = Math.min(108, maxPitch + 2);
    if (minPitch < lo) lo = Math.max(0, minPitch - 2);
    if (maxPitch > hi) hi = Math.min(127, maxPitch + 2);
  }
  const rowH = HEIGHT / (hi - lo + 1);
  const contentW = Math.max(viewW, KEYS_W + duration * pxPerSec + 40);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 播放時，播放線跑出畫面就翻頁
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !follow) return;
    const x = KEYS_W + position * pxPerSec;
    if (x < el.scrollLeft + KEYS_W || x > el.scrollLeft + el.clientWidth - 40) {
      el.scrollLeft = x - KEYS_W - el.clientWidth * 0.15;
    }
  }, [position, follow, pxPerSec]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = devicePixelRatio || 1;
    cv.width = Math.round(viewW * dpr);
    cv.height = Math.round(HEIGHT * dpr);
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const c = onScorePaper ? scorePalette(cv) : PALETTE[theme];
    g.fillStyle = c.bg;
    g.fillRect(0, 0, viewW, HEIGHT);

    const t0 = scrollX / pxPerSec;
    const t1 = (scrollX + viewW) / pxPerSec;
    const xOf = (t: number) => KEYS_W + (t - t0) * pxPerSec;
    const yOf = (p: number) => (hi - p) * rowH;

    // 黑鍵列底色
    for (let p = lo; p <= hi; p++) {
      if (BLACK.has(p % 12)) {
        g.fillStyle = c.blackRow;
        g.fillRect(KEYS_W, yOf(p), viewW, rowH);
      }
      if (p % 12 === 0) {
        g.fillStyle = c.octave;
        g.fillRect(KEYS_W, yOf(p) + rowH - 1, viewW, 1);
      }
    }
    // 秒數格線
    const step = pxPerSec >= 60 ? 1 : pxPerSec >= 20 ? 5 : 10;
    g.font = '10px system-ui';
    for (let s = Math.ceil(t0 / step) * step; s <= t1; s += step) {
      const x = xOf(s);
      g.fillStyle = s % (step * 5) === 0 ? c.gridMajor : c.gridMinor;
      g.fillRect(x, 0, 1, HEIGHT);
      if (s % (step * 5) === 0) {
        g.fillStyle = c.label;
        g.fillText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, x + 3, 11);
      }
    }
    // 音符：亮度代表力度；正在響的音用綠色，和下方鍵盤亮起的鍵對得上
    // 拖曳時先畫預覽音高，放開才寫回（水平位置不變）
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      if (n.start > t1) break; // notes 已依開始時間排序
      if (n.start + n.duration < t0) continue;
      const pitch = liveDrag?.index === i ? liveDrag.pitch : n.pitch;
      const x = xOf(n.start);
      const w = Math.max(2, n.duration * pxPerSec);
      const sounding = n.start <= position && n.start + n.duration > position;
      g.fillStyle = sounding ? c.sounding : c.note(n.velocity);
      g.fillRect(x, yOf(pitch) + 0.5, w, Math.max(1, rowH - 1));
    }
    if (selected != null) {
      const n = notes[selected];
      const pitch = liveDrag?.index === selected ? liveDrag.pitch : n.pitch;
      const visEnd = n.start + Math.max(n.duration, 2 / pxPerSec);
      if (n.start <= t1 && visEnd >= t0) {
        const x = xOf(n.start);
        const w = Math.max(2, n.duration * pxPerSec);
        const y = yOf(pitch) + 0.5;
        const h = Math.max(1, rowH - 1);
        g.lineWidth = 2;
        g.strokeStyle = readScoreColors(cv).v('blue');
        g.strokeRect(x + 1, y + 1, Math.max(0, w - 2), Math.max(0, h - 2));
      }
    }
    // 播放線
    const px = xOf(position);
    if (px >= KEYS_W && px <= viewW) {
      g.fillStyle = c.head;
      g.fillRect(px, 0, 2, HEIGHT);
    }
    // 左側音名
    g.fillStyle = c.keys;
    g.fillRect(0, 0, KEYS_W, HEIGHT);
    g.fillStyle = c.keyText;
    for (let p = lo; p <= hi; p++) {
      if (p % 12 === 0 && rowH * 12 >= 14) g.fillText(`${NAMES[0]}${p / 12 - 1}`, 4, yOf(p) + rowH - 1);
    }
  }, [notes, lo, hi, rowH, pxPerSec, scrollX, viewW, position, theme, onScorePaper, selected, liveDrag]);

  // 音符列表被換掉（調整門檻會整份重算）時，進行中的拖曳對不上索引，直接放棄
  useEffect(() => {
    dragRef.current = null;
    setDragPitch(null);
  }, [notes]);

  function seekAt(clientX: number) {
    const el = scrollRef.current!;
    const x = clientX - el.getBoundingClientRect().left;
    if (x < KEYS_W) return;
    onSeek(Math.max(0, Math.min(duration, (scrollX + x - KEYS_W) / pxPerSec)));
  }

  /** 把游標換成時間與音高列。點在音名欄上則不算。 */
  function pointAt(clientX: number, clientY: number): { t: number; pitch: number } | null {
    const cv = canvasRef.current;
    if (!cv || rowH <= 0) return null;
    const r = cv.getBoundingClientRect();
    const x = clientX - r.left;
    const y = clientY - r.top;
    if (x < KEYS_W || y < 0 || y >= HEIGHT) return null;
    return { t: (scrollX + x - KEYS_W) / pxPerSec, pitch: hi - Math.floor(y / rowH) };
  }

  /** 點到的音符。重疊時取後畫的那個（在上面）。用畫面上的音高，拖曳中的音也點得到。 */
  function noteAt(clientX: number, clientY: number): number | null {
    const pt = pointAt(clientX, clientY);
    if (!pt) return null;
    const minDur = 2 / pxPerSec;
    let found: number | null = null;
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      if (n.start > pt.t) break;
      const end = n.start + Math.max(n.duration, minDur);
      if (pt.t < n.start || pt.t > end) continue;
      const pitch = liveDrag?.index === i ? liveDrag.pitch : n.pitch;
      if (pitch !== pt.pitch) continue;
      found = i;
    }
    return found;
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (!editing || !edit || e.button !== 0) return;
    const index = noteAt(e.clientX, e.clientY);
    if (index == null) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      index,
      startY: e.clientY,
      startPitch: liveDrag?.index === index ? liveDrag.pitch : notes[index].pitch,
      rowH,
      pending: liveDrag?.index === index ? liveDrag.pitch : notes[index].pitch,
      moved: false,
    };
    edit.select(index);
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d || !editing) return;
    const dy = d.startY - e.clientY;
    if (!d.moved && Math.abs(dy) < 3) return;
    d.moved = true;
    const pitch = clampPitch(d.startPitch + Math.round(dy / d.rowH));
    if (pitch === d.pending) return;
    d.pending = pitch;
    setDragPitch({ index: d.index, pitch });
  }

  function endDrag() {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    if (d.moved) {
      // click 會接在 pointerup 後面；若 preventDefault 沒擋掉，不要把放開的位置當成跳轉。
      // 沒有 click 時，下一個任務清掉旗標，避免下一次點擊被吃掉。
      suppressClick.current = true;
      setTimeout(() => {
        suppressClick.current = false;
      }, 0);
      editRef.current?.setPitch(d.index, d.pending);
    }
    setDragPitch(null);
  }

  function zoom(factor: number) {
    const el = scrollRef.current!;
    const center = (el.scrollLeft + el.clientWidth / 2) / pxPerSec;
    const next = Math.max(5, Math.min(400, pxPerSec * factor));
    setPxPerSec(next);
    requestAnimationFrame(() => (el.scrollLeft = center * next - el.clientWidth / 2));
  }

  function onRollClick(e: ReactMouseEvent<HTMLDivElement>) {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (editing && edit) {
      const index = noteAt(e.clientX, e.clientY);
      if (index != null) {
        edit.select(index);
        return;
      }
      edit.select(null);
    }
    seekAt(e.clientX);
  }

  const t = useMessages(pianoRollMessages);
  const shownPitch = selected != null ? (liveDrag?.index === selected ? liveDrag.pitch : notes[selected].pitch) : null;

  return (
    <div className="roll">
      <div className="roll-tools">
        <span className="view-title">
          {t.title}{' '}
          <span className="muted small">
            {editing ? t.editHint : t.seekHint}
          </span>
          {shownPitch != null && <span className="muted small">{t.selected(pitchLabel(shownPitch))}</span>}
        </span>
        <span className="roll-actions">
          {edit && editing && (
            <span className="roll-edit">
              <button type="button" onClick={edit.removeSelected} disabled={selected == null}>
                {t.remove}
              </button>
              <button type="button" onClick={edit.restore} disabled={!edit.dirty}>
                {t.undo}
              </button>
            </span>
          )}
          <span className="roll-zoom">
            <button onClick={() => zoom(1 / 1.5)} aria-label={t.zoomOut}>－</button>
            <button onClick={() => zoom(1.5)} aria-label={t.zoomIn}>＋</button>
          </span>
        </span>
      </div>
      <div
        className={`roll-scroll${editing ? ' is-editing' : ''}${liveDrag ? ' is-dragging' : ''}`}
        ref={scrollRef}
        onScroll={(e) => setScrollX(e.currentTarget.scrollLeft)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClick={onRollClick}
      >
        <div style={{ width: contentW, height: HEIGHT }}>
          <canvas ref={canvasRef} style={{ width: viewW, height: HEIGHT }} />
        </div>
      </div>
    </div>
  );
}
