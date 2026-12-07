import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { getAudioContext } from './audio';
import type { Note } from './engine';
import { loadPiano } from './piano';
import { PianoKeyboard } from './PianoKeyboard';
import { PianoRoll } from './PianoRoll';
import { Player } from './player';
import { assumedTiming, type Timing } from './timing';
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
export function MidiPreview({ notes, duration, original = null, timing, title, bpm: bpmProp, onBpm, bpmEstimated = false }: Props) {
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [mixSynth, setMixSynth] = useState(true);
  const [mixOrig, setMixOrig] = useState(false);
  const [piano, setPiano] = useState<PianoState>('loading');
  const [views, setViews] = useState<Set<View>>(loadViews);
  const [fallPxPerSec, setFallPxPerSec] = useState(120);
  const [scoreOpen, setScoreOpen] = useState(false);
  const [ownBpm, setOwnBpm] = useState(120);
  const bpm = bpmProp ?? ownBpm;
  const setBpm = onBpm ?? setOwnBpm;
  const scoreTiming = useMemo(
    () => (timing && !timing.assumed ? timing : assumedTiming(bpm, bpmEstimated)),
    [timing, bpm, bpmEstimated],
  );
  const playerRef = useRef<Player | null>(null);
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
      playerRef.current = new Player(getAudioContext());
      playerRef.current.onEnded = () => {
        setPlaying(false);
        setPosition(playerRef.current!.position);
      };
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

  useEffect(() => playerRef.current?.setMix(mixSynth, mixOrig), [mixSynth, mixOrig]);

  // 播放中用 rAF 更新播放線
  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const loop = () => {
      setPosition(player().position);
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

  async function togglePlay() {
    const p = player();
    if (p.playing) {
      p.stop();
      setPlaying(false);
      setPosition(p.position);
    } else {
      p.setMix(mixSynth, mixOrig);
      await p.play(notes, duration, original, position >= duration - 0.1 ? 0 : position);
      setPlaying(true);
    }
  }

  function seek(sec: number) {
    setPosition(sec);
    const p = player();
    if (p.playing) void p.play(notes, duration, original, sec);
    else p.stop(sec);
  }

  function beginScrub(e?: ReactPointerEvent<HTMLInputElement>) {
    // 手指 / 游標拖出細細的進度條外再放開，也要收得到 pointerup
    if (e) e.currentTarget.setPointerCapture(e.pointerId);
    if (scrubRef.current) return;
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
      p.setMix(mixSynth, mixOrig);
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

  const onKey = useCallback((pitch: number) => void player().noteOn(pitch), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="preview">
      <div className="player-bar">
        <button className="play" onClick={togglePlay} aria-label={playing ? '暫停' : '播放'}>
          {playing ? '⏸' : '▶'}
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

      {views.has('staff') && (
        <Suspense fallback={<div className="roll staff staff-loading muted small">載入五線譜…</div>}>
          <StaffView
            notes={notes}
            timing={scoreTiming}
            duration={duration}
            position={position}
            onSeek={seek}
            onBpm={timing && !timing.assumed ? undefined : setBpm}
          />
        </Suspense>
      )}
      {views.has('roll') && <PianoRoll notes={notes} duration={duration} position={position} follow={playing} onSeek={seek} />}
      {scoreOpen && (
        <Suspense fallback={<div className="score-overlay"><div className="score-busy muted">載入樂譜…</div></div>}>
          <FullScore
            notes={notes}
            timing={scoreTiming}
            title={title}
            duration={duration}
            position={position}
            playing={playing}
            onTogglePlay={togglePlayRef}
            onSeek={seek}
            onClose={closeScore}
            onBpm={timing && !timing.assumed ? undefined : setBpm}
          />
        </Suspense>
      )}

      <PianoKeyboard
        notes={notes}
        position={position}
        onKey={onKey}
        above={views.has('fall') ? <Waterfall notes={notes} position={position} pxPerSec={fallPxPerSec} /> : undefined}
      />
    </div>
  );
}
