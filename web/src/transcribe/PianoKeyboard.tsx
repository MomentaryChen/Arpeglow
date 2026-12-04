import { memo, useEffect, useMemo, useRef, type ReactNode } from 'react';
import type { Note } from './engine';

const LOW = 21; // A0
const HIGH = 108; // C8
const BLACK = new Set([1, 3, 6, 8, 10]);
const WHITE_COUNT = 52;

interface Key {
  pitch: number;
  black: boolean;
  /** 白鍵：第幾個白鍵；黑鍵：左邊那個白鍵的序號 */
  slot: number;
}

const KEYS: Key[] = (() => {
  const keys: Key[] = [];
  let white = -1;
  for (let p = LOW; p <= HIGH; p++) {
    const black = BLACK.has(p % 12);
    if (!black) white++;
    keys.push({ pitch: p, black, slot: white });
  }
  return keys;
})();

/**
 * 某個音高的琴鍵在鍵盤上的水平範圍，以鍵盤總寬 width（px）計算。
 * 瀑布檢視也用這個，確保落下的音符和琴鍵對齊。
 */
export function keyRect(pitch: number, width: number): { x: number; w: number; black: boolean } {
  const k = KEYS[Math.min(Math.max(pitch, LOW), HIGH) - LOW];
  const w = width / WHITE_COUNT;
  return k.black ? { x: (k.slot + 1) * w - w * 0.3, w: w * 0.6, black: true } : { x: k.slot * w, w, black: false };
}

/** position 時正在按住的音高 */
export function activePitches(notes: Note[], position: number): Set<number> {
  const out = new Set<number>();
  for (const n of notes) {
    if (n.start > position) break; // notes 依開始時間排序
    if (n.start + n.duration > position) out.add(n.pitch);
  }
  return out;
}

interface Props {
  notes: Note[];
  position: number;
  /** 點琴鍵試音 */
  onKey: (pitch: number) => void;
  /** 放在鍵盤正上方、和鍵盤一起左右捲動的內容（瀑布） */
  above?: ReactNode;
}

/** 88 鍵鍵盤：播放時亮起正在按的鍵 */
export function PianoKeyboard({ notes, position, onKey, above }: Props) {
  const active = activePitches(notes, position);
  // 只有亮起的鍵改變時才重畫 88 個鍵
  const activeKey = [...active].sort((a, b) => a - b).join(',');
  const activeSet = useMemo(() => new Set(activeKey ? activeKey.split(',').map(Number) : []), [activeKey]);
  const scrollRef = useRef<HTMLDivElement>(null);

  // 螢幕比鍵盤窄（手機）時會左右捲動：一開始置中在中央 C，播放時亮起的鍵跑出畫面就捲過去
  useEffect(() => {
    const el = scrollRef.current;
    if (el && el.scrollWidth > el.clientWidth) el.scrollLeft = keyCenter(el, 60) - el.clientWidth / 2;
  }, []);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || el.scrollWidth <= el.clientWidth || activeSet.size === 0) return;
    const xs = [...activeSet].map((p) => keyCenter(el, p));
    const lo = Math.min(...xs);
    const hi = Math.max(...xs);
    const margin = 24;
    if (lo >= el.scrollLeft + margin && hi <= el.scrollLeft + el.clientWidth - margin) return;
    el.scrollTo({ left: (lo + hi) / 2 - el.clientWidth / 2, behavior: 'smooth' });
  }, [activeSet]);

  return (
    <div className={`kbd-scroll${above ? ' with-fall' : ''}`} ref={scrollRef}>
      {above}
      <Keys active={activeSet} onKey={onKey} />
    </div>
  );
}

/** 某個音高的琴鍵中心在捲動內容中的 x 座標（px） */
function keyCenter(el: HTMLDivElement, pitch: number): number {
  const r = keyRect(pitch, el.scrollWidth);
  return r.x + r.w / 2;
}

const Keys = memo(function Keys({ active, onKey }: { active: Set<number>; onKey: (pitch: number) => void }) {
  const w = 100 / WHITE_COUNT;
  return (
    <div className="kbd" role="group" aria-label="鋼琴鍵盤，點琴鍵可以試音">
      {KEYS.map((k) => (
        <button
          key={k.pitch}
          type="button"
          className={`${k.black ? 'kbd-black' : 'kbd-white'}${active.has(k.pitch) ? ' on' : ''}`}
          style={k.black ? { left: `${(k.slot + 1) * w - w * 0.3}%`, width: `${w * 0.6}%` } : { left: `${k.slot * w}%`, width: `${w}%` }}
          onPointerDown={(e) => {
            e.preventDefault();
            onKey(k.pitch);
          }}
          tabIndex={-1}
          aria-label={`MIDI ${k.pitch}`}
        >
          {k.pitch % 12 === 0 && <span>C{k.pitch / 12 - 1}</span>}
        </button>
      ))}
    </div>
  );
});
