import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import type { Note } from './engine';
import { midiHub } from './midiAccess';
import { uuid } from '../api';
import { buildSteps, Practice, type Hand, type PracticeStats } from '@arpeglow/midi-core/practice';
import { fmtMs, PlayerPicker, PracticeRecord, usePlayers } from './PracticeScores';

const HAND_KEY = 'yt2midi.practiceHand';
const HANDS: { id: Hand; label: string }[] = [
  { id: 'both', label: '雙手' },
  { id: 'right', label: '右手' },
  { id: 'left', label: '左手' },
];
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const noteName = (p: number) => `${NAMES[p % 12]}${Math.floor(p / 12) - 1}`;
const fmtSpot = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** 同一組（同一個 waitAt）的錯音合成一列 */
function groupSpots(spots: { pitch: number; at: number }[]): { at: number; pitches: number[] }[] {
  const out: { at: number; pitches: number[] }[] = [];
  for (const s of spots) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.at - s.at) < 1e-6) {
      if (!last.pitches.includes(s.pitch)) last.pitches.push(s.pitch);
    } else out.push({ at: s.at, pitches: [s.pitch] });
  }
  return out;
}
const NO_WRONG = new Set<number>();

function loadHand(): Hand {
  try {
    const v = localStorage.getItem(HAND_KEY);
    if (HANDS.some((h) => h.id === v)) return v as Hand;
  } catch {}
  return 'both';
}

interface Options {
  notes: Note[];
  duration: number;
  position: number;
  setPosition: (sec: number) => void;
  /** 開始練習前停掉一般播放 */
  stopPlayback: () => void;
  /** 練習時鐘乘上這個速度。音高不變，只是走得比較慢或快 */
  rateRef: { current: number };
  /** 有效的 A–B。播到 B 就回到 A，這一輪的統計清掉重來 */
  loopRef: { current: { a: number; b: number } | null };
  /** 有勾預備拍時，開始練習前先響一個小節 */
  countInRef: { current: (() => Promise<void>) | null };
}

/**
 * 跟彈練習的狀態與時鐘：播放位置由這裡推進（不經過 Player，不發聲），停在下一組音等使用者在琴上彈對。
 * 輸入來自 midiHub 的 MIDI 輸入裝置。
 */
