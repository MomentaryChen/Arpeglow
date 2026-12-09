import { lazy, Suspense, useCallback, useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { getAudioContext } from './audio';
import type { Note } from './engine';
import { useMidiHub } from './MidiDevicePanel';
import { midiHub } from './midiAccess';
import type { MidiSink } from '@arpeglow/midi-core/midiOut';
import { loadPiano } from './piano';
import { PianoKeyboard } from './PianoKeyboard';
import { PianoRoll } from './PianoRoll';
import { Player } from './player';
import { PracticeBar, PracticeResult, usePractice } from './PracticePanel';
import { estimateKey, placeBars } from './analysis';
import { detectTempo } from '@arpeglow/midi-core/tempo';
import { assumedTiming, type Timing } from '@arpeglow/midi-core/timing';
import { activeLoop, clampPlaybackRate, LOOP_MIN_GAP_SEC, PLAYBACK_RATES, type PlaybackRate } from '@arpeglow/midi-core/playback'; // pragma: allowlist secret
import { Waterfall } from './Waterfall';

export function fmtTime(sec: number) {
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

interface Props {
  /** 依開始時間排序 */
  notes: Note[];
  duration: number;
  /** 原音（轉譜結果才有），有的話可以疊在一起比對 */
  original?: AudioBuffer | null;
  /** 速度、拍號、調號（匯入的 MIDI 才有）；沒有的話全譜用假設的速度，使用者可以調 */
  timing?: Timing;
  /** 曲名，顯示在全譜上 */
  title?: string;
  /**
   * 沒有拍子資訊時樂譜用的速度。給了就由呼叫端控制（轉譜頁：偵測值或使用者改的值，MIDI 匯出也用同一個），
   * 使用者在樂譜上改速度時呼叫 onBpm；沒給就由元件自己記，預設 120。
   */
  bpm?: number;
  onBpm?: (bpm: number) => void;
  /** bpm 是自動偵測的（樂譜上的說明文字不同） */
  bpmEstimated?: boolean;
  /**
   * 曲子來源的雜湊值（songKey.ts）：跟彈練習的分數靠它歸在一起。
   * undefined = 不記錄分數；null = 還在算（大檔案），算好再存。
   */
  practiceKey?: string | null;
  /**
   * 載入後自動開始跟彈練習，這個元件的生命週期裡只一次。
   * 使用者按「結束練習」不會被再開；換一首要換 key 讓元件重新掛載。
   */
  startPractice?: boolean;
}

type PianoState = 'loading' | 'ready' | 'failed';

/** 全譜用到 VexFlow（體積不小），按下「全譜」才載入 */
const FullScore = lazy(() => import('./FullScore'));
/** 五線譜也用 VexFlow，打開這個檢視才載入 */
const StaffView = lazy(() => import('./StaffView'));

/** 可以各自開關的檢視；鍵盤一直都在 */
type View = 'fall' | 'staff' | 'roll';
const VIEWS: { id: View; label: string }[] = [
  { id: 'fall', label: '瀑布' },
  { id: 'staff', label: '五線譜' },
  { id: 'roll', label: '卷簾' },
];
const VIEW_KEY = 'yt2midi.previewViews';

/** 接了 MIDI 輸出裝置時，播放用哪個音色：內建鋼琴、接上的琴，或兩個一起 */
type OutMode = 'internal' | 'external' | 'both';
const OUT_MODE_KEY = 'yt2midi.midiOutMode';
const OUT_MODES: { id: OutMode; label: string }[] = [
  { id: 'external', label: '接上的琴' },
  { id: 'internal', label: '內建鋼琴音色' },
  { id: 'both', label: '兩個一起' },
];

const RATE_KEY = 'yt2midi.playbackRate';

function loadRate(): PlaybackRate {
  try {
    return clampPlaybackRate(Number(localStorage.getItem(RATE_KEY)));
  } catch {
    return 1;
  }
}

function loadOutMode(): OutMode {
  try {
    const v = localStorage.getItem(OUT_MODE_KEY);
    if (OUT_MODES.some((m) => m.id === v)) return v as OutMode;
  } catch {}
  return 'external';
}
const DEFAULT_VIEWS: View[] = ['fall'];

/** 檢視開關記在 localStorage：換一首曲子（元件重新掛載）或下次再來都維持 */
function loadViews(): Set<View> {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? 'null');
    if (Array.isArray(v)) return new Set(v.filter((x): x is View => VIEWS.some((d) => d.id === x)));
  } catch {}
  return new Set(DEFAULT_VIEWS);
}

