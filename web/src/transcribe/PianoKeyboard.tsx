import { memo, useMemo } from 'react';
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
}

/** 88 鍵鍵盤：播放時亮起正在按的鍵 */
export function PianoKeyboard({ notes, position, onKey }: Props) {
  const active = activePitches(notes, position);
  // 只有亮起的鍵改變時才重畫 88 個鍵
  const activeKey = [...active].sort((a, b) => a - b).join(',');
  const activeSet = useMemo(() => new Set(activeKey ? activeKey.split(',').map(Number) : []), [activeKey]);
  return <Keys active={activeSet} onKey={onKey} />;
}

const Keys = memo(function Keys({ active, onKey }: { active: Set<number>; onKey: (pitch: number) => void }) {
  const w = 100 / WHITE_COUNT;
  return (
    <div className="kbd-scroll">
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
    </div>
  );
});
