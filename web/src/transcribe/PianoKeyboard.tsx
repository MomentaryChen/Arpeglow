import { memo, useEffect, useMemo, useRef, type ReactNode } from 'react';
import type { Note } from './engine';
import { attachComputerKeys, labelsFor, MAX_OCTAVE, MIN_OCTAVE, rangeText, setComputerKeysEnabled, shiftOctave, useComputerKeys } from './computerKeys';
import { pressScreenKey, releaseAllScreenKeys, releaseScreenKey } from './screenPiano';
import { octaveOf, type NoteNameStyle } from '@arpeglow/midi-core/noteNames'; // pragma: allowlist secret
import { Icon } from '../components/Icon';
import { rich, useMessages } from '../i18n';
import { pianoKeyboardMessages } from './pianoKeyboard.messages';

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
  /** 放在鍵盤正上方、和鍵盤一起左右捲動的內容（瀑布） */
  above?: ReactNode;
  /** 實體琴上正在按（或被延音踏板延住）的鍵 */
  live?: Set<number>;
  /** 練習時彈錯的鍵（標紅） */
  wrong?: Set<number>;
  /** 琴鍵上標音名：12 個音級（C 開始）的名字與寫法；null = 不標（只有 C 標八度，跟以前一樣） */
  names?: KeyNames | null;
  /**
   * 跟彈的專注版面：只剩一條矮的鍵盤（不畫瀑布、不放下面的說明列，說明列改放在設定抽屜裡，見 KeyboardLegend）。
   * 這時亮的鍵改看 practiceKeys：要彈的鍵一種顏色、彈對的鍵綠色
   */
  strip?: boolean;
  /** 跟彈這一組要彈的鍵與已經彈對的鍵（有給就取代「正在響的音」亮鍵） */
  practiceKeys?: { target: Set<number>; hit: Set<number> } | null;
}

export interface KeyNames {
  labels: readonly string[];
  style: NoteNameStyle;
}

const EMPTY = new Set<number>();

/** 集合內容沒變就沿用同一個物件，88 個鍵才不會每次都重畫 */
function useStableSet(set: Set<number>): Set<number> {
  const key = [...set].sort((a, b) => a - b).join(',');
  return useMemo(() => new Set(key ? key.split(',').map(Number) : []), [key]);
}

/** 88 鍵鍵盤：播放時亮起正在按的鍵 */
export function PianoKeyboard({ notes, position, above, live = EMPTY, wrong = EMPTY, names = null, strip = false, practiceKeys = null }: Props) {
  // 只有亮起的鍵改變時才重畫 88 個鍵
  const activeSet = useStableSet(practiceKeys ? practiceKeys.hit : activePitches(notes, position));
  const targetSet = useStableSet(practiceKeys ? new Set([...practiceKeys.target].filter((p) => !practiceKeys.hit.has(p))) : EMPTY);
  const liveSet = useStableSet(live);
  const wrongSet = useStableSet(wrong);
  const scrollRef = useRef<HTMLDivElement>(null);

  // 在鍵盤外放開滑鼠、切走視窗、離開頁面：放開所有用滑鼠按著的鍵，不會卡音
  useEffect(() => {
    const up = () => releaseAllScreenKeys('pointer');
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    addEventListener('blur', up);
    return () => {
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      removeEventListener('blur', up);
      up();
    };
  }, []);

  // 電腦鍵盤彈奏：頁面上有鋼琴鍵盤時才聽按鍵
  useEffect(() => attachComputerKeys(), []);
  const ck = useComputerKeys();
  const labels = useMemo(() => (ck.enabled ? labelsFor(ck.octave) : NO_LABELS), [ck.enabled, ck.octave]);

  // 螢幕比鍵盤窄（手機）時會左右捲動：一開始置中在中央 C，播放時亮起的鍵跑出畫面就捲過去
  useEffect(() => {
    const el = scrollRef.current;
    if (el && el.scrollWidth > el.clientWidth) el.scrollLeft = keyCenter(el, 60) - el.clientWidth / 2;
  }, []);
  useEffect(() => {
    const el = scrollRef.current;
    const shown = [...activeSet, ...targetSet, ...liveSet];
    if (!el || el.scrollWidth <= el.clientWidth || shown.length === 0) return;
    const xs = shown.map((p) => keyCenter(el, p));
    const lo = Math.min(...xs);
    const hi = Math.max(...xs);
    const margin = 24;
    if (lo >= el.scrollLeft + margin && hi <= el.scrollLeft + el.clientWidth - margin) return;
    el.scrollTo({ left: (lo + hi) / 2 - el.clientWidth / 2, behavior: 'smooth' });
  }, [activeSet, targetSet, liveSet]);

  return (
    <>
      <div className={`kbd-scroll${above ? ' with-fall' : ''}${strip ? ' kbd-strip' : ''}`} ref={scrollRef}>
        {above}
        <Keys active={activeSet} target={targetSet} live={liveSet} wrong={wrongSet} labels={labels} names={names?.labels ?? null} style={names?.style ?? null} />
      </div>
      {!strip && <KeyboardLegend />}
    </>
  );
}