/**
 * MIDI 試聽：播放列 + 可各自開關的檢視（五線譜、瀑布、卷簾）+ 88 鍵鍵盤。轉譜結果和使用者上傳的 MIDI 共用。
 * 換一首曲子請用 key 讓元件重新掛載；notes 在播放中改變（例如調轉譜參數）會從目前位置接著播。
 */
export function MidiPreview({ notes, duration, original = null, timing, title, bpm: bpmProp, onBpm, bpmEstimated = false, practiceKey, startPractice = false }: Props) {
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [mixSynth, setMixSynth] = useState(true);
  const [mixOrig, setMixOrig] = useState(false);
  const [piano, setPiano] = useState<PianoState>('loading');
  const [views, setViews] = useState<Set<View>>(loadViews);
  const [fallPxPerSec, setFallPxPerSec] = useState(120);
  const [scoreOpen, setScoreOpen] = useState(false);
  /** 沒有由呼叫端控制速度時（上傳 MIDI 的頁面），使用者自己設的速度；null = 用偵測的 */
  const [ownBpm, setOwnBpm] = useState<number | null>(null);
  const setBpm = onBpm ?? setOwnBpm;
  // 檔案沒有的資訊才從音符猜：速度（tempo.ts）、第一小節的位置與拍號、調號（analysis.ts）。檔案有寫的一律照檔案。
  // 猜要花一點時間，只在看得到譜（五線譜或全譜開著）時才算；速度改了（使用者設的）就用新速度重算第一拍和拍號
  const needScore = views.has('staff') || scoreOpen;
  const untimed = !timing || timing.assumed;
  const autoBpm = useMemo(() => {
    if (bpmProp !== undefined || !untimed || !needScore) return null;
    const d = detectTempo(notes);
    return d?.reliable ? d.bpm : null;
  }, [bpmProp, untimed, needScore, notes]);
  const bpm = bpmProp ?? ownBpm ?? autoBpm ?? 120;
  const estimated = bpmProp !== undefined ? bpmEstimated : ownBpm === null && autoBpm !== null;
  // 全譜是蓋住整個畫面的，開著時底下的五線譜、瀑布、卷簾、鍵盤看不到，不要每格跟著重畫
  // （長曲子的五線譜每格捲動、瀑布每格重畫，會把全譜播放拖到掉格）。關掉全譜時再跳到目前位置
  const shownAt = useRef(0);
  if (!scoreOpen) shownAt.current = position;
  const bgPosition = scoreOpen ? shownAt.current : position;
  const bars = useMemo(() => (needScore && untimed ? placeBars(notes, bpm) : null), [needScore, untimed, notes, bpm]);
  const keyGuess = useMemo(() => (needScore && (!timing || timing.keyAssumed) ? estimateKey(notes) : null), [needScore, notes, timing]);
  const scoreTiming = useMemo(() => {
    let t: Timing;
    if (timing && !timing.assumed) t = timing;
    else {
      t = assumedTiming(bpm, estimated, bars?.origin ?? 0, bars?.num ?? 4);
      if (timing && !timing.keyAssumed) t = { ...t, fifths: timing.fifths, keyAssumed: false };
    }
    return keyGuess !== null ? { ...t, fifths: keyGuess } : t;
  }, [timing, bpm, estimated, bars, keyGuess]);
  const playerRef = useRef<Player | null>(null);
  const hub = useMidiHub();
  /** 實體琴（Web MIDI 輸入）正在按的鍵 */
  const live = hub.sounding;
  const [outMode, setOutMode] = useState<OutMode>(loadOutMode);
  const [rate, setRate] = useState<PlaybackRate>(loadRate);
  /** A、B 只記在這次打開的曲子裡，不寫進 localStorage */
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const rateName = useId();
  const rateRef = useRef(rate);
  const loopARef = useRef(loopA);
  const loopBRef = useRef(loopB);
  rateRef.current = rate;
  loopARef.current = loopA;
  loopBRef.current = loopB;
  // 轉譜頁取消勾選「轉譜結果」（只聽原音）時，琴也不發聲
  const toPiano = hub.outputId !== null && outMode !== 'internal' && mixSynth;
  /** 內建音色要不要出聲：只送到琴時關掉 */
  const synthOn = mixSynth && !(hub.outputId !== null && outMode === 'external');
  /** 拖進度條時：先停住、只移動畫面，放開才從新位置接著播（每次 seek 都要重排全部音符） */
  const scrubRef = useRef<{ resume: boolean } | null>(null);

  function toggleView(v: View) {
    setViews((prev) => {
      const next = new Set(prev);
      if (next.has(v)) next.delete(v);
      else next.add(v);
      try {
        localStorage.setItem(VIEW_KEY, JSON.stringify([...next]));
      } catch {}
      return next;
    });
  }

  function player() {
    if (!playerRef.current) {
      const created = new Player(getAudioContext());
      created.setRate(rateRef.current);
      created.setLoop(loopARef.current, loopBRef.current);
      created.onEnded = () => {
        setPlaying(false);
        setPosition(created.position);
      };
      playerRef.current = created;
    }
    return playerRef.current;
  }

  useEffect(() => {
    let alive = true;
    loadPiano(getAudioContext()).then(
      (p) => {
        if (!alive) return;
        player().setPiano(p);
        setPiano('ready');
      },
      (e) => {
        console.warn('piano samples failed to load', e);
        if (alive) setPiano('failed');
      },
    );
    return () => {
      alive = false;
      playerRef.current?.dispose();
      playerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => player().setMix(synthOn, mixOrig), [synthOn, mixOrig]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    player().setRate(rate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rate]);

  useEffect(() => {
    player().setLoop(loopA, loopB);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loopA, loopB]);

  // 播放到實體琴：換裝置、拔掉或關掉時，Player 會先讓舊裝置全部停下
  useEffect(() => {
    player().setMidiOut(toPiano ? (midiHub().getOutput() as MidiSink | null) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toPiano, hub.outputId]);

  // 關分頁、重新整理、離開網站：讓琴上還按著的音放開（站內換頁時元件卸載，dispose 會處理）
  useEffect(() => {
    const onHide = () => playerRef.current?.stop();
    addEventListener('pagehide', onHide);
    return () => removeEventListener('pagehide', onHide);
  }, []);

  function changeRate(r: PlaybackRate) {
    setRate(r);
    try {
      localStorage.setItem(RATE_KEY, String(r));
    } catch {}
  }

  function changeOutMode(m: OutMode) {
    setOutMode(m);
    try {
      localStorage.setItem(OUT_MODE_KEY, m);
    } catch {}
  }

  // 播放中用 rAF 更新播放線
  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const loop = () => {
      setPosition(player().poll());
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  // notes 改了，正在播的排程就過時了：從目前位置重播
  useEffect(() => {
    const p = playerRef.current;
    if (p?.playing) void p.play(notes, duration, original, p.position);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes]);

  /** 有設 A 也有設 B、而且隔得夠開，才循環。練習跟試聽共用這一段 */
  const span = activeLoop(loopA, loopB);
  /** 跟彈練習：開著時播放位置由練習的時鐘推進，不經過 Player */
  const practice = usePractice({
    notes,
    duration,
    position,
    setPosition,
    rate,
    loop: span,
    stopPlayback: () => {
      const p = playerRef.current;
      if (p?.playing) {
        p.stop();
        setPlaying(false);
      }
    },
  });
  // 練習頁：曲子掛上就開始跟彈，每個掛載只一次。必須排在 usePractice 後面——
  // 同一個元件的 effect 依註冊順序跑，usePractice 在 notes 換了且已有練習時會重開；
  // 若 start 排在前面，這一輪會先建好練習再被重開一次。父元件的 effect 更晚，不要在那邊再 start。
  const practiceStart = useRef(practice.start);
  practiceStart.current = practice.start;
  const didAutoStart = useRef(false);
  useEffect(() => {
    if (!startPractice || didAutoStart.current) return;
    didAutoStart.current = true;
    practiceStart.current();
  }, [startPractice]);
  const running = playing || practice.running;

  async function togglePlay() {
    if (practice.on) return practice.toggleRun();
    const p = player();
    if (p.playing) {
      p.stop();
      setPlaying(false);
      setPosition(p.position);
    } else {
      p.setMix(synthOn, mixOrig);
      await p.play(notes, duration, original, position >= duration - 0.1 ? 0 : position);
      setPlaying(true);
    }
  }

  function seek(sec: number) {
    setPosition(sec);
    if (practice.on) return practice.seek(sec);
    const p = player();
    if (p.playing) void p.play(notes, duration, original, sec);
    else p.stop(sec);
  }

  function beginScrub(e?: ReactPointerEvent<HTMLInputElement>) {
    // 手指 / 游標拖出細細的進度條外再放開，也要收得到 pointerup
    if (e) e.currentTarget.setPointerCapture(e.pointerId);
    if (scrubRef.current || practice.on) return; // 練習時拖動直接跳（seek），不必先停播放
    const p = player();
    scrubRef.current = { resume: p.playing };
    if (p.playing) {
      p.stop();
      setPlaying(false);
    }
  }

  function scrubTo(sec: number) {
    if (!scrubRef.current) return seek(sec);
    setPosition(sec);
    player().stop(sec);
  }

  function endScrub() {
    const s = scrubRef.current;
    if (!s) return;
    scrubRef.current = null;
    if (s.resume) {
      const p = player();
      p.setMix(synthOn, mixOrig);
      const from = p.position >= duration - 0.1 ? 0 : p.position; // 拖到結尾就從頭播，和播放鍵一致
      if (from === 0) setPosition(0);
      void p.play(notes, duration, original, from).then(() => setPlaying(true));
    }
  }

  // 全譜的鍵盤快捷鍵用：參照固定、內容永遠是最新的 togglePlay
  const toggleRef = useRef(togglePlay);
  toggleRef.current = togglePlay;
  const togglePlayRef = useCallback(() => void toggleRef.current(), []);
  const closeScore = useCallback(() => setScoreOpen(false), []);

  return (
    <div className={scoreOpen ? 'preview score-open' : 'preview'}>
      <div className="player-bar">
        <button className="play" onClick={togglePlay} aria-label={running ? '暫停' : '播放'}>
          {running ? '⏸' : '▶'}
        </button>
        <span className="time">
          {fmtTime(position)} / {fmtTime(duration)}
        </span>
        <input
          className="seekbar"
          type="range"
          min={0}
          max={duration || 0}
          step={0.05}
          value={Math.min(position, duration)}
          aria-label="播放位置"
          style={{ ['--pct' as string]: `${duration ? (Math.min(position, duration) / duration) * 100 : 0}%` }}
          onPointerDown={beginScrub}
          onChange={(e) => scrubTo(Number(e.target.value))}
          onPointerUp={endScrub}
          onPointerCancel={endScrub}
          onBlur={endScrub}
        />
        <span className="transport">
          <span className="muted small">速度</span>
          <span className="toggle-group" role="radiogroup" aria-label="速度">
            {PLAYBACK_RATES.map((r) => (
              <label key={r}>
                <input type="radio" name={rateName} checked={rate === r} onChange={() => changeRate(r)} /> ×{r}
              </label>
            ))}
          </span>
        </span>
        <span className="transport" role="group" aria-label="循環">
          <button className="btn small" aria-pressed={loopA !== null} onClick={() => setLoopA(position)}>
            設 A{loopA !== null ? ` ${fmtTime(loopA)}` : ''}
          </button>
          <button className="btn small" aria-pressed={loopB !== null} onClick={() => setLoopB(position)}>
            設 B{loopB !== null ? ` ${fmtTime(loopB)}` : ''}
          </button>
          <button className="btn small" onClick={() => { setLoopA(null); setLoopB(null); }} disabled={loopA === null && loopB === null}>
            清除循環
          </button>
          {loopA !== null && loopB !== null && !span && <span className="muted small">A、B 至少要隔 {LOOP_MIN_GAP_SEC} 秒</span>}
        </span>
        {original && (
          <>
            <span className="toggle-group" role="group" aria-label="播放內容">
              <label>
                <input type="checkbox" checked={mixSynth} onChange={(e) => setMixSynth(e.target.checked)} /> 轉譜結果
              </label>
              <label>
                <input type="checkbox" checked={mixOrig} onChange={(e) => setMixOrig(e.target.checked)} /> 原音
              </label>
            </span>
            <span className="muted small">兩個都勾可以疊在一起比對</span>
          </>
        )}
        {hub.outputId !== null && (
          <label className="out-mode small">
            播放音色
            <select className="midi-select" value={outMode} onChange={(e) => changeOutMode(e.target.value as OutMode)}>
              {OUT_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {piano === 'loading' && <span className="muted small">鋼琴音色載入中，先用簡易音色…</span>}
        {piano === 'failed' && <span className="muted small">鋼琴音色載入失敗，改用簡易音色</span>}
      </div>

      <div className="view-bar">
        <span className="toggle-group" role="group" aria-label="顯示方式（可以多選）">
          {VIEWS.map((v) => (
            <label key={v.id}>
              <input type="checkbox" checked={views.has(v.id)} onChange={() => toggleView(v.id)} /> {v.label}
            </label>
          ))}
        </span>
        {!practice.on && (
          <button className="btn practice-btn" onClick={practice.start} title="播放會停在下一組音，等你在琴上（或用滑鼠點下方鍵盤）彈對才繼續">
            🎯 跟彈練習
          </button>
        )}
        <button className="btn score-btn" onClick={() => setScoreOpen(true)}>
          🎼 全譜
        </button>
        {views.has('fall') && (
          <span className="roll-zoom" title="瀑布落下的速度">
            <span className="muted small">瀑布</span>
            <button onClick={() => setFallPxPerSec((v) => Math.max(30, v / 1.4))} aria-label="瀑布看遠一點">－</button>
            <button onClick={() => setFallPxPerSec((v) => Math.min(480, v * 1.4))} aria-label="瀑布看細一點">＋</button>
          </span>
        )}
      </div>

      {practice.on && <PracticeBar state={practice} inputConnected={hub.inputId !== null} />}
      {practice.practice?.finished && !span && (
        <PracticeResult state={practice} stats={practice.practice.stats(performance.now())} songKey={practiceKey} songTitle={title} />
      )}

      {views.has('staff') && (
        <Suspense fallback={<div className="roll staff staff-loading muted small">載入五線譜…</div>}>
          <StaffView
            notes={notes}
            timing={scoreTiming}
            duration={duration}
            position={bgPosition}
            onSeek={seek}
            onBpm={timing && !timing.assumed ? undefined : setBpm}
            practice={practice.practice}
          />
        </Suspense>
      )}
      {views.has('roll') && <PianoRoll notes={notes} duration={duration} position={bgPosition} follow={running} onSeek={seek} />}
      {scoreOpen && (
        <Suspense fallback={<div className="score-overlay"><div className="score-busy muted">載入樂譜…</div></div>}>
          <FullScore
            notes={notes}
            timing={scoreTiming}
            title={title}
            duration={duration}
            position={position}
            playing={running}
            onTogglePlay={togglePlayRef}
            onSeek={seek}
            onClose={closeScore}
            onBpm={timing && !timing.assumed ? undefined : setBpm}
          />
        </Suspense>
      )}

      <PianoKeyboard
        notes={notes}
        position={bgPosition}
        live={live}
        wrong={practice.wrong}
        above={
          views.has('fall') ? (
            <Waterfall
              notes={notes}
              position={bgPosition}
              pxPerSec={fallPxPerSec}
              live={live}
              practice={practice.practice}
              waiting={practice.waiting}
              paused={scoreOpen}
            />
          ) : undefined
        }
      />
    </div>
  );
}
