import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import type { Note } from './engine';
import { midiHub } from './midiAccess';
import { uuid } from '../api';
import { buildSteps, Practice, type Hand, type PracticeStats } from '@arpeglow/midi-core/practice';
import {
  arrangeForPractice,
  INSTRUMENTS,
  instrumentInfo,
  practiceHand,
  stringInstrument,
  type FretSpot,
  type InstrumentId,
  type PracticeMethod,
} from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import { fmtMs, PlayerPicker, PracticeRecord, usePlayers } from './PracticeScores';
import { fretSpotLabel } from './Fretboard';
import { fingerSong, fretSpotsFor, initialSetup, stageNotesFor, type Fingering, type StringMethod } from './instrumentNotes';

const HAND_KEY = 'yt2midi.practiceHand';
const INSTRUMENT_KEY = 'yt2midi.practiceInstrument';
const STRING_METHOD_KEY = 'yt2midi.practiceStringMethod';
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
    if (v === 'both' || v === 'right' || v === 'left') return v;
  } catch {}
  return 'both';
}

/** 使用者自己選過的樂器（只有按過才會記）；沒選過是 null */
function loadInstrument(): InstrumentId | null {
  try {
    const v = localStorage.getItem(INSTRUMENT_KEY);
    if (v === 'piano' || v === 'guitar' || v === 'ukulele') return v;
  } catch {}
  return null;
}

/** 使用者自己選過的吉他／烏克麗麗練法；沒選過是 null */
function loadStringMethod(): StringMethod | null {
  try {
    const v = localStorage.getItem(STRING_METHOD_KEY);
    if (v === 'melody' || v === 'chords' || v === 'original') return v;
  } catch {}
  return null;
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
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
  /** false：這一頁只練鋼琴（轉譜頁要跟原音對照）。記住的樂器不動，回到練習頁照舊 */
  instruments?: boolean;
  /** 原曲樂器（上傳的 MIDI 從音色猜；轉譜的曲子用轉譜時選的來源樂器）。使用者沒選過樂器時拿來當預設 */
  sourceInstrument?: InstrumentId | null;
  /** 固定用這把琴照原譜練（TAB 指彈頁）：不顯示樂器與練法的選擇，也不動記住的樂器 */
  fixedInstrument?: 'guitar' | 'ukulele' | null;
  /** 外面給的指法（TAB 檔自己的弦與品）。回 null 就用程式推算的 */
  fingeringFor?: ((notes: Note[]) => Fingering | null) | null;
}

/**
 * 跟彈練習的狀態與時鐘：播放位置由這裡推進（不經過 Player，不發聲），停在下一組音等使用者在琴上彈對。
 * 輸入來自 midiHub 的 MIDI 輸入裝置。
 */