/** 鍵盤下面的說明列：電腦鍵盤彈奏的開關與升降八度。專注版面把它放進設定抽屜 */
export function KeyboardLegend() {
  const t = useMessages(pianoKeyboardMessages);
  const ck = useComputerKeys();
  return (
    <div className="kbd-legend small">
      {ck.enabled ? (
        <>
          <span>
            <Icon name="keyboard" size={18} /> {rich(t.computerKeys((range) => <strong>{range}</strong>, rangeText(ck.octave)))}
          </span>
          <span className="kbd-octave">
            <button className="btn" onClick={() => shiftOctave(-1)} disabled={ck.octave <= MIN_OCTAVE} title={t.octaveDownHint}>
              {t.octaveDown}
            </button>
            <button className="btn" onClick={() => shiftOctave(1)} disabled={ck.octave >= MAX_OCTAVE} title={t.octaveUpHint}>
              {t.octaveUp}
            </button>
          </span>
        </>
      ) : (
        <span className="muted"><Icon name="keyboard" size={18} /> {t.computerKeysOff}</span>
      )}
      <label className="kbd-toggle muted">
        <input type="checkbox" checked={ck.enabled} onChange={(e) => setComputerKeysEnabled(e.target.checked)} /> {t.computerKeysToggle}
      </label>
    </div>
  );
}

const NO_LABELS = new Map<number, string>();

/** 某個音高的琴鍵中心在捲動內容中的 x 座標（px） */
function keyCenter(el: HTMLDivElement, pitch: number): number {
  const r = keyRect(pitch, el.scrollWidth);
  return r.x + r.w / 2;
}

interface KeysProps {
  active: Set<number>;
  /** 跟彈這一組還沒彈對的鍵 */
  target: Set<number>;
  live: Set<number>;
  wrong: Set<number>;
  /** 音高 → 電腦鍵盤的鍵帽字 */
  labels: Map<number, string>;
  /** 12 個音級的音名；null = 不標 */
  names: readonly string[] | null;
  style: NoteNameStyle | null;
}

/** 黑鍵窄，升降記號放到第二行：「C♯」→ ['C', '♯'] */
function splitAccidental(name: string): [string, string] {
  const last = name.slice(-1);
  return last === '♯' || last === '♭' ? [name.slice(0, -1), last] : [name, ''];
}

/**
 * 琴鍵上的音名。哪些鍵標、哪些不標由 CSS 依鍵盤寬度決定（styles.css 的 .kbd 容器查詢）：
 * 白鍵放在最底下（電腦鍵盤提示的下面），黑鍵放在提示的上面，兩者不重疊。C 加上八度數字。
 */
function KeyName({ pitch, black, name }: { pitch: number; black: boolean; name: string }) {
  const c = pitch % 12 === 0;
  const oct = c ? <span className="kbd-oct">{octaveOf(pitch)}</span> : null;
  if (!black) {
    return (
      <span className={`kbd-name${c ? ' kbd-name-c' : ''}`}>
        {name}
        {oct}
      </span>
    );
  }
  const [base, acc] = splitAccidental(name);
  return (
    <span className="kbd-name">
      {base}
      <br />
      {acc}
    </span>
  );
}

const Keys = memo(function Keys({ active, target, live, wrong, labels, names, style }: KeysProps) {
  const t = useMessages(pianoKeyboardMessages);
  const w = 100 / WHITE_COUNT;
  return (
    <div className="kbd" role="group" aria-label={t.keyboard} data-names={style ?? undefined}>
      {KEYS.map((k) => (
        <button
          key={k.pitch}
          type="button"
          className={`${k.black ? 'kbd-black' : 'kbd-white'}${active.has(k.pitch) ? ' on' : ''}${target.has(k.pitch) ? ' target' : ''}${live.has(k.pitch) ? ' live' : ''}${wrong.has(k.pitch) ? ' wrong' : ''}`}
          style={k.black ? { left: `${(k.slot + 1) * w - w * 0.3}%`, width: `${w * 0.6}%` } : { left: `${k.slot * w}%`, width: `${w}%` }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            // 觸控會自動捕捉指標，放掉才能滑到隔壁的鍵（刮奏）
            if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
            pressScreenKey(k.pitch);
          }}
          onPointerEnter={(e) => {
            if (e.buttons & 1) pressScreenKey(k.pitch); // 按著滑過來
          }}
          onPointerLeave={() => releaseScreenKey(k.pitch)}
          onPointerUp={() => releaseScreenKey(k.pitch)}
          tabIndex={-1}
          aria-label={t.key(k.pitch, names && `${names[k.pitch % 12]}${octaveOf(k.pitch)}`, labels.get(k.pitch) ?? null)}
        >
          {labels.has(k.pitch) && <kbd className="kbd-hint">{labels.get(k.pitch)}</kbd>}
          {names ? <KeyName pitch={k.pitch} black={k.black} name={names[k.pitch % 12]} /> : k.pitch % 12 === 0 && <span>C{k.pitch / 12 - 1}</span>}
        </button>
      ))}
    </div>
  );
});
