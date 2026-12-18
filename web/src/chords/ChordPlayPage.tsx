import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { blockBeats, parseChordSheet, type ChordSheet, type Segment, type SheetLine } from '@arpeglow/midi-core/chordSheet';
import { chordShape, type ShapeInstrument } from '@arpeglow/midi-core/chordShapes';
import { Link } from '../router';
import { setInstrument, useInstrument } from '../instrumentMode';
import { MOBILE_QUERY, useMediaQuery } from '../useMediaQuery';
import { ChordDiagram } from '../components/ChordDiagram';
import {
  blockBeatChoices,
  blockBeatsHint,
  capoChoices,
  clampTempo,
  countdownText,
  countInBeats,
  currentEventIndex,
  DEFAULT_TEMPO,
  fretsWithCapo,
  lineLoop,
  MAX_TEMPO,
  MIN_TEMPO,
  nextEvent,
  parseSettings,
  prepareSheet,
  rebeatBlock,
  SETTINGS_KEY,
  sheetCapo,
  soundingKey,
  strumArrows,
  strumPattern,
  strumPatterns,
  strumStepAt,
  transposeText,
  type Loop,
  type Phase,
  type PlaySettings,
} from '@arpeglow/midi-core/playAlong';
import { PlayEngine } from './playEngine';
import type { StrumSong } from '@arpeglow/midi-core/strummer';
import { useStringOpen } from '../ukuleleStrings';
import { recordOpen } from '../history/record';
import { resolveSource, sourceFromSearch, type PlayableSource, type ResolveResult } from './playSource';
import { sheetStore } from './sheetStore';
import { ListenSettings, ListenTally, TimingBadge } from './ListenPanel';
import { usePracticeListen } from './practiceListen';
import { useListenProbe } from './useListenProbe';
import { openPrepareCard, PrepareCard, PrepareStatus } from '../prepare/PrepareCard';
import { usePrepare, usePrepareTest, type PrepareProbe } from '../prepare/usePrepare';
import type { TimingTally } from './listenTiming';
import { onTimePct } from './listenTiming';
import { notifyPracticeChange, practiceStore } from './practiceRecords';
import { PracticeHistory } from './PracticeHistory';
import './chordPlay.css';
import { InstrumentIcon } from '../components/InstrumentIcon';

const INSTRUMENT_LABEL: Record<ShapeInstrument, string> = { guitar: '吉他', ukulele: '烏克麗麗' };
const TEMPO_STEP = 5;

/** 路由只給 pathname；這頁自己讀 ?demo= / ?id=，網址只改參數時也要跟著換 */
function useSearch(): string {
  const [search, setSearch] = useState(() => location.search);
  useEffect(() => {
    const on = () => setSearch(location.search);
    addEventListener('popstate', on);
    return () => removeEventListener('popstate', on);
  }, []);
  return search;
}

function loadSettings(): PlaySettings {
  try {
    return parseSettings(localStorage.getItem(SETTINGS_KEY));
  } catch {
    return parseSettings(null);
  }
}

function saveSettings(s: PlaySettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {}
}

/** ?listen=1：一打開就是試聽模式（不存起來，切回練習就照平常的設定） */
function listenFromSearch(search: string): boolean {
  return new URLSearchParams(search).get('listen') === '1';
}

/** /chords/play：和弦跟彈 */
export default function ChordPlayPage() {
  const search = useSearch();
  const ref = useMemo(() => sourceFromSearch(search), [search]);
  const [result, setResult] = useState<ResolveResult | null>(null);

  useEffect(() => {
    let live = true;
    setResult(null);
    resolveSource(ref).then((r) => {
      if (!live) return;
      setResult(r);
      // 「最近看過」：示範曲或我的和弦譜
      if (r.status === 'ok') recordOpen(r.source.kind === 'demo' ? 'demo' : 'chordSheet', r.source.id, r.source.title);
    });
    return () => {
      live = false;
    };
  }, [ref]);

  useEffect(() => {
    const prev = document.title;
    const title = result?.status === 'ok' ? `${result.source.title || '和弦譜'} — 和弦跟彈` : '和弦跟彈';
    document.title = `${title} — Arpeglow`;
    return () => {
      document.title = prev;
    };
  }, [result]);

  if (!result) return <div className="cp-root"><div className="empty">載入和弦譜…</div></div>;
  if (result.status === 'ok')
    return <Player key={`${result.source.kind}:${result.source.id}`} source={result.source} initialListen={listenFromSearch(search)} />;
  return <PlayMessage result={result} />;
}

function PlayMessage({ result }: { result: Exclude<ResolveResult, { status: 'ok' }> }) {
  const [title, body] =
    result.status === 'unknownDemo'
      ? ['找不到這首示範曲', `網址裡的示範曲「${result.id}」不存在，可能是連結打錯了。`]
      : result.status === 'missing'
        ? ['找不到這份和弦譜', '這台裝置上沒有這份和弦譜。和弦譜只存在當初貼上它的瀏覽器裡，可能已經刪掉，或是在別的裝置上。']
        : result.status === 'unavailable'
          ? ['這個瀏覽器讀不到存下的和弦譜', '可能是無痕 / 隱私模式，或瀏覽器關掉了網站資料儲存。示範曲還是可以彈。']
          : ['還沒選要彈哪一首', '從和弦譜清單挑一首，或先彈示範曲〈小星星〉。'];
  return (
    <div className="cp-root">
      <section className="cp-message" data-testid="cp-message">
        <h1>{title}</h1>
        <p>{body}</p>
        <div className="cp-message-actions">
          <Link to="/chords" className="btn primary lg">
            回和弦譜清單
          </Link>
          <Link to="/chords/play?demo=twinkle" className="btn lg">
            彈示範曲〈小星星〉
          </Link>
        </div>
      </section>
    </div>
  );
}