export function usePractice({ notes, duration, position, setPosition, stopPlayback, rateRef, loopRef, countInRef, instruments = true, sourceInstrument = null, fixedInstrument = null, fingeringFor = null }: Options) {
  const [on, setOn] = useState(false);
  const [running, setRunning] = useState(false);
  const [counting, setCounting] = useState(false);
  const [hand, setHand] = useState<Hand>(loadHand);
  // 換一首曲子元件會重新掛載，這裡每首曲子算一次
  const [initial] = useState(() => initialSetup({ instrument: loadInstrument(), method: loadStringMethod() }, sourceInstrument));
  const [chosenInstrument, setInstrument] = useState<InstrumentId>(fixedInstrument ?? initial.instrument);
  const instrument: InstrumentId = fixedInstrument ?? (instruments ? chosenInstrument : 'piano');
  const [stringMethod, setStringMethod] = useState<StringMethod>(fixedInstrument ? 'original' : initial.stringMethod);
  /** 樂器是看檔案自動選的（使用者還沒自己選過）：畫面上說一聲 */
  const [suggested, setSuggested] = useState(!fixedInstrument && initial.suggested);
  const handRef = useRef(hand);
  const instrumentRef = useRef(instrument);
  instrumentRef.current = instrument;
  const stringMethodRef = useRef(stringMethod);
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

  function begin(from: number) {
    const cur = latest.current;
    cur.stopPlayback();
    const start = from >= cur.duration - 0.1 ? 0 : from;
    const inst = instrumentRef.current;
    const method: PracticeMethod = inst === 'piano' ? handRef.current : stringMethodRef.current;
    const arranged = arrangeForPractice(cur.notes, inst, method);
    const judgedHand = practiceHand(inst, method);
    const steps = buildSteps(arranged, judgedHand);
    const p = new Practice(steps, judgedHand, inst === 'piano' ? cur.notes : arranged);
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
    stopPlayback();
    const count = countInRef.current;
    if (!count) {
      setOn(true);
      begin(from);
      return;
    }
    setCounting(true);
    void count().finally(() => {
      if (token !== countToken.current) return;
      setCounting(false);
      setOn(true);
      begin(from);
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
    handRef.current = h;
    setHand(h);
    remember(HAND_KEY, h);
    if (on && instrumentRef.current === 'piano') begin(position);
  }

  function chooseInstrument(id: InstrumentId) {
    instrumentRef.current = id;
    setInstrument(id);
    setSuggested(false);
    remember(INSTRUMENT_KEY, id);
    if (on) begin(position);
  }

  function chooseMethod(m: PracticeMethod) {
    if (m === 'both' || m === 'right' || m === 'left') {
      chooseHand(m);
      return;
    }
    stringMethodRef.current = m;
    setStringMethod(m);
    setSuggested(false);
    remember(STRING_METHOD_KEY, m);
    if (on && instrumentRef.current !== 'piano') begin(position);
  }

  /** 照檔案的原曲樂器彈：樂器跟練法一起換（照原譜） */
  function switchToSource() {
    if (sourceInstrument !== 'guitar' && sourceInstrument !== 'ukulele') return;
    instrumentRef.current = sourceInstrument;
    setInstrument(sourceInstrument);
    remember(INSTRUMENT_KEY, sourceInstrument);
    chooseMethod('original');
  }

  function restart() {
    begin(0);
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
    if (ref.current) begin(posRef.current);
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

  const method: PracticeMethod = instrument === 'piano' ? hand : stringMethod;
  const practiceNotes = useMemo(() => stageNotesFor(notes, instrument, method), [notes, instrument, method]);
  /** 整首的指法：TAB 捲軸、指板、「等你彈」都用這一份 */
  const given = useMemo(
    () => (fingeringFor && (instrument === 'guitar' || instrument === 'ukulele') ? fingeringFor(practiceNotes) : null),
    [fingeringFor, practiceNotes, instrument],
  );
  const fingering = useMemo(
    () => given ?? (instrument === 'guitar' || instrument === 'ukulele' ? fingerSong(practiceNotes, instrument) : null),
    [given, practiceNotes, instrument],
  );
  const p = ref.current;
  return {
    on,
    running,
    counting,
    hand,
    instrument,
    instruments,
    method,
    practiceNotes,
    fingering,
    /** 指法是外面給的（TAB 檔自己的），不是程式推算的 */
    fileFingering: given !== null,
    /** 檔案的指法裡有檔案自己寫的手指 */
    fileFingers: given?.fileFingers === true,
    fixedInstrument,
    suggested: instruments && suggested,
    /** 檔案看起來是吉他譜，但使用者之前自己選了別的樂器或練法：提示可以換成吉他照原譜 */
    sourceOffer:
      instruments && (sourceInstrument === 'guitar' || sourceInstrument === 'ukulele') && (instrument !== sourceInstrument || stringMethod !== 'original')
        ? sourceInstrument
        : null,
    switchToSource,
    start,
    stop,
    restart,
    toggleRun,
    seek,
    chooseHand,
    chooseInstrument,
    chooseMethod,
    practice: p,
    sessionId: sessionRef.current,
    players,
    wrong: p?.wrong ?? NO_WRONG,
    waiting: !!(p && p.current && running && position >= p.current.waitAt - 1e-6),
  };
}

export type PracticeState = ReturnType<typeof usePractice>;

/**
 * 練什麼：樂器和手（鋼琴）或練法（吉他、烏克麗麗）放在同一組，緊鄰「跟彈練習」。
 * 練法的選項跟著樂器變，所以兩個不拆開。instruments 關掉時只剩手。
 */
export function PracticeSetup({ state }: { state: PracticeState }) {
  const info = instrumentInfo(state.instrument);
  const piano = state.instrument === 'piano';
  if (state.fixedInstrument) return null;
  return (
    <span className="tool-group practice-setup">
      {state.instruments && (
        <span className="setup-pair">
          <span className="tool-label">樂器</span>
          <span className="toggle-group" role="radiogroup" aria-label="練習樂器">
            {INSTRUMENTS.map((inst) => (
              <label key={inst.id}>
                <input
                  type="radio"
                  name="practice-instrument"
                  checked={state.instrument === inst.id}
                  onChange={() => state.chooseInstrument(inst.id)}
                />{' '}
                {inst.label}
              </label>
            ))}
          </span>
        </span>
      )}
      <span className="setup-pair">
        <span className="tool-label">{piano ? '手' : '練法'}</span>
        <span className="toggle-group" role="radiogroup" aria-label={piano ? '練習哪隻手' : '練習方式'}>
          {info.methods.map((m) => (
            <label key={m.id} title={m.hint}>
              <input
                type="radio"
                name={piano ? 'practice-hand' : 'practice-method'}
                checked={state.method === m.id}
                onChange={() => state.chooseMethod(m.id)}
              />{' '}
              {m.label}
            </label>
          ))}
        </span>
      </span>
    </span>
  );
}

function stringFingering(instrument: 'guitar' | 'ukulele', pitches: number[], hit: Set<number>, spots: FretSpot[]): string {
  const inst = stringInstrument(instrument);
  if (!inst) return pitches.filter((x) => !hit.has(x)).map(noteName).join(' ');
  const placed = new Set(spots.map((s) => s.pitch));
  const parts = [
    ...spots.filter((s) => !hit.has(s.pitch)).map((s) => fretSpotLabel(inst.open[s.string], s.fret)),
    ...pitches.filter((x) => !hit.has(x) && !placed.has(x)).map(noteName),
  ];
  return parts.join('、');
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** 練習中的控制列：選手、進度、目前要彈的音、重新開始、結束。tools 是跟彈時要留在這列的節拍器 */
export function PracticeBar({ state, inputConnected, tools }: { state: PracticeState; inputConnected: boolean; tools?: ReactNode }) {
  const p = state.practice;
  if (!p) return null;
  const cur = p.current;
  return (
    <div className="practice-bar" role="group" aria-label="跟彈練習">
      <strong className="practice-title">🎯 跟彈練習</strong>
      <PlayerPicker players={state.players} />
      <span className="muted small">
        {Math.min(p.idx + 1, p.steps.length)} / {p.steps.length} 組
      </span>
      {cur && state.waiting && (
        <span className="practice-hint small" aria-live="polite">
          等你彈：
          {state.instrument === 'piano'
            ? cur.pitches.filter((x) => !p.hit.has(x)).map(noteName).join(' ')
            : stringFingering(state.instrument, cur.pitches, p.hit, fretSpotsFor(state.fingering, cur.time, cur.pitches, state.instrument))}
          {state.instrument === 'piano' ? (
            !inputConnected && <span className="muted">（沒接琴時可以開麥克風，或用滑鼠點下方鍵盤）</span>
          ) : (
            <span className="muted"> 沒接琴時可以開麥克風，或點指板。音高對了就過。</span>
          )}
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
      {state.instrument === 'piano' ? (
        songKey !== undefined && (
          <PracticeRecord
            players={state.players}
            sessionId={state.sessionId}
            songKey={songKey}
            songTitle={songTitle}
            hand={state.hand}
            stats={stats}
          />
        )
      ) : (
        <p className="muted small practice-local">吉他和烏克麗麗的這次成績先留在畫面上，不寫進練習紀錄。</p>
      )}
    </div>
  );
}