export function usePractice({ notes, duration, position, setPosition, stopPlayback, rateRef, loopRef, countInRef }: Options) {
  const [on, setOn] = useState(false);
  const [running, setRunning] = useState(false);
  const [counting, setCounting] = useState(false);
  const [hand, setHand] = useState<Hand>(loadHand);
  const countToken = useRef(0);
  const ref = useRef<Practice | null>(null);
  /** 每次開始（含重新開始、換手、拖動進度）一個新的 id：練完存分數時用來去重 */
  const sessionRef = useRef('');
  const players = usePlayers(on);
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const posRef = useRef(position);
  posRef.current = position;
  /** 上一輪 effect 看到的 notes。參照沒變就不要重開（StrictMode 會讓 effect 再跑一次） */
  const seenNotes = useRef(notes);
  // 事件處理用：永遠是最新的值
  const latest = useRef({ notes, duration, setPosition, stopPlayback });
  latest.current = { notes, duration, setPosition, stopPlayback };

  function begin(h: Hand, from: number) {
    const cur = latest.current;
    cur.stopPlayback();
    const start = from >= cur.duration - 0.1 ? 0 : from;
    const p = new Practice(buildSteps(cur.notes, h), h, cur.notes);
    p.seek(start);
    ref.current = p;
    sessionRef.current = uuid();
    posRef.current = start;
    cur.setPosition(start);
    setRunning(true);
    bump();
  }

  function start() {
    if (counting) {
      countToken.current++;
      setCounting(false);
      return;
    }
    const token = ++countToken.current;
    const from = posRef.current;
    const h = hand;
    stopPlayback();
    const count = countInRef.current;
    if (!count) {
      setOn(true);
      begin(h, from);
      return;
    }
    setCounting(true);
    void count().finally(() => {
      if (token !== countToken.current) return;
      setCounting(false);
      setOn(true);
      begin(h, from);
    });
  }

  function stop() {
    countToken.current++;
    setCounting(false);
    setOn(false);
    setRunning(false);
    ref.current = null;
  }

  function chooseHand(h: Hand) {
    setHand(h);
    try {
      localStorage.setItem(HAND_KEY, h);
    } catch {}
    if (on) begin(h, position);
  }

  function restart() {
    begin(hand, 0);
  }

  /** 播放 / 暫停鍵 */
  function toggleRun() {
    const p = ref.current;
    if (!p) return;
    if (!running && p.finished && posRef.current >= duration - 0.1) return restart();
    setRunning(!running);
  }

  /** 拖動進度、點譜跳轉 */
  function seek(sec: number) {
    const p = ref.current;
    if (!p) return;
    p.seek(sec);
    sessionRef.current = uuid();
    posRef.current = sec;
    bump();
  }

  // 曲子換了（例如調轉譜參數）：從目前位置重新開始。
  // notes 參照沒變就跳過：練習頁載入後會在後面的 effect 呼叫 start()，
  // 若這裡再 begin 一次，剛開始的練習會被清掉重來（子元件 effect 先於父元件，同一輪只能開始一次）。
  useEffect(() => {
    if (seenNotes.current === notes) return;
    seenNotes.current = notes;
    if (ref.current) begin(ref.current.hand, posRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes]);

  // 時鐘：往前走，但停在目前這一組等使用者彈
  useEffect(() => {
    if (!on || !running) return;
    let id = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const p = ref.current;
      if (!p) return;
      const dt = Math.max(0, (now - last) / 1000) * Math.max(0.25, rateRef.current);
      last = now;
      let pos = p.advance(posRef.current, dt);
      const end = latest.current.duration;
      const range = loopRef.current;
      // 回到 A 會清掉這一輪的統計；沒練完的循環不存分數
      if (range && pos >= range.b - 1e-3) {
        p.seek(range.a);
        sessionRef.current = uuid();
        pos = range.a;
      } else if (pos >= end) {
        pos = end;
        setRunning(false);
      }
      if (pos !== posRef.current) {
        posRef.current = pos;
        latest.current.setPosition(pos);
      }
      if (pos < end) id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [on, running]);

  // 實體琴的輸入
  useEffect(() => {
    if (!on) return;
    return midiHub().onInput((e) => {
      const p = ref.current;
      if (!p) return;
      if (e.type === 'noteon') {
        const step = p.current;
        const r = p.press(e.pitch, performance.now());
        if (r === 'ignored') return;
        // 比播放線早彈完這一組：播放線直接跳到這一組
        if (r === 'step' && step && step.waitAt > posRef.current) {
          posRef.current = step.waitAt;
          latest.current.setPosition(step.waitAt);
        }
        // 暫停中彈對了：繼續
        if (r !== 'wrong' && !p.finished) setRunning(true);
        bump();
      } else if (e.type === 'noteoff') {
        if (p.release(e.pitch)) bump();
      }
    });
  }, [on]);

  const p = ref.current;
  return {
    on,
    running,
    counting,
    hand,
    start,
    stop,
    restart,
    toggleRun,
    seek,
    chooseHand,
    practice: p,
    sessionId: sessionRef.current,
    players,
    wrong: p?.wrong ?? NO_WRONG,
    waiting: !!(p && p.current && running && position >= p.current.waitAt - 1e-6),
  };
}

export type PracticeState = ReturnType<typeof usePractice>;

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** 練習中的控制列：選手、進度、目前要彈的音、重新開始、結束。tools 是跟彈時要留在這列的節拍器 */
export function PracticeBar({ state, inputConnected, tools }: { state: PracticeState; inputConnected: boolean; tools?: ReactNode }) {
  const p = state.practice;
  if (!p) return null;
  const cur = p.current;
  return (
    <div className="practice-bar" role="group" aria-label="跟彈練習">
      <strong className="practice-title">🎯 跟彈練習</strong>
      <span className="toggle-group" role="radiogroup" aria-label="練習哪隻手">
        {HANDS.map((h) => (
          <label key={h.id}>
            <input type="radio" name="practice-hand" checked={state.hand === h.id} onChange={() => state.chooseHand(h.id)} /> {h.label}
          </label>
        ))}
      </span>
      <PlayerPicker players={state.players} />
      <span className="muted small">
        {Math.min(p.idx + 1, p.steps.length)} / {p.steps.length} 組
      </span>
      {cur && state.waiting && (
        <span className="practice-hint small" aria-live="polite">
          等你彈：{cur.pitches.filter((x) => !p.hit.has(x)).map(noteName).join(' ')}
          {!inputConnected && <span className="muted">（沒接琴時可以開麥克風，或用滑鼠點下方鍵盤）</span>}
        </span>
      )}
      {tools}
      <span className="practice-actions">
        <button className="btn" onClick={state.restart}>
          重新開始
        </button>
        <button className="btn" onClick={state.stop}>
          結束練習
        </button>
      </span>
    </div>
  );
}

/** 練完的統計；songKey 有給就存到伺服器並顯示這首曲子的歷史 */
export function PracticeResult({
  state,
  stats,
  songKey,
  songTitle,
  spots,
  onSpot,
}: {
  state: PracticeState;
  stats: PracticeStats;
  songKey?: string | null;
  songTitle?: string;
  /** 這一輪按錯的時間點（記憶體，不含在上傳的 misses 裡） */
  spots: { pitch: number; at: number }[];
  /** 把 A–B 設在那一拍並跳過去 */
  onSpot: (at: number) => void;
}) {
  const groups = groupSpots(spots);
  return (
    <div className="practice-result" role="status">
      <div className="practice-result-title">練習完成</div>
      <dl>
        <div>
          <dt>正確率</dt>
          <dd>{stats.accuracy === null ? '—' : pct(stats.accuracy)}</dd>
        </div>
        <div>
          <dt>一次就彈對</dt>
          <dd>
            {stats.cleanSteps} / {stats.steps} 組
          </dd>
        </div>
        <div>
          <dt>彈對的音</dt>
          <dd>{stats.correct}</dd>
        </div>
        <div>
          <dt>錯音</dt>
          <dd>{stats.wrong}</dd>
        </div>
        <div>
          <dt>用時</dt>
          <dd>{fmtMs(stats.elapsedMs)}</dd>
        </div>
      </dl>
      {groups.length > 0 && (
        <div className="practice-misses">
          <p>這次彈錯的地方（點一下就從那裡循環，可以按播放聽，或開始跟彈）</p>
          <ul>
            {groups.map((g) => (
              <li key={g.at}>
                <button type="button" onClick={() => onSpot(g.at)}>
                  {fmtSpot(g.at)} {g.pitches.map(noteName).join(' ')}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <button className="btn primary" onClick={state.restart}>
        再練一次
      </button>
      {songKey !== undefined && (
        <PracticeRecord
          players={state.players}
          sessionId={state.sessionId}
          songKey={songKey}
          songTitle={songTitle}
          hand={state.hand}
          stats={stats}
        />
      )}
    </div>
  );
}