interface Display {
  /** 歌曲拍（預備拍時是開始的那一拍） */
  beat: number;
  /** 預備拍還剩幾拍；不是預備拍時是 null */
  countIn: number | null;
}

function Player({ source, initialListen }: { source: PlayableSource; initialListen: boolean }) {
  const { profile } = useInstrument();
  const mobile = useMediaQuery(MOBILE_QUERY);
  // 譜的原文：「這一段每個和弦幾拍」會改它（存回我的和弦譜）
  const [text, setText] = useState(source.text);
  const base: ChordSheet = useMemo(() => parseChordSheet(text), [text]);
  const modeInstrument: ShapeInstrument | null = profile.mode === 'chords' ? (profile.id === 'ukulele' ? 'ukulele' : 'guitar') : null;
  const [localInstrument, setLocalInstrument] = useState<ShapeInstrument>(source.instrument ?? 'guitar');
  const instrument = modeInstrument ?? localInstrument;
  const chooseInstrument = (i: ShapeInstrument) => {
    if (modeInstrument) setInstrument(i);
    else setLocalInstrument(i);
  };

  const [settings, setSettings] = useState<PlaySettings>(loadSettings);
  const updateSettings = (patch: Partial<PlaySettings>) =>
    setSettings((s) => {
      const next = { ...s, ...patch };
      saveSettings(next);
      return next;
    });

  // 試聽：只聽和弦伴奏，不練習。不數預備拍、和弦聲一定開著、節拍器預設關（只在這次有效，不存）
  const [listening, setListening] = useState(initialListen);
  const [listenMetronome, setListenMetronome] = useState(false);
  const metronomeOn = listening ? listenMetronome : settings.metronome;
  // 「聽我彈」開著又沒戴耳機：先關掉和弦聲（喇叭的和弦聲會被麥克風當成你在刷）
  const [micMutesChords, setMicMutesChords] = useState(false);
  const chordSoundOn = listening || (settings.chordSound && !micMutesChords);

  const [tempo, setTempo] = useState(() => clampTempo(base.meta.tempo ?? DEFAULT_TEMPO));
  const [transpose, setTranspose] = useState(0);
  const [capo, setCapo] = useState(() => sheetCapo(base));
  const view = useMemo(
    () => prepareSheet(base, { transpose, capo, simplify: settings.simplify }),
    [base, transpose, capo, settings.simplify],
  );
  const { events, totalBeats, beatsPerBar } = view.timeline;
  const den = base.meta.time?.den ?? 4;
  const sigKey = `${beatsPerBar}/${den}`;
  const patterns = useMemo(() => strumPatterns(beatsPerBar, den), [beatsPerBar, den]);
  const patternId = settings.patterns[sigKey];
  // 同一個物件才不會每次重畫都讓和弦聲重排
  const pattern = useMemo(() => strumPattern(patternId, beatsPerBar, den), [patternId, beatsPerBar, den]);
  const choices = useMemo(() => capoChoices(base, transpose, settings.simplify, instrument), [base, transpose, settings.simplify, instrument]);
  const key = soundingKey(base, transpose);

  const [playing, setPlaying] = useState(false);
  const [finished, setFinished] = useState(false);
  const [display, setDisplay] = useState<Display>({ beat: 0, countIn: null });
  const [loop, setLoopState] = useState<Loop | null>(null);
  const engineRef = useRef<PlayEngine | null>(null);
  const perBeat = Math.max(4, pattern.perBeat);

  // 換和弦的判斷（聽我彈）：每一畫面看目前是第幾個和弦，換了就把那一拍的時間交給判斷
  const eventsRef = useRef(events);
  eventsRef.current = events;
  /** 上一畫面的和弦；null 表示剛跳拍、這一次不算換和弦 */
  const lastIdx = useRef<number | null>(null);
  /** 這一輪從第幾拍開始（中途開始時，第一個和弦從那一拍算） */
  const runFrom = useRef(0);
  /** 這個時間（音訊時鐘）之前的換和弦不判斷：剛按播放沒有預備拍、剛跳拍 */
  const guardUntil = useRef(0);
  const changeRef = useRef<(index: number, beat: number) => void>(() => {});
  // 畫面只在拍子格（每拍 4 格）或預備拍變了才更新，不是每一畫面都重畫
  const onFrame = useCallback(
    (phase: Phase) => {
      if (phase.kind === 'play') {
        const idx = currentEventIndex(eventsRef.current, phase.beat);
        if (lastIdx.current === null) lastIdx.current = idx;
        else if (idx !== lastIdx.current) {
          lastIdx.current = idx;
          if (idx >= 0) changeRef.current(idx, Math.max(eventsRef.current[idx].startBeat, runFrom.current));
          // 只有這一輪的第一個和弦要從開始的那一拍算；之後（包括重複段落繞回來）都照和弦自己的拍
          runFrom.current = -Infinity;
        }
      }
      const next: Display =
        phase.kind === 'countIn'
          ? { beat: 0, countIn: phase.left }
          : { beat: phase.kind === 'play' ? Math.floor(phase.beat * perBeat + 1e-6) / perBeat : 0, countIn: null };
      setDisplay((d) => {
        if (next.countIn !== null) return d.countIn === next.countIn ? d : { beat: d.beat, countIn: next.countIn };
        return d.beat === next.beat && d.countIn === null ? d : next;
      });
    },
    [perBeat],
  );
  const onEnd = useCallback(() => {
    setPlaying(false);
    setFinished(true);
    setDisplay({ beat: 0, countIn: null });
    sessionEndRef.current(true);
  }, []);
  const sessionEndRef = useRef<(finished: boolean) => void>(() => {});

  const frameRef = useRef(onFrame);
  frameRef.current = onFrame;
  const endRef = useRef(onEnd);
  endRef.current = onEnd;
  if (!engineRef.current) {
    engineRef.current = new PlayEngine(
      { bpm: tempo, totalBeats, beatsPerBar, metronome: metronomeOn, chordSound: chordSoundOn, loop: null },
      (p) => frameRef.current(p),
      () => endRef.current(),
    );
  }
  const engine = engineRef.current;

  // 「聽我彈」：只在練習模式、按了才開麥克風
  const pauseRef = useRef<() => void>(() => {});
  const listener = usePracticeListen({
    engine,
    listening,
    tolerance: settings.tolerance,
    bpm: tempo,
    perBeat: Math.max(1, pattern.perBeat),
    pausePlayback: () => pauseRef.current(),
  });
  const micOn = listener.status !== 'off';

  // 開始前準備：第一次整張打開，通過以後只留一行狀態燈。測試空弦時才在麥克風那一路上算音高
  // 校準時刷的聲音不算測試
  const prep = usePrepare(instrument, {
    // 試聽不用麥克風：試聽時播放不收起準備卡
    playing: playing && !listening,
    micOn: listener.status === 'on' && listener.calib.phase !== 'running',
    micError: !!listener.error,
  });
  const probeReading = useListenProbe(listener, prep.testing);
  const probe: PrepareProbe = {
    status: listener.status,
    error: listener.error,
    errorKind: listener.errorKind,
    heard: listener.heard,
    level: probeReading.level,
    hz: probeReading.hz,
    start: listener.startMic,
    stop: listener.stopMic,
  };
  usePrepareTest(prep, probe);
  useEffect(() => setMicMutesChords(micOn && !settings.headphones), [micOn, settings.headphones]);
  useEffect(() => engine.setSafeClick(micOn), [engine, micOn]);
  changeRef.current = (index, beat) => {
    if (listening) return;
    const t = engine.timeOfSongBeat(beat);
    if (t === null) return;
    // 換和弦都算次數；有沒有開麥克風、在不在保護時間內由判斷自己決定
    if (t < guardUntil.current) {
      listener.registerChange(index, Number.NaN);
      return;
    }
    listener.registerChange(index, t);
  };
  /** 跳拍、換速度、暫停之後：還沒判斷的不算，下一個畫面的和弦當成起點 */
  const rearm = (guard = 0.25) => {
    listener.resetJudge();
    lastIdx.current = null;
    guardUntil.current = (engine.audioTime() ?? 0) + guard;
  };
  useEffect(() => {
    rearm();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tempo]);

  /** 剛彈完的那一輪（開了麥克風、有判斷時）：彈完後顯示 */
  const [lastRun, setLastRun] = useState<TimingTally | null>(null);
  // 練習紀錄：一次練習從按播放開始，暫停再繼續算同一次；彈完、換到試聽、離開頁面時存起來
  const session = useRef<{ startedAt: number; playedMs: number; since: number | null } | null>(null);
  const tempoRef = useRef(tempo);
  tempoRef.current = tempo;
  const sessionPause = () => {
    const s = session.current;
    if (s && s.since !== null) {
      s.playedMs += performance.now() - s.since;
      s.since = null;
    }
  };
  const sessionEnd = () => {
    sessionPause();
    const s = session.current;
    session.current = null;
    // 先問這一輪有沒有開過麥克風（takeTally 會把它重設成「現在開著沒有」）
    const mic = listener.usedMic();
    const t = listener.takeTally();
    if (!s) return;
    setLastRun(mic && t.onTime + t.early + t.late > 0 ? t : null);
    const record = {
      ...(source.kind === 'sheet' ? { sheetId: source.id } : { demoId: source.id }),
      title: source.title || '未命名的和弦譜',
      instrument,
      startedAt: s.startedAt,
      durationSec: Math.round(s.playedMs / 100) / 10,
      tempo: tempoRef.current,
      mic,
      tolerance: mic ? settings.tolerance : undefined,
      onTimePct: mic ? onTimePct(t) : undefined,
      changes: t.changes,
      onTime: t.onTime,
      early: t.early,
      late: t.late,
      missed: t.missed,
    };
    void practiceStore()
      .then((st) => st.add(record))
      .then((saved) => saved && notifyPracticeChange())
      .catch((e) => console.warn('[chord-practice] save failed', e));
  };
  sessionEndRef.current = () => sessionEnd();
  const sessionEndLatest = useRef(sessionEnd);
  sessionEndLatest.current = sessionEnd;
  useEffect(() => {
    const onHide = () => sessionEndLatest.current();
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      sessionEndLatest.current();
    };
  }, []);

  useEffect(() => {
    engine.attach();
    return () => engine.dispose();
  }, [engine]);
  useEffect(() => engine.setBpm(tempo), [engine, tempo]);
  // 「放慢再練」：速度換好（播放器與判斷都照新的速度）之後才開始，所以放在上面兩個 effect 後面
  const pendingReplay = useRef(false);
  const playRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!pendingReplay.current) return;
    pendingReplay.current = false;
    playRef.current();
  }, [tempo]);
  useEffect(() => engine.setMetronome(metronomeOn), [engine, metronomeOn]);
  useEffect(() => engine.setChordSound(chordSoundOn), [engine, chordSoundOn]);
  // 和弦聲刷的是畫面上的按法（移調、簡化之後），再加上移調夾：實際聽到的音高跟夾著移調夾彈出來的一樣
  // 烏克麗麗低音 G（調音器的選擇）：按法一樣，4 弦刷出來是 G3
  const strumOpen = useStringOpen(instrument);
  const strumSong: StrumSong = useMemo(
    () => ({
      instrument,
      open: strumOpen,
      pattern,
      beatsPerBar,
      events,
      frets: events.map((e) => {
        const shape = chordShape(e.chord, instrument, { easy: settings.simplify });
        return shape ? fretsWithCapo(shape.frets, capo) : null;
      }),
    }),
    [instrument, strumOpen, pattern, beatsPerBar, events, settings.simplify, capo],
  );
  useEffect(() => engine.setStrumSong(strumSong), [engine, strumSong]);
  useEffect(() => engine.setSheet(totalBeats, beatsPerBar), [engine, totalBeats, beatsPerBar]);

  const setLoop = (l: Loop | null) => {
    engine.setLoop(l);
    setLoopState(l);
    rearm();
  };
  // 換了移調、簡化之類，時間軸不變；但換了譜就取消重複段落
  useEffect(() => {
    if (loop && !events.some((e) => e.line === loop.line)) setLoop(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events]);

  const restingBeat = display.countIn !== null ? null : display.beat;

  /** listen：用哪個模式播（剛切換模式時 state 還沒更新，由呼叫的人直接給） */
  const countInFor = (listen: boolean) => (!listen && settings.countIn ? countInBeats(beatsPerBar) : 0);
  const play = async (listen = listening) => {
    if (!events.length) return;
    setFinished(false);
    let start = finished ? 0 : Math.max(0, Math.floor(engine.position() + 1e-6));
    if (start >= totalBeats) start = 0;
    if (loop && (start < loop.start || start >= loop.end)) start = loop.start;
    const countIn = countInFor(listen);
    setPlaying(true);
    setDisplay({ beat: start, countIn: countIn ? countIn : null });
    if (!listen) {
      session.current ??= { startedAt: Date.now(), playedMs: 0, since: null };
      session.current.since = performance.now();
    }
    beginRun(start, countIn);
    await engine.play(start, countIn);
  };
  playRef.current = () => void play();
  const again = () => void play();
  const slowDown = () => {
    const next = clampTempo(tempo - TEMPO_STEP);
    if (next === tempo) return;
    pendingReplay.current = true;
    setTempo(next);
  };
  /** 新的一輪：有預備拍時第一個和弦也要判斷（你知道什麼時候開始）；沒有就從下一個換和弦開始 */
  const beginRun = (start: number, countIn: number) => {
    runFrom.current = start;
    rearm(countIn ? 0 : 0.35);
    if (countIn) lastIdx.current = -1;
  };
  const pause = () => {
    sessionPause();
    rearm();
    const pos = engine.pause();
    setPlaying(false);
    setDisplay({ beat: Math.floor(pos * perBeat + 1e-6) / perBeat, countIn: null });
  };
  pauseRef.current = () => {
    if (engine.playing || playing) pause();
  };
  const toggle = () => (engine.playing || playing ? pause() : void play());
  /** 換成試聽就直接開始聽（從目前的位置，不數預備拍）；換回練習先停下來，照平常的設定 */
  const chooseMode = (listen: boolean) => {
    if (listen === listening) {
      if (listen && !(engine.playing || playing)) void play(true);
      return;
    }
    const wasPlaying = engine.playing || playing;
    if (wasPlaying) pause();
    // 換到試聽：這一次練習到這裡為止（試聽不留紀錄）
    if (listen) sessionEnd();
    setListening(listen);
    engine.setMetronome(listen ? listenMetronome : settings.metronome);
    engine.setChordSound(listen || settings.chordSound);
    if (listen) void play(true);
  };

  // 第一次點這一頁就把音訊叫起來（瀏覽器要使用者點過才放聲音），順便把和弦的聲音先算好
  const primed = useRef(false);
  const prime = () => {
    if (primed.current) return;
    primed.current = true;
    void engine.prime();
  };
  const restart = () => {
    const wasPlaying = engine.playing;
    if (wasPlaying) engine.pause();
    const start = loop ? loop.start : 0;
    engine.seek(start);
    setFinished(false);
    setDisplay({ beat: start, countIn: null });
    if (wasPlaying) {
      const countIn = countInFor(listening);
      setDisplay({ beat: start, countIn: countIn || null });
      beginRun(start, countIn);
      void engine.play(start, countIn);
    } else setPlaying(false);
  };
  const seekTo = (beat: number) => {
    setFinished(false);
    if (loop && (beat < loop.start || beat >= loop.end)) setLoop(null);
    engine.seek(beat);
    runFrom.current = beat;
    rearm();
    if (!engine.playing) setDisplay({ beat, countIn: null });
  };

  // 空白鍵播放 / 暫停（焦點在按鈕或輸入框時交給它們自己）
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.key !== ' ') return;
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('button, input, select, textarea, summary, a, [contenteditable="true"]')) return;
      e.preventDefault();
      toggleRef.current();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  useWakeLock(playing);
  const rootRef = useRef<HTMLDivElement>(null);
  const [full, setFull] = useFullView(rootRef);

  // 目前與下一個和弦
  const curIndex = currentEventIndex(events, Math.max(0, display.beat));
  const cur = curIndex >= 0 ? events[curIndex] : null;
  const counting = display.countIn !== null;
  const upcoming = counting ? null : nextEvent(events, curIndex, display.beat, loop);
  const nextEv = counting ? (cur ?? null) : upcoming ? events[upcoming.index] : null;
  const countInTotal = countInFor(listening);
  // 預備拍也點亮拍子格（數到第幾拍）
  const beatInBar = counting
    ? Math.max(0, countInTotal - (display.countIn ?? 0)) % beatsPerBar
    : Math.floor(((display.beat % beatsPerBar) + beatsPerBar) % beatsPerBar + 1e-6);
  const step = counting ? -1 : strumStepAt(pattern, display.beat, beatsPerBar);
  const easy = settings.simplify;
  const curShape = cur ? chordShape(cur.chord, instrument, { easy }) : null;
  const nextShape = nextEv && !counting ? chordShape(nextEv.chord, instrument, { easy }) : null;

  // 譜自動捲動：讓目前這一行留在譜的框裡（只捲框，不捲整頁）
  const sheetRef = useRef<HTMLDivElement>(null);
  const curLine = cur?.line ?? -1;
  useEffect(() => {
    const box = sheetRef.current;
    if (!box || curLine < 0) return;
    const el = box.querySelector<HTMLElement>(`[data-line="${curLine}"]`);
    if (!el) return;
    const top = el.offsetTop - box.clientHeight * 0.3;
    if (typeof box.scrollTo === 'function') box.scrollTo({ top: Math.max(0, top), behavior: playing ? 'smooth' : 'auto' });
    else box.scrollTop = Math.max(0, top);
  }, [curLine, playing]);

  const loopLine = cur ? cur.line : -1;

  // 這一段每個和弦幾拍：譜通常沒寫長度，預設一個和弦一小節；主歌常常是兩拍換一個，讓使用者一段一段改
  const beatsLine = cur ? cur.line : (events[0]?.line ?? -1);
  const curBlockBeats = beatsLine >= 0 ? blockBeats(base, beatsLine) : null;
  const beatChoices = useMemo(() => blockBeatChoices(beatsPerBar, curBlockBeats), [beatsPerBar, curBlockBeats]);
  const [beatsError, setBeatsError] = useState<string | null>(null);
  const changeBlockBeats = (n: number) => {
    if (source.kind !== 'sheet' || beatsLine < 0) return;
    // 拍數變了，後面的和弦都會移位：回到這一行的開頭（rebeatBlock 算好新的原文跟要跳的拍）
    const r = rebeatBlock(text, beatsLine, n);
    if (!r) return;
    const next = r.text;
    if (engine.playing || playing) pause();
    if (loop) setLoop(null);
    setText(next);
    pendingSeek.current = r.seekBeat;
    setBeatsError(null);
    void sheetStore()
      .then(async (st) => {
        const old = await st.get(source.id);
        if (!old) throw new Error('not found');
        await st.save({ id: old.id, title: old.title, text: next, instrument: old.instrument });
      })
      .catch((e) => {
        console.warn('[chord-play] save beats failed', e);
        setBeatsError('沒辦法存回我的和弦譜，這次練習仍然照新的拍數。');
      });
  };
  // 新的時間軸排好、播放器也換了總拍數之後才跳過去
  const pendingSeek = useRef<number | null>(null);
  useEffect(() => {
    if (pendingSeek.current === null) return;
    const beat = pendingSeek.current;
    pendingSeek.current = null;
    seekTo(Math.min(beat, Math.max(0, totalBeats - 1)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, totalBeats]);
  const toggleLoop = () => {
    if (loop) setLoop(null);
    else if (loopLine >= 0) setLoop(lineLoop(events, loopLine));
  };

  const capoChoice = choices[capo];
  const status = finished
    ? '彈完了！按播放再來一次。'
    : counting
      ? `預備…${display.countIn}`
      : playing
        ? listening
          ? '試聽中'
          : '播放中'
        : restingBeat && restingBeat > 0
          ? '已暫停'
          : listening
            ? '按播放（或空白鍵）開始試聽。'
            : '按播放（或空白鍵）開始，會先數預備拍、刷出和弦聲；只想聽聽看就按「試聽」。';

  const settingsPanel = (
    <div className="cp-settings-grid">
      <Toggle
        label={`預備拍（${countInBeats(beatsPerBar)} 拍）`}
        hint={listening ? '試聽不數預備拍' : undefined}
        on={settings.countIn && !listening}
        disabled={listening}
        onChange={(v) => updateSettings({ countIn: v })}
      />
      <Toggle
        label="節拍器聲音"
        on={metronomeOn}
        onChange={(v) => (listening ? setListenMetronome(v) : updateSettings({ metronome: v }))}
      />
      <Toggle
        label="和弦聲"
        hint={listening ? '試聽時一定開著' : micMutesChords && settings.chordSound ? '聽你彈的時候先關掉（沒戴耳機）' : '照刷法刷出目前的和弦'}
        on={chordSoundOn}
        disabled={listening}
        onChange={(v) => updateSettings({ chordSound: v })}
      />
      <Toggle label="簡化和弦" hint="只彈三和弦、用簡單按法" on={settings.simplify} onChange={(v) => updateSettings({ simplify: v })} />
      <div className="cp-field">
        <span className="cp-field-label" id="cp-transpose-label">移調</span>
        <div className="cp-stepper" role="group" aria-labelledby="cp-transpose-label">
          <button type="button" className="cp-btn" aria-label="降半音" onClick={() => setTranspose((t) => Math.max(-11, t - 1))}>
            −
          </button>
          <output className="cp-stepper-value" data-testid="cp-transpose">
            {transposeText(transpose)}
            {key ? <small>{key} 調</small> : null}
          </output>
          <button type="button" className="cp-btn" aria-label="升半音" onClick={() => setTranspose((t) => Math.min(11, t + 1))}>
            +
          </button>
        </div>
      </div>
      <label className="cp-field">
        <span className="cp-field-label">移調夾</span>
        <select className="cp-select" value={capo} onChange={(e) => setCapo(Number(e.target.value))} data-testid="cp-capo">
          {choices.map((c) => (
            <option key={c.capo} value={c.capo}>
              {c.capo === 0 ? '不夾' : `第 ${c.capo} 格`}
              {c.shapeKey ? `・按 ${c.shapeKey} 調` : ''}
              {c.rank === 1 ? '（最好彈）' : c.rank ? '（建議）' : ''}
            </option>
          ))}
        </select>
      </label>
      {source.kind === 'sheet' && (
        <label className="cp-field">
          <span className="cp-field-label">這一段每個和弦</span>
          <select
            className="cp-select"
            value={curBlockBeats ?? ''}
            disabled={curBlockBeats === null}
            onChange={(e) => changeBlockBeats(Number(e.target.value))}
            data-testid="cp-block-beats"
          >
            {curBlockBeats === null && <option value="">照小節線</option>}
            {beatChoices.map((n) => (
              <option key={n} value={n}>
                {n} 拍{blockBeatsHint(n, beatsPerBar)}
              </option>
            ))}
          </select>
          <small>
            {beatsError ??
              (curBlockBeats === null
                ? '這一段是用小節線寫的，拍數照小節線'
                : '改的是現在這一段（用空行或段落標題分段），點譜上的一行可以換段')}
          </small>
        </label>
      )}
      <div className="cp-field">
        <span className="cp-field-label" id="cp-inst-label">和弦圖</span>
        <div className="cp-switch" role="radiogroup" aria-labelledby="cp-inst-label">
          {(['guitar', 'ukulele'] as const).map((i) => (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={instrument === i}
              className={instrument === i ? 'active' : ''}
              onClick={() => chooseInstrument(i)}
            >
              {INSTRUMENT_LABEL[i]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  // 開始前準備（試聽不用麥克風，不顯示）
  const prepareCard = !listening && prep.view === 'full' && (
    <PrepareCard prep={prep} probe={probe} onStart={() => void play()}>
      <ListenSettings
        listen={listener}
        headphones={settings.headphones}
        tolerance={settings.tolerance}
        chordSoundWanted={settings.chordSound}
        onHeadphones={(v) => updateSettings({ headphones: v })}
        onTolerance={(v) => updateSettings({ tolerance: v })}
      />
    </PrepareCard>
  );

  return (
    <div
      className={`cp-root cp${full ? ' is-full' : ''}${mobile && (playing || full) ? ' is-compact' : ''}`}
      ref={rootRef}
      onClickCapture={(e) => {
        // 用滑鼠或手指點過的按鈕不要留著焦點，空白鍵才會是播放 / 暫停；用鍵盤操作時（detail = 0）照常
        if (e.detail > 0) (e.target as HTMLElement).closest('button')?.blur();
        // 手機的 pointerdown 不算「使用者點過」，要在 click 裡叫醒音訊
        prime();
      }}
      data-testid="chord-play"
      data-mode={listening ? 'listen' : 'practice'}
      data-mic={listener.status}
      data-playing={playing ? 'true' : 'false'}
      data-event={curIndex}
      data-beat={counting ? '' : String(display.beat)}
      data-countin={counting ? String(display.countIn) : ''}
    >
      <header className="cp-head">
        <Link to="/chords" className="cp-back">
          ← 和弦譜
        </Link>
        <div className="cp-head-text">
          <h1 className="cp-title">{source.title || '未命名的和弦譜'}</h1>
          <p className="cp-sub">
            {source.kind === 'demo' ? '示範曲・' : ''}
            {key ? `${key} 調・` : ''}
            {beatsPerBar}/{den} 拍・{INSTRUMENT_LABEL[instrument]}
            {capo ? `・移調夾第 ${capo} 格${capoChoice?.shapeKey ? `（按 ${capoChoice.shapeKey} 調）` : ''}` : ''}
          </p>
        </div>
      </header>

      {view.invalid.length > 0 && (
        <p className="cp-warn" role="note" data-testid="cp-invalid">
          有看不懂的和弦：{view.invalid.slice(0, 5).join('、')}
          {view.invalid.length > 5 ? ' 等' : ''}。照原樣顯示在譜上，跟彈時跳過。
        </p>
      )}

      {!events.length ? (
        <section className="cp-message" data-testid="cp-empty">
          <h2>這份和弦譜裡沒有可以跟彈的和弦</h2>
          <p>
            和弦要寫在方括號裡，例如 <code>[C]一閃一閃[F]亮晶晶</code>，或寫成小節 <code>| C | F G |</code>。
          </p>
          <div className="cp-message-actions">
            {source.kind === 'sheet' && (
              <Link to={`/chords/edit?id=${encodeURIComponent(source.id)}`} className="btn primary lg">
                編輯這份和弦譜
              </Link>
            )}
            <Link to="/chords" className="btn lg">
              回和弦譜清單
            </Link>
          </div>
          {base.lines.length > 0 && <SheetView sheet={view.sheet} activeLine={-1} activeSegment={-1} loopLine={-1} />}
        </section>
      ) : (
        <div className="cp-layout">
          <div className="cp-main">
            {!listening && (
              <PrepareStatus
                prep={prep}
                probe={probe}
                extra={
                  listener.status === 'on' && !listener.calibration && prep.view !== 'full' ? (
                    // 還沒校準就不會判斷準 / 早 / 晚：提醒一下，點了打開準備卡（不清掉這次的檢查結果）
                    <button type="button" className="pc-chip" onClick={() => openPrepareCard(prep)} data-testid="cp-calib-reminder">
                      還沒校準延遲
                    </button>
                  ) : (
                    <ListenTally listen={listener} />
                  )
                }
              />
            )}
            <section className="cp-stage" aria-label="現在與下一個和弦">
              <div className={`cp-now${counting ? ' is-counting' : ''}`}>
                <div className="cp-now-label">{counting ? '準備' : '現在'}</div>
                <div className="cp-now-name" data-testid="cp-current">
                  {cur?.chord ?? ''}
                </div>
                {curShape && cur && (
                  <ChordDiagram shape={curShape} name={cur.chord} instrumentLabel={INSTRUMENT_LABEL[instrument]} instrument={instrument} card={false} className="cp-now-diagram" />
                )}
                {counting && (
                  <div className="cp-countin" data-testid="cp-countin" aria-live="assertive">
                    {display.countIn}
                  </div>
                )}
                {listener.status === 'on' && listener.last && !counting && <TimingBadge last={listener.last} />}
              </div>
              <div className="cp-next">
                <div className="cp-next-label">下一個</div>
                {counting ? (
                  <div className="cp-countdown" data-testid="cp-countdown">
                    {display.countIn} 拍後開始
                  </div>
                ) : nextEv && upcoming ? (
                  <>
                    <div className="cp-next-name" data-testid="cp-next">
                      {nextEv.chord}
                    </div>
                    {nextShape && (
                      <ChordDiagram shape={nextShape} name={nextEv.chord} instrumentLabel={INSTRUMENT_LABEL[instrument]} instrument={instrument} card={false} className="cp-next-diagram" />
                    )}
                    <div className="cp-countdown" data-testid="cp-countdown">
                      {countdownText(upcoming.beats)}
                    </div>
                  </>
                ) : (
                  <div className="cp-countdown" data-testid="cp-countdown">
                    最後一個和弦
                  </div>
                )}
              </div>
            </section>

            <div className="cp-beats" role="img" aria-label={counting ? `預備拍，還有 ${display.countIn} 拍` : `第 ${beatInBar + 1} 拍，每小節 ${beatsPerBar} 拍`}>
              {Array.from({ length: beatsPerBar }, (_, i) => (
                <span key={i} className={`cp-beat${i === beatInBar ? ' is-on' : ''}${i === 0 ? ' is-first' : ''}`}>
                  {i + 1}
                </span>
              ))}
            </div>

            <div className="cp-strum">
              <div className="cp-strum-steps" role="img" aria-label={`刷法：${pattern.label} ${strumArrows(pattern)}`}>
                {pattern.steps.map((s, i) => (
                  <span
                    key={i}
                    className={`cp-stroke${i === step ? ' is-on' : ''}${s === '-' ? ' is-rest' : ''}${i % pattern.perBeat === 0 ? ' is-beat' : ''}`}
                  >
                    {s === 'D' ? '↓' : s === 'U' ? '↑' : '·'}
                  </span>
                ))}
              </div>
              <label className="cp-strum-pick">
                <span className="sr-only">刷法</span>
                <select
                  className="cp-select"
                  value={pattern.id}
                  onChange={(e) => updateSettings({ patterns: { ...settings.patterns, [sigKey]: e.target.value } })}
                  aria-label="刷法"
                >
                  {patterns.map((pt) => (
                    <option key={pt.id} value={pt.id}>
                      {pt.label}　{strumArrows(pt)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="cp-mode">
              <div className="cp-switch" role="radiogroup" aria-label="練習或試聽">
                <button type="button" role="radio" aria-checked={!listening} className={!listening ? 'active' : ''} onClick={() => chooseMode(false)}>
                  <InstrumentIcon id={instrument} /> 練習
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={listening}
                  className={listening ? 'active' : ''}
                  onClick={() => chooseMode(true)}
                  data-testid="cp-listen"
                >
                  🎧 試聽
                </button>
              </div>
              {listening && (
                <p className="cp-listen-note" data-testid="cp-listen-note">
                  <strong>試聽中</strong>：只會彈出和弦伴奏，沒有旋律
                </p>
              )}
            </div>

            {/* 開始前準備：放在播放鍵前面（第一次整張打開，之後只留上方的狀態燈） */}
            {prepareCard}

            <div className="cp-transport">
              <button type="button" className="cp-btn" onClick={restart} aria-label={loop ? '回到這段開頭' : '從頭開始'}>
                ⏮<span className="cp-btn-text">從頭</span>
              </button>
              <button
                type="button"
                className="cp-btn cp-play"
                onClick={toggle}
                aria-label={playing ? '暫停' : '播放'}
                data-testid="cp-play"
              >
                {playing ? '❚❚' : '▶'}
                <span className="cp-btn-text">{playing ? '暫停' : '播放'}</span>
              </button>
              <button
                type="button"
                className={`cp-btn${loop ? ' is-on' : ''}`}
                onClick={toggleLoop}
                aria-pressed={!!loop}
                disabled={!loop && loopLine < 0}
                aria-label="重複這一行"
              >
                🔁<span className="cp-btn-text">重複</span>
              </button>
              <button type="button" className={`cp-btn${full ? ' is-on' : ''}`} onClick={() => setFull(!full)} aria-pressed={full} aria-label="滿版">
                ⛶<span className="cp-btn-text">滿版</span>
              </button>
            </div>

            <div className="cp-tempo" role="group" aria-label="速度">
              <button type="button" className="cp-btn" aria-label="慢一點" onClick={() => setTempo((t) => clampTempo(t - TEMPO_STEP))} disabled={tempo <= MIN_TEMPO}>
                −
              </button>
              <output className="cp-tempo-value" data-testid="cp-tempo">
                {tempo}
                <small> BPM</small>
              </output>
              <button type="button" className="cp-btn" aria-label="快一點" onClick={() => setTempo((t) => clampTempo(t + TEMPO_STEP))} disabled={tempo >= MAX_TEMPO}>
                +
              </button>
            </div>

            <p className="cp-status" role="status" data-testid="cp-status">
              {status}
            </p>

            {finished && !listening && (
              <div className="cp-after" data-testid="cp-after">
                {lastRun && (
                  <p className="cp-tally" data-testid="cp-last-run">
                    這一輪換和弦：準 {lastRun.onTime}・早了 {lastRun.early}・晚了 {lastRun.late}
                    {lastRun.missed ? `・沒聽到 ${lastRun.missed}` : ''}
                  </p>
                )}
                <div className="cp-after-actions">
                  <button type="button" className="btn primary" onClick={again} data-testid="cp-again">
                    再練一次
                  </button>
                  <button type="button" className="btn" onClick={slowDown} disabled={tempo <= MIN_TEMPO} data-testid="cp-slower">
                    放慢再練（{clampTempo(tempo - TEMPO_STEP)} BPM）
                  </button>
                </div>
              </div>
            )}

            {!mobile && (
              <section className="cp-settings" aria-label="設定">
                {settingsPanel}
              </section>
            )}

            <PracticeHistory source={source.kind === 'sheet' ? { sheetId: source.id } : { demoId: source.id }} />
          </div>

          <div className="cp-sheet" ref={sheetRef} aria-label="和弦譜" role="region" tabIndex={0}>
            <SheetView
              sheet={view.sheet}
              activeLine={cur?.line ?? -1}
              activeSegment={cur?.segment ?? -1}
              loopLine={loop?.line ?? -1}
              onLine={(line) => {
                const first = events.find((e) => e.line === line);
                if (first) seekTo(first.startBeat);
              }}
            />
          </div>

          {/* 手機：設定收在譜的下面，第一個畫面留給和弦與譜 */}
          {mobile && (
            <details className="cp-settings">
              <summary>更多設定：預備拍、節拍器、移調、移調夾、簡化</summary>
              {settingsPanel}
            </details>
          )}
        </div>
      )}
    </div>
  );
}

function Toggle({
  label,
  hint,
  on,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  on: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button type="button" className={`cp-toggle${on ? ' is-on' : ''}`} aria-pressed={on} disabled={disabled} onClick={() => onChange(!on)}>
      <span className="cp-toggle-box" aria-hidden />
      <span className="cp-toggle-text">
        {label}
        {hint ? <small>{hint}</small> : null}
      </span>
    </button>
  );
}

function lineText(line: SheetLine): string {
  if (line.kind !== 'lyrics' && line.kind !== 'bars') return '';
  return line.segments.map((s) => `${s.chord ?? ''} ${s.text}`).join(' ').replace(/\s+/g, ' ').trim();
}

function SheetView({
  sheet,
  activeLine,
  activeSegment,
  loopLine,
  onLine,
}: {
  sheet: ChordSheet;
  activeLine: number;
  activeSegment: number;
  loopLine: number;
  onLine?: (line: number) => void;
}) {
  const out: ReactNode[] = [];
  sheet.lines.forEach((line, i) => {
    switch (line.kind) {
      case 'section':
        out.push(
          <div key={i} className="cp-sec">
            {line.label}
          </div>,
        );
        return;
      case 'comment':
        out.push(
          <div key={i} className="cp-comment">
            {line.text}
          </div>,
        );
        return;
      case 'blank':
        out.push(<div key={i} className="cp-blank" />);
        return;
      case 'beats':
        out.push(
          <div key={i} className="cp-beats-mark">
            以下每個和弦 {line.beats} 拍
          </div>,
        );
        return;
      case 'lyrics':
      case 'bars': {
        const hasChord = line.segments.some((s) => s.chord !== undefined && !s.invalid);
        const cls = `cp-line cp-${line.kind}${i === activeLine ? ' is-now' : ''}${i === loopLine ? ' is-loop' : ''}`;
        const body =
          line.kind === 'lyrics' ? (
            line.segments.map((s, k) => (
              <span key={k} className="cp-seg">
                <span className={`cp-chord${s.invalid ? ' is-invalid' : ''}${i === activeLine && k === activeSegment ? ' is-now' : ''}`}>
                  {s.chord ?? ' '}
                </span>
                <span className="cp-lyric">{s.text || ' '}</span>
              </span>
            ))
          ) : (
            <BarsLine segments={line.segments} active={i === activeLine ? activeSegment : -1} />
          );
        out.push(
          hasChord && onLine ? (
            <button key={i} type="button" data-line={i} className={cls} onClick={() => onLine(i)} title="從這一行開始">
              {body}
            </button>
          ) : (
            <div key={i} data-line={i} className={cls} aria-label={lineText(line) || undefined}>
              {body}
            </div>
          ),
        );
        return;
      }
      default:
        return;
    }
  });
  return <div className="cp-sheet-inner">{out}</div>;
}

function BarsLine({ segments, active }: { segments: Segment[]; active: number }) {
  const bars: { k: number; chord?: string; invalid?: boolean }[][] = [];
  segments.forEach((s, k) => {
    const b = s.bar ?? 0;
    while (bars.length <= b) bars.push([]);
    if (s.chord !== undefined) bars[b].push({ k, chord: s.chord, invalid: s.invalid });
  });
  return (
    <span className="cp-barline">
      <span className="cp-bar-sep">|</span>
      {bars.map((bar, b) => (
        <span key={b} className="cp-bar">
          {bar.length ? (
            bar.map((c) => (
              <span key={c.k} className={`cp-chord${c.invalid ? ' is-invalid' : ''}${c.k === active ? ' is-now' : ''}`}>
                {c.chord}
              </span>
            ))
          ) : (
            <span className="cp-chord is-hold">%</span>
          )}
          <span className="cp-bar-sep">|</span>
        </span>
      ))}
    </span>
  );
}

/** 播放中讓螢幕不要自動變暗（Screen Wake Lock）；不支援就算了 */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const nav = navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } };
    if (!nav.wakeLock) return;
    let lock: { release(): Promise<void> } | null = null;
    let live = true;
    const acquire = () => {
      if (document.visibilityState !== 'visible') return;
      nav.wakeLock!
        .request('screen')
        .then((l) => {
          if (live) lock = l;
          else l.release().catch(() => {});
        })
        .catch(() => {});
    };
    acquire();
    // 切到別的分頁會自動放掉，回來再要一次
    const onVis = () => document.visibilityState === 'visible' && acquire();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', onVis);
      lock?.release().catch(() => {});
    };
  }, [active]);
}

/** 滿版：先用 CSS 蓋滿視窗（iPhone 沒有全螢幕 API），瀏覽器支援時再進全螢幕 */
function useFullView(ref: RefObject<HTMLDivElement | null>): [boolean, (v: boolean) => void] {
  const [full, setFullState] = useState(false);
  const set = useCallback(
    (v: boolean) => {
      setFullState(v);
      const el = ref.current;
      try {
        if (v && el?.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().catch(() => {});
        if (!v && document.fullscreenElement) document.exitFullscreen().catch(() => {});
      } catch {}
    },
    [ref],
  );
  useEffect(() => {
    // 用瀏覽器的方式（Esc、返回手勢）離開全螢幕時，滿版也一起關
    const onFs = () => {
      if (!document.fullscreenElement) setFullState(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setFullState(false);
    document.addEventListener('fullscreenchange', onFs);
    addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      removeEventListener('keydown', onKey);
    };
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('cp-full-open', full);
    return () => document.documentElement.classList.remove('cp-full-open');
  }, [full]);
  return [full, set];
}
