import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { displayFifths } from '@arpeglow/midi-core/noteNames'; // pragma: allowlist secret
import { arrangeForPractice } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import { assumedTiming } from '@arpeglow/midi-core/timing';
import { useMessages, withMessages } from '../i18n';
import { estimateKey, placeBars } from './analysis';
import { getAudioContext } from './audio';
import type { Note } from './engine';
import { Fretboard } from './Fretboard';
import { fingerSong, fretSpotsFor, nextGroupSpots, soundingGroup } from './instrumentNotes';
import { fmtTime } from './fmtTime';
import { listenPlayerMessages } from './listenPlayer.messages';
import { withMusicFont } from './musicFont';
import { useNoteEdit } from './noteEditContext';
import { loadPiano } from './piano';
import { PianoIcon } from './PianoIcons';
import { PianoKeyboard } from './PianoKeyboard';
import { PianoRoll } from './PianoRoll';
import { Player } from './player';
import type { StringKind } from './stringTranscribe';
import { TabLane } from './TabLane';
import { FALL_BASE_PX, loadFallEffects, loadFallSpeed, loadVolume, saveVolume } from './transportPrefs';
import { Waterfall } from './Waterfall';
import { useStringOpen } from '../ukuleleStrings';

/** 樂譜用 VexFlow（體積不小），要畫才載入 */
const FullScore = lazy(withMessages(withMusicFont(() => import('./FullScore'))));
const StaffView = lazy(withMessages(withMusicFont(() => import('./StaffView'))));

/** 鋼琴練習的設定「試聽時顯示」（PianoSettings.tsx）：這裡只讀、不寫。沒選過是五線譜，跟歌曲頁一樣 */
const VIEW_KEY = 'yt2midi.previewViews';
function loadViews(): ReadonlySet<string> {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? 'null');
    if (Array.isArray(v)) return new Set(v);
  } catch {}
  return new Set(['staff']);
}

interface Props {
  /** 要播的音，依開始時間排序：跟下載、存檔的 MIDI 是同一份（playedNotes.ts） */
  notes: Note[];
  duration: number;
  /** 原音，可以跟轉譜結果疊在一起比對 */
  original: AudioBuffer;
  /** 曲名，顯示在全譜上 */
  title: string;
  /** 樂譜用的速度（偵測值或使用者改的值，MIDI 匯出也用同一個） */
  bpm: number;
  bpmEstimated: boolean;
  /** 吉他、烏克麗麗看 TAB 與指板；null = 鋼琴，看譜與鍵盤 */
  strings: StringKind | null;
  /** 播放列下面的一行提示（例如現在聽的是還沒套用的 AI 校正） */
  notice?: ReactNode;
}

/**
 * 音檔轉 MIDI 的試聽：播放、進度、音量、轉譜結果／原音、全譜。結果與修正兩個畫面共用同一個，換畫面不會中斷播放。
 * 這裡只聽，不練習：練習頁記住的移調、速度、只聽一隻手、節拍器都不套用（聽到的才會跟存下來的檔案一樣），也不會被改掉。
 */
export function ListenPlayer({ notes, duration, original, title, bpm, bpmEstimated, strings, notice }: Props) {
  const t = useMessages(listenPlayerMessages);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [mixSynth, setMixSynth] = useState(true);
  const [mixOrig, setMixOrig] = useState(false);
  const [volume, setVolume] = useState(loadVolume);
  const [views] = useState(loadViews);
  const [fall] = useState(() => ({ pxPerSec: FALL_BASE_PX * loadFallSpeed(), effects: loadFallEffects() }));
  const [piano, setPiano] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [scoreOpen, setScoreOpen] = useState(false);
  const editing = useNoteEdit()?.editing ?? false;

  const playerRef = useRef<Player | null>(null);
  function player() {
    if (!playerRef.current) {
      const p = new Player(getAudioContext());
      p.onEnded = () => {
        setPlaying(false);
        setPosition(p.position);
      };
      playerRef.current = p;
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
    const onHide = () => {
      playerRef.current?.stop();
      setPlaying(false);
    };
    addEventListener('pagehide', onHide);
    return () => {
      alive = false;
      removeEventListener('pagehide', onHide);
      playerRef.current?.dispose();
      playerRef.current = null;
    };
  }, []);

  useEffect(() => player().setMix(mixSynth, mixOrig), [mixSynth, mixOrig]);
  useEffect(() => player().setVolume(volume), [volume]);

  // 播放中用 rAF 更新播放線
  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const tick = () => {
      setPosition(player().position);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing]);

  // 音符改了（改音、調設定、量化、試聽 AI 校正）：從目前位置接著播新的
  useEffect(() => {
    const p = playerRef.current;
    if (p?.playing) void p.play(notes, duration, original, p.position);
  }, [notes, duration, original]);

  async function playFrom(sec: number) {
    const from = sec >= duration - 0.1 ? 0 : sec; // 到結尾了就從頭播
    setPosition(from);
    const p = player();
    p.setMix(mixSynth, mixOrig);
    await p.play(notes, duration, original, from);
    setPlaying(true);
  }

  function pause() {
    const p = player();
    p.stop();
    setPlaying(false);
    setPosition(p.position);
  }

  function togglePlay() {
    if (player().playing) pause();
    else void playFrom(position);
  }

  function seek(sec: number) {
    setPosition(sec);
    const p = player();
    if (p.playing) void p.play(notes, duration, original, sec);
    else p.stop(sec);
  }

  /** 拖進度條時先停住、只移動畫面，放開才從新位置接著播（每次 seek 都要重排全部音符） */
  const scrubRef = useRef<{ resume: boolean } | null>(null);
  function beginScrub(e: ReactPointerEvent<HTMLInputElement>) {
    // 手指、游標拖出進度條外再放開，也要收得到 pointerup
    e.currentTarget.setPointerCapture(e.pointerId);
    if (scrubRef.current) return;
    scrubRef.current = { resume: player().playing };
    if (player().playing) pause();
  }
  function endScrub() {
    const s = scrubRef.current;
    scrubRef.current = null;
    if (s?.resume) void playFrom(player().position);
  }

  // 全譜的鍵盤快捷鍵用：參照固定、內容永遠是最新的
  const toggleRef = useRef(togglePlay);
  toggleRef.current = togglePlay;
  const togglePlayRef = useCallback(() => toggleRef.current(), []);
  const closeScore = useCallback(() => setScoreOpen(false), []);

  /** 吉他、烏克麗麗：TAB 照原譜；超出音域的音移八度，才標得出弦與品 */
  const tuning = useStringOpen(strings);
  const stage = useMemo(() => (strings ? arrangeForPractice(notes, strings, 'original', tuning) : notes), [notes, strings, tuning]);
  const fingering = useMemo(() => (strings ? fingerSong(stage, strings, tuning) : null), [stage, strings, tuning]);
  const folded = useMemo(() => {
    if (!strings) return false;
    const shown = new Set(stage.map((n) => n.pitch));
    return notes.some((n) => !shown.has(n.pitch));
  }, [strings, stage, notes]);

  const showStaff = !strings && !editing && views.has('staff');
  const showRoll = !strings && (editing || views.has('roll'));
  const showFall = !strings && !editing && views.has('fall');

  // 猜第一小節的位置、拍號與調號要掃過全部音符：看得到譜時才算
  const needScore = showStaff || scoreOpen;
  const timing = useMemo(() => {
    const bars = needScore ? placeBars(stage, bpm) : null;
    const fifths = needScore ? displayFifths(null, 0, () => estimateKey(stage)) : 0;
    return { ...assumedTiming(bpm, bpmEstimated, bars?.origin ?? 0, bars?.num ?? 4), fifths };
  }, [needScore, stage, bpm, bpmEstimated]);

  // 全譜蓋住整個畫面時，底下的譜不用每格跟著重畫
  const shownAt = useRef(0);
  if (!scoreOpen) shownAt.current = position;
  const at = shownAt.current;

  const group = strings ? soundingGroup(stage, at) : null;

  return (
    <section className="pf-sheet pf-song-listen tx-listen" aria-label={t.listen}>
      <div className="pf-song-tools">
        <div className="pf-song-player">
          <button type="button" className="pf-square tx-play" onClick={togglePlay} aria-label={playing ? t.pause : t.play}>
            <PianoIcon name={playing ? 'pause' : 'play'} />
          </button>
          <span className="time">
            {fmtTime(position)} / {fmtTime(duration)}
          </span>
          <div className="seek-wrap">
            <input
              className="seekbar"
              type="range"
              min={0}
              max={duration || 0}
              step={0.05}
              value={Math.min(position, duration)}
              aria-label={t.position}
              style={{ ['--pct' as string]: `${duration ? (Math.min(position, duration) / duration) * 100 : 0}%` }}
              onPointerDown={beginScrub}
              onChange={(e) => (scrubRef.current ? (setPosition(Number(e.target.value)), player().stop(Number(e.target.value))) : seek(Number(e.target.value)))}
              onPointerUp={endScrub}
              onPointerCancel={endScrub}
              onBlur={endScrub}
            />
          </div>
        </div>
        <span className="toggle-group" role="group" aria-label={t.mix} title={t.mixHint}>
          <label>
            <input type="checkbox" checked={mixSynth} onChange={(e) => setMixSynth(e.target.checked)} /> {t.mixResult}
          </label>
          <label>
            <input type="checkbox" checked={mixOrig} onChange={(e) => setMixOrig(e.target.checked)} /> {t.mixOriginal}
          </label>
        </span>
        <label className="tx-vol">
          {t.volume}
          <input
            className="vol-slider"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            aria-label={t.volume}
            style={{ ['--pct' as string]: `${volume * 100}%` }}
            onChange={(e) => {
              const v = Number(e.target.value);
              setVolume(v);
              saveVolume(v);
            }}
          />
        </label>
        <button type="button" className="pf-btn" onClick={() => setScoreOpen(true)}>
          <PianoIcon name="score" />
          {t.fullScore}
        </button>
      </div>
      {piano === 'loading' && <p className="tx-note">{t.soundLoading}</p>}
      {piano === 'failed' && <p className="tx-note">{t.soundFailed}</p>}
      {notice}
      <div className="tx-stage">
        {showStaff && (
          <Suspense fallback={<div className="roll staff staff-loading muted small">{t.loadingStaff}</div>}>
            <StaffView notes={notes} timing={timing} duration={duration} position={at} onSeek={seek} />
          </Suspense>
        )}
        {showRoll && <PianoRoll notes={notes} duration={duration} position={at} follow={playing} onSeek={seek} />}
        {strings ? (
          <>
            <TabLane instrument={strings} notes={stage} fingering={fingering} position={at} pxPerSec={fall.pxPerSec} paused={scoreOpen} method="original" compact />
            <Fretboard
              instrument={strings}
              spots={group ? fretSpotsFor(fingering, group[0].start, [...new Set(group.map((n) => n.pitch))], strings, tuning) : []}
              nextSpots={fingering ? nextGroupSpots(fingering, at) : []}
            />
            {folded && <p className="tx-note">{t.folded(instrumentName(strings))}</p>}
          </>
        ) : (
          <PianoKeyboard
            notes={notes}
            position={at}
            strip
            above={showFall ? <Waterfall notes={notes} position={at} pxPerSec={fall.pxPerSec} paused={scoreOpen} running={playing} effects={fall.effects} /> : undefined}
          />
        )}
      </div>
      {scoreOpen && (
        <Suspense
          fallback={
            <div className="score-overlay">
              <div className="score-busy muted">{t.loadingScore}</div>
            </div>
          }
        >
          <FullScore
            notes={stage}
            timing={timing}
            title={strings ? t.scoreTitle(title, instrumentName(strings)) : title}
            duration={duration}
            position={position}
            playing={playing}
            onTogglePlay={togglePlayRef}
            onSeek={seek}
            onClose={closeScore}
            instrument={strings ?? 'piano'}
          />
        </Suspense>
      )}
    </section>
  );
}
