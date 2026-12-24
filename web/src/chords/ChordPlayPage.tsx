import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { blockBeats, parseChordSheet, type ChordSheet } from '@arpeglow/midi-core/chordSheet';
import { chordShape, type ShapeInstrument } from '@arpeglow/midi-core/chordShapes';
import { Link } from '../router';
import { setInstrument, useInstrument } from '../instrumentMode';
import { EscHint, useEscape } from '../escape';
import {
  blockBeatChoices,
  blockBeatsHint,
  capoChoices,
  clampTempo,
  countInBeats,
  currentEventIndex,
  DEFAULT_TEMPO,
  fretsWithCapo,
  lineLoop,
  MAX_TEMPO,
  MIN_TEMPO,
  prepareSheet,
  rebeatBlock,
  rebeatChord,
  sheetCapo,
  soundingKey,
  strumArrows,
  strumPattern,
  strumPatterns,
  transposeText,
  type Loop,
  type Phase,
  type Rebeat,
} from '@arpeglow/midi-core/playAlong';
import { PlayEngine } from './playEngine';
import type { StrumSong } from '@arpeglow/midi-core/strummer';
import { useStringOpen } from '../ukuleleStrings';
import { recordOpen } from '../history/record';
import { loadPracticeLog, logPractice } from '../practiceLog';
import { changeFromSearch } from '../practiceSpot';
import { resolveSource, sourceFromSearch, type PlayableSource, type ResolveResult } from './playSource';
import { sheetStore } from './sheetStore';
import { ListenSettings, ListenTally } from './ListenPanel';
import { usePracticeListen } from './practiceListen';
import { useListenProbe } from './useListenProbe';
import { openPrepareCard, PrepareCard, PrepareStatus } from '../prepare/PrepareCard';
import { usePrepare, usePrepareTest, type PrepareProbe } from '../prepare/usePrepare';
import { onTimePct } from './listenTiming';
import { notifyPracticeChange, practiceStore, sourceKey } from './practiceRecords';
import { PracticeHistory } from './PracticeHistory';
import { BigStage, type StageProps } from './BigStage';
import { FrameBus } from './frameBus';
import { FullStage } from './FullStage';
import { Icon, VerdictMark } from './marks';
import { Neck, neckHeight } from './Neck';
import { PlayDialog } from './PlayDialog';
import { verdictByEvent, weakestChange, type RunReview } from './runReview';
import { BarLine, LyricLine } from './ScoreLine';
import { SheetView } from './SheetView';
import { withMessages } from '../i18n';
import { useSongPicker } from '../components/useSongPicker';
import { barAt, displayBeat, scoreLineHeight, wholeBars } from './stageFit';
import { loadWebSettings, saveWebSettings, type StageView, type WebPlaySettings } from './stageView';
import './chordPlay.css';

const loadSongPicker = withMessages(() => import('./ChordSongPicker').then((m) => ({ default: m.ChordSongPicker })));
const ChordSongPicker = lazy(loadSongPicker);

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

/** ?listen=1：一打開就是試聽模式（不存起來，切回練習就照平常的設定） */
function listenFromSearch(search: string): boolean {
  return new URLSearchParams(search).get('listen') === '1';
}

/** 入門課程練完的結果；打開課程才下載 */
type LessonResultView = typeof import('../course/LessonRun').ChordLessonResult | undefined;

/** /chords/play：和弦跟彈 */
export default function ChordPlayPage() {
  const search = useSearch();
  const ref = useMemo(() => sourceFromSearch(search), [search]);
  const [result, setResult] = useState<ResolveResult | null>(null);
  const lessonView = useRef<LessonResultView>(undefined);
  /** 剛從「換一首」選單換過來：焦點放到新曲子的曲名 */
  const switched = useRef(false);
  const onSwitch = useCallback(() => {
    switched.current = true;
  }, []);
  useEffect(() => {
    if (!switched.current || !result) return;
    switched.current = false;
    document.querySelector<HTMLElement>('.cp-title')?.focus({ preventScroll: true });
  }, [result]);

  useEffect(() => {
    let live = true;
    setResult(null);
    resolveSource(ref).then(async (r) => {
      // 入門課程：成績那一塊先載好，彈完才不用等（也不會因為斷線顯示不出來）
      if (r.status === 'ok' && r.source.lesson) {
        const view = await import('../course/LessonRun').catch(() => null);
        if (view) lessonView.current = view.ChordLessonResult;
        else r = { status: 'offline' };
      }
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

  if (!result) return <div className="cp-root"><div className="cp-desk" aria-hidden="true" /><div className="empty">載入和弦譜…</div></div>;
  if (result.status === 'ok')
    return <Player key={`${result.source.kind}:${result.source.id}`} source={result.source} LessonResult={lessonView.current} initialListen={listenFromSearch(search)} initialChange={changeFromSearch(search)} onSwitch={onSwitch} />;
  return <PlayMessage result={result} />;
}

function PlayMessage({ result }: { result: Exclude<ResolveResult, { status: 'ok' }> }) {
  const [title, body] =
    result.status === 'unknownDemo'
      ? ['找不到這首示範曲', `網址裡的示範曲「${result.id}」不存在，可能是連結打錯了。`]
      : result.status === 'offline'
        ? ['這一課下載不了', '請檢查網路，再重新整理頁面。']
      : result.status === 'missing'
        ? ['找不到這份和弦譜', '這台裝置上沒有這份和弦譜。和弦譜只存在當初貼上它的瀏覽器裡，可能已經刪掉，或是在別的裝置上。']
        : result.status === 'unavailable'
          ? ['這個瀏覽器讀不到存下的和弦譜', '可能是無痕 / 隱私模式，或瀏覽器關掉了網站資料儲存。示範曲還是可以彈。']
          : ['還沒選要彈哪一首', '從和弦譜清單挑一首，或先彈示範曲〈小星星〉。'];
  return (
    <div className="cp-root">
      <div className="cp-desk" aria-hidden="true" />
      <section className="cp-paper cp-message" data-testid="cp-message">
        <h1>{title}</h1>
        <p>{body}</p>
        <div className="cp-message-actions">
          <Link to="/chords" className="cp-act is-main">
            回和弦譜清單
          </Link>
          <Link to="/chords/play?demo=twinkle" className="cp-act">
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

function Player({ source, LessonResult, initialListen, initialChange, onSwitch }: { source: PlayableSource; LessonResult: LessonResultView; initialListen: boolean; /** 從「今天練什麼」連過來：先循環換到第幾個和弦 */ initialChange: number | null; /** 從「換一首」選單換到別首 */ onSwitch: () => void }) {
  const { profile } = useInstrument();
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

  const [settings, setSettings] = useState<WebPlaySettings>(loadWebSettings);
  /** 入門課程：先用這一課建議的刷法；使用者自己選了刷法就照選的 */
  const [lessonStrum, setLessonStrum] = useState(source.lesson?.strum);
  const updateSettings = (patch: Partial<WebPlaySettings>) => {
    if (patch.patterns) setLessonStrum(undefined);
    setSettings((s) => {
      const next = { ...s, ...patch };
      saveWebSettings(next);
      return next;
    });
  };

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
  const patternId = lessonStrum ?? settings.patterns[sigKey];
  // 同一個物件才不會每次重畫都讓和弦聲重排
  const pattern = useMemo(() => strumPattern(patternId, beatsPerBar, den), [patternId, beatsPerBar, den]);
  const choices = useMemo(() => capoChoices(base, transpose, settings.simplify, instrument), [base, transpose, settings.simplify, instrument]);
  const key = soundingKey(base, transpose);

  const [playing, setPlaying] = useState(false);
  const [finished, setFinished] = useState(false);
  /** 練習畫面（蓋滿視窗的那一層）開著；暫停時還在，按「離開」或彈完才回到譜 */
  const [stageOpen, setStageOpen] = useState(false);
  const [dialog, setDialog] = useState<'settings' | 'mic' | null>(null);
  /** 剛彈完、有開麥克風的那一輪：結果直接標在譜上 */
  const [review, setReview] = useState<RunReview | null>(null);
  /** 開了麥克風卻沒有結果可看的原因 */
  const [runNote, setRunNote] = useState<string | null>(null);
  /** 入門課程：剛彈完的這一輪算不算完成這一課 */
  const [lessonRun, setLessonRun] = useState<{ mic: boolean; events: number; results: RunReview['results'] } | null>(null);
  const bus = useRef<FrameBus>(null);
  bus.current ??= new FrameBus();
  const [display, setDisplay] = useState<Display>({ beat: 0, countIn: null });
  const [loop, setLoopState] = useState<Loop | null>(null);
  const engineRef = useRef<PlayEngine | null>(null);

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
  // 藍邊、播放線、拍子由 bus 每一畫面直接移動；React 只在換拍、換和弦、預備拍變了才更新
  const quantise = useCallback((beat: number) => displayBeat(eventsRef.current, currentEventIndex(eventsRef.current, beat), beat), []);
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
      bus.current!.emit({ beat: phase.kind === 'play' ? phase.beat : runFrom.current, countIn: phase.kind === 'countIn' ? phase.left : null, moving: true });
      const next: Display =
        phase.kind === 'countIn'
          ? { beat: 0, countIn: phase.left }
          : { beat: phase.kind === 'play' ? quantise(phase.beat) : 0, countIn: null };
      setDisplay((d) => {
        if (next.countIn !== null) return d.countIn === next.countIn ? d : { beat: d.beat, countIn: next.countIn };
        return d.beat === next.beat && d.countIn === null ? d : next;
      });
    },
    [quantise],
  );
  const onEnd = useCallback(() => {
    setPlaying(false);
    setFinished(true);
    setStageOpen(false);
    setDialog(null);
    setDisplay({ beat: 0, countIn: null });
    recordPracticeRef.current();
    sessionEndRef.current(true);
  }, []);
  const recordPracticeRef = useRef<() => void>(() => {});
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

  // 練習紀錄：一次練習從按播放開始，暫停再繼續算同一次；彈完、換到試聽、離開頁面時存起來
  const session = useRef<{ startedAt: number; playedMs: number; since: number | null } | null>(null);
  const tempoRef = useRef(tempo);
  tempoRef.current = tempo;
  const sessionPause = () => {
    const s = session.current;
    if (s && s.since !== null) {
      const ms = performance.now() - s.since;
      s.playedMs += ms;
      logPractice((l) => l.recordPractice(instrument, { sec: ms / 1000 }));
      s.since = null;
    }
  };
  recordPracticeRef.current = () => {
    if (session.current) logPractice((l) => l.recordPractice(instrument, { runs: 1 }));
  };
  /** 這一輪的弱點，給「今天練什麼」用（只在這台裝置）。和弦名稱用重新打開這首時會看到的那一份（還沒移調） */
  const saveWeakSpots = (run: RunReview) => {
    const chords = prepareSheet(base, { transpose: 0, capo: sheetCapo(base), simplify: settings.simplify }).timeline.events.map((e) => e.chord);
    const key = sourceKey(source.kind === 'sheet' ? { sheetId: source.id } : { demoId: source.id });
    logPractice((l) => l.saveChordSpots(instrument, key, chords, run.results));
  };
  const sessionEnd = (toEnd = false) => {
    sessionPause();
    const s = session.current;
    session.current = null;
    // 先問這一輪有沒有開過麥克風（takeRun 會把它重設成「現在開著沒有」）
    const mic = listener.usedMic();
    const run = listener.takeRun();
    const t = run.tally;
    if (!s) return;
    const heard = t.onTime + t.early + t.late > 0;
    if (mic && heard) saveWeakSpots(run);
    setReview(mic && heard ? run : null);
    setRunNote(!mic || heard ? null : listener.calibration ? '這一輪沒有聽到你刷弦，所以沒有判定。靠近麥克風一點再試一次。' : '還沒校準延遲，所以這一輪沒有判定。');
    // 換和弦有幾個、判到幾個（results）決定是不是整首；用別的樂器彈的不記進課程
    if (toEnd && source.lesson?.instrument === instrument) setLessonRun({ mic, events: events.length, results: run.results });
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
  sessionEndRef.current = sessionEnd;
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

  /** listen：用哪個模式播（剛切換模式時 state 還沒更新，由呼叫的人直接給） */
  const countInFor = (listen: boolean) => (!listen && settings.countIn ? countInBeats(beatsPerBar) : 0);
  const play = async (listen = listening, over: { loop?: Loop } = {}) => {
    if (!events.length) return;
    const loopNow = over.loop ?? loop;
    setFinished(false);
    setReview(null);
    setRunNote(null);
    setLessonRun(null);
    setDialog(null);
    setStageOpen(true);
    let start = finished ? 0 : Math.max(0, Math.floor(engine.position() + 1e-6));
    if (start >= totalBeats) start = 0;
    if (loopNow && (start < loopNow.start || start >= loopNow.end)) start = loopNow.start;
    const countIn = countInFor(listen);
    setPlaying(true);
    setDisplay({ beat: start, countIn: countIn ? countIn : null });
    if (!listen) {
      session.current ??= { startedAt: Date.now(), playedMs: 0, since: null };
      session.current.since = performance.now();
      void loadPracticeLog();
    }
    beginRun(start, countIn);
    bus.current!.emit({ beat: start, countIn: countIn || null, moving: true });
    await engine.play(start, countIn);
  };
  playRef.current = () => void play();
  /** 從頭（或重複段落的開頭）再來一次 */
  const again = () => {
    engine.seek(loop ? loop.start : 0);
    void play();
  };
  /** 只練結果圈起來的那個轉換：前一個和弦加上沒對上的那個，補滿整小節重複 */
  const setWeakLoop = (index: number) => {
    const e = events[index];
    const from = events[index - 1] ?? e;
    const l = wholeBars(from.startBeat, e.startBeat + e.beats, beatsPerBar, totalBeats, e.line);
    setLoop(l);
    engine.seek(l.start);
    return l;
  };
  // 從「今天練什麼」連過來：循環先設好，等使用者按開始
  useEffect(() => {
    if (initialChange === null || !events[initialChange]) return;
    setDisplay({ beat: setWeakLoop(initialChange).start, countIn: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const loopWeak = (index: number) => {
    const l = setWeakLoop(index);
    void play(false, { loop: l });
  };
  /** 離開練習畫面：回到譜。有判定的這一輪就到這裡，直接看結果；沒有的話位置留著，可以接著練 */
  const leave = () => {
    if (engine.playing || playing) pause();
    const t = listener.tally;
    if (!listening && t.onTime + t.early + t.late > 0) sessionEnd();
    setDialog(null);
    setStageOpen(false);
  };
  const slowDown = () => {
    const next = clampTempo(tempo - TEMPO_STEP);
    if (next === tempo) return;
    pendingReplay.current = true;
    engine.seek(loop ? loop.start : 0);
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
    setDisplay({ beat: quantise(pos), countIn: null });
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
    setReview(null);
    setRunNote(null);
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
    setReview(null);
    setRunNote(null);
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
      if (t?.closest('button, input, select, textarea, summary, a, [contenteditable="true"]') || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      toggleRef.current();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  useWakeLock(playing);
  const rootRef = useRef<HTMLDivElement>(null);
  const [full, setFull] = useFullView(rootRef);
  useStageLock(stageOpen);
  useEscape(stageOpen, leave);
  useEffect(() => {
    if (!stageOpen) return;
    // 焦點跟著進練習畫面（剛按的「開始」已經不在了）
    rootRef.current?.querySelector<HTMLElement>('.cp-stage')?.focus({ preventScroll: true });
    return () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, [stageOpen]);

  // 結果從頭看起（練習前可能捲到譜的中間）；放在 useStageLock 還原捲動之後
  useLayoutEffect(() => {
    if (review && !stageOpen) scrollTo(0, 0);
  }, [review, stageOpen]);

  // 停著的時候（暫停、跳拍、剛打開）照目前的位置擺好；播放中由每一畫面更新
  useLayoutEffect(() => {
    if (!playing) bus.current!.emit({ beat: Math.max(0, engine.position()), countIn: null, moving: false });
  }, [display, playing, engine]);

  const curIndex = currentEventIndex(events, Math.max(0, display.beat));
  const cur = curIndex >= 0 ? events[curIndex] : null;
  const counting = display.countIn !== null;
  const countInTotal = countInFor(listening);
  const easy = settings.simplify;

  const loopLine = cur ? cur.line : -1;

  // 這一段每個和弦幾拍：譜通常沒寫長度，預設一個和弦一小節；主歌常常是兩拍換一個，讓使用者一段一段改
  const beatsLine = cur ? cur.line : (events[0]?.line ?? -1);
  const curBlockBeats = beatsLine >= 0 ? blockBeats(base, beatsLine) : null;
  const beatChoices = useMemo(() => blockBeatChoices(beatsPerBar, curBlockBeats), [beatsPerBar, curBlockBeats]);
  const [beatsError, setBeatsError] = useState<string | null>(null);
  const changeBlockBeats = (n: number) => {
    if (source.kind !== 'sheet' || beatsLine < 0) return;
    // 拍數變了，後面的和弦都會移位：回到這一行的開頭（rebeatBlock 算好新的原文跟要跳的拍）
    applyRebeat(rebeatBlock(text, beatsLine, n));
  };
  // 這一行的每個和弦各幾拍：同一行裡長短不一樣（副歌常見）時，一個一個改
  const lineChords = curBlockBeats === null ? [] : events.filter((e) => e.line === beatsLine);
  const changeChordBeats = (segment: number, n: number) => {
    if (source.kind === 'sheet') applyRebeat(rebeatChord(text, beatsLine, segment, n));
  };
  const applyRebeat = (r: Rebeat | null) => {
    if (!r || source.kind !== 'sheet') return;
    const next = r.text;
    if (engine.playing || playing) pause();
    if (loop) setLoop(null);
    setReview(null);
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
    ? (runNote ?? '彈完了！再來一次，或換一首。')
    : counting
      ? `預備…${display.countIn}`
      : playing
        ? listening
          ? '試聽中'
          : '播放中'
        : display.beat > 0
          ? '已暫停'
          : listening
            ? '按開始（或空白鍵）試聽。'
            : '按開始（或空白鍵），先數預備拍再彈；只想聽聽看就按「試聽」。';

  const bars = Math.max(1, Math.ceil(totalBeats / beatsPerBar - 1e-6));
  const bar = Math.min(bars, barAt(display.beat, beatsPerBar) + 1);
  const view3: 'stage' | 'result' | 'song' = stageOpen ? 'stage' : review ? 'result' : 'song';
  const stageView = settings.stageView[instrument];
  const setStageView = (v: StageView) => updateSettings({ stageView: { ...settings.stageView, [instrument]: v } });
  /** 整首用到的和弦（不重複，照出現順序） */
  const used = useMemo(() => [...new Set(events.map((e) => e.chord))], [events]);
  const verdicts = useMemo(() => (review ? verdictByEvent(review.results) : undefined), [review]);
  const weak = useMemo(() => (review ? weakestChange(events, review.results) : null), [review, events]);
  const goLine = useRef<(line: number) => void>(() => {});
  goLine.current = (line) => {
    const first = events.find((e) => e.line === line);
    if (first) seekTo(first.startBeat);
  };
  const onLine = useCallback((line: number) => goLine.current(line), []);

  const modeSwitch = (
    <div className="cp-seg-group" role="radiogroup" aria-label="練習或試聽">
      <button type="button" role="radio" aria-checked={!listening} onClick={() => chooseMode(false)}>
        練習
      </button>
      <button type="button" role="radio" aria-checked={listening} onClick={() => chooseMode(true)} data-testid="cp-listen">
        <Icon name="ear" />
        試聽
      </button>
    </div>
  );
  const tempoStepper = (
    <div className="cp-tempo" role="group" aria-label="速度">
      <button type="button" aria-label="慢一點" onClick={() => setTempo((t) => clampTempo(t - TEMPO_STEP))} disabled={tempo <= MIN_TEMPO}>
        −
      </button>
      <output data-testid="cp-tempo">
        {tempo}
        <small> BPM</small>
      </output>
      <button type="button" aria-label="快一點" onClick={() => setTempo((t) => clampTempo(t + TEMPO_STEP))} disabled={tempo >= MAX_TEMPO}>
        +
      </button>
    </div>
  );
  const settingsButton = (
    <button type="button" className="cp-bar-btn cp-bar-settings" onClick={() => setDialog('settings')} aria-label="設定" data-testid="cp-settings-open">
      <Icon name="settings" />
      <span className="cp-wide">設定</span>
    </button>
  );
  const loopFrom = loop ? barAt(loop.start, beatsPerBar) + 1 : 0;
  const loopTo = loop ? Math.max(loopFrom, Math.ceil(loop.end / beatsPerBar - 1e-6)) : 0;
  const loopText = loop ? `重複第 ${loopFrom === loopTo ? loopFrom : `${loopFrom}–${loopTo}`} 小節` : '';

  const settingsPanel = (
    <div className="cp-settings" data-testid="cp-settings">
      <div className="cp-settings-row">
        {stageOpen && modeSwitch}
        {tempoStepper}
      </div>
      <div className="cp-settings-row">
        <button type="button" className="cp-act" onClick={restart} aria-label={loop ? '回到這段開頭' : '從頭開始'}>
          <Icon name="start" />
          {loop ? '回到這段開頭' : '從頭開始'}
        </button>
        <button type="button" className="cp-act" onClick={toggleLoop} aria-pressed={!!loop} disabled={!loop && loopLine < 0} aria-label="重複這一行">
          <Icon name="loop" />
          {loop ? loopText : '重複這一行'}
        </button>
        {stageOpen && typeof document !== 'undefined' && document.fullscreenEnabled && (
          <button type="button" className="cp-act" onClick={() => setFull(!full)} aria-pressed={full}>
            <Icon name="full" />
            滿版
          </button>
        )}
      </div>
      <label className="cp-field">
        <span className="cp-field-label">刷法</span>
        <select
          className="cp-select"
          value={pattern.id}
          onChange={(e) => updateSettings({ patterns: { ...settings.patterns, [sigKey]: e.target.value } })}
        >
          {patterns.map((pt) => (
            <option key={pt.id} value={pt.id}>
              {pt.label}　{strumArrows(pt)}
            </option>
          ))}
        </select>
      </label>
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
          <button type="button" aria-label="降半音" onClick={() => setTranspose((t) => Math.max(-11, t - 1))}>
            −
          </button>
          <output data-testid="cp-transpose">
            {transposeText(transpose)}
            {key ? <small>{key} 調</small> : null}
          </output>
          <button type="button" aria-label="升半音" onClick={() => setTranspose((t) => Math.min(11, t + 1))}>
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
      {source.kind === 'sheet' && lineChords.length > 0 && (
        <div className="cp-field" role="group" aria-labelledby="cp-line-beats-label" data-testid="cp-line-beats">
          <span className="cp-field-label" id="cp-line-beats-label">這一行各別的和弦</span>
          <div className="cp-line-beats">
            {lineChords.map((e, i) => (
              <label key={e.segment}>
                <span>{e.chord}</span>
                <select
                  className="cp-select"
                  aria-label={`第 ${i + 1} 個和弦 ${e.chord} 幾拍`}
                  value={e.beats}
                  onChange={(ev) => changeChordBeats(e.segment, Number(ev.target.value))}
                >
                  {blockBeatChoices(beatsPerBar, e.beats).map((n) => (
                    <option key={n} value={n}>
                      {n} 拍
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <small>同一行有的和弦比較短時改這裡，例如兩個和弦合成一小節就各選 {beatsPerBar / 2} 拍</small>
        </div>
      )}
      <div className="cp-field">
        <span className="cp-field-label" id="cp-inst-label">和弦圖</span>
        <div className="cp-seg-group" role="radiogroup" aria-labelledby="cp-inst-label">
          {(['guitar', 'ukulele'] as const).map((i) => (
            <button key={i} type="button" role="radio" aria-checked={instrument === i} onClick={() => chooseInstrument(i)}>
              {INSTRUMENT_LABEL[i]}
            </button>
          ))}
        </div>
      </div>
      {source.kind === 'sheet' && (
        <p className="cp-settings-link">
          <Link to={`/chords/edit?id=${encodeURIComponent(source.id)}`}>編輯這份和弦譜</Link>
        </p>
      )}
    </div>
  );

  // 開始前準備（試聽不用麥克風，不顯示）
  const prepareStatus = !listening && (
    <PrepareStatus
      prep={prep}
      probe={probe}
      extra={
        listener.status === 'on' && !listener.calibration && prep.view !== 'full' ? (
          // 還沒校準就不會判斷準 / 早 / 晚：提醒一下，點了打開準備卡（不清掉這次的檢查結果）
          <button type="button" className="pc-chip" onClick={() => openPrepareCard(prep)} data-testid="cp-calib-reminder">
            還沒校準延遲
          </button>
        ) : null
      }
    />
  );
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
  // 練習中按麥克風：先停下來，整張準備卡打開（測試、校準、判斷標準都在裡面）；收起準備卡就關掉面板
  const openMic = () => {
    if (engine.playing || playing) pause();
    prep.setExpanded(true);
    setDialog('mic');
  };
  const closeDialog = () => {
    if (dialog === 'mic') prep.setExpanded(false);
    setDialog(null);
  };
  const micCardOpen = dialog === 'mic' && prep.view === 'full';
  const micCardWas = useRef(false);
  useEffect(() => {
    if (micCardWas.current && !micCardOpen && dialog === 'mic') setDialog(null);
    micCardWas.current = micCardOpen;
  }, [micCardOpen, dialog]);
  const micText =
    listener.status === 'on'
      ? !listener.calibration
        ? '還沒校準'
        : prep.visit === 'out'
          ? '音不準'
          : listener.heard
            ? '聽得到'
            : '聽著'
      : listener.status === 'starting'
        ? '開啟中'
        : prep.watchOnly
          ? '只看不判定'
          : '麥克風關著';

  /** 「換一首」選單：正在播就先停 */
  const picker = useSongPicker(() => rootRef.current?.querySelector<HTMLElement>('.cp-title'));
  // 頁面出來之後先在背景下載，按「換一首」時已經在了（離線時也是）；打開過就留著，關閉由它自己處理
  useEffect(() => void loadSongPicker().catch(() => {}), []);
  const pickerUsed = useRef(false);
  if (picker.open) pickerUsed.current = true;
  const openPicker = (e: MouseEvent<HTMLElement>) => {
    if (engine.playing || playing) pause();
    picker.show(e);
  };

  const stageProps: StageProps = {
    bus: bus.current,
    instrument,
    sheet: view.sheet,
    events,
    index: curIndex,
    beat: display.beat,
    countIn: display.countIn,
    countInTotal,
    beatsPerBar,
    pattern,
    loop,
    easy,
    verdict: listener.status === 'on' ? listener.last : null,
  };
  const Line = instrument === 'guitar' ? BarLine : LyricLine;

  const head = (
    <header className="cp-head">
      <div className="cp-head-nav">
        <Link to="/chords" className="cp-back">
          ← 和弦譜
        </Link>
        <button type="button" className="cp-act cp-change" onClick={openPicker} aria-haspopup="dialog" data-testid="change-song">
          換一首
        </button>
      </div>
      <h1 className="cp-title" tabIndex={-1}>
        {source.title || '未命名的和弦譜'}
      </h1>
      <p className="cp-sub">
        {source.lesson ? '入門課程・' : source.kind === 'demo' ? '示範曲・' : ''}
        {key ? `${key} 調・` : ''}
        {beatsPerBar}/{den} 拍・{INSTRUMENT_LABEL[instrument]}
        {capo ? `・移調夾第 ${capo} 格${capoChoice?.shapeKey ? `（按 ${capoChoice.shapeKey} 調）` : ''}` : ''}
      </p>
      {source.kind === 'sheet' && (
        <Link to={`/chords/edit?id=${encodeURIComponent(source.id)}`} className="cp-edit" aria-label="編輯和弦譜">
          編輯
        </Link>
      )}
      {source.lesson && <p className="cp-hint">{source.lesson.teaches}</p>}
    </header>
  );
  const lessonResult = finished && source.lesson && lessonRun && LessonResult && <LessonResult lesson={source.lesson} run={lessonRun} />;
  const actions = (
    <>
      <button type="button" className="cp-go" onClick={again} data-testid="cp-again">
        <Icon name="play" />
        再練一次
      </button>
      <button type="button" className="cp-bar-btn" onClick={slowDown} disabled={tempo <= MIN_TEMPO} aria-label={`放慢再練（${clampTempo(tempo - TEMPO_STEP)} BPM）`} data-testid="cp-slower">
        <Icon name="slow" />
        放慢再練
        <span className="cp-wide">（{clampTempo(tempo - TEMPO_STEP)} BPM）</span>
      </button>
    </>
  );

  return (
    <div
      className="cp-root cp"
      ref={rootRef}
      onClickCapture={(e) => {
        // 用滑鼠或手指點過的按鈕不要留著焦點，空白鍵才會是播放 / 暫停；用鍵盤操作時（detail = 0）照常
        if (e.detail > 0) (e.target as HTMLElement).closest('button')?.blur();
        // 手機的 pointerdown 不算「使用者點過」，要在 click 裡叫醒音訊
        prime();
      }}
      data-testid="chord-play"
      data-score-inst={instrument}
      data-view={view3}
      data-stage={stageView}
      data-mode={listening ? 'listen' : 'practice'}
      data-mic={listener.status}
      data-playing={playing ? 'true' : 'false'}
      data-event={curIndex}
      data-beat={counting ? '' : String(display.beat)}
      data-countin={counting ? String(display.countIn) : ''}
    >
      <div className="cp-desk" aria-hidden="true" />
      {!events.length ? (
        <section className="cp-paper cp-message" data-testid="cp-empty">
          {head}
          <h2>這份和弦譜裡沒有可以跟彈的和弦</h2>
          <p>
            和弦要寫在方括號裡，例如 <code>[C]一閃一閃[F]亮晶晶</code>，或寫成小節 <code>| C | F G |</code>。
          </p>
          <div className="cp-message-actions">
            {source.kind === 'sheet' && (
              <Link to={`/chords/edit?id=${encodeURIComponent(source.id)}`} className="cp-act is-main">
                編輯這份和弦譜
              </Link>
            )}
            <Link to="/chords" className="cp-act">
              回和弦譜清單
            </Link>
          </div>
          {base.lines.length > 0 && <SheetView sheet={view.sheet} events={events} activeLine={-1} activeSegment={-1} />}
        </section>
      ) : view3 === 'stage' ? (
        <section className="cp-stage" aria-label="練習畫面" tabIndex={-1} data-testid="cp-stage">
          {stageView === 'big' ? (
            <StageBody
              caption={
                <p className="cp-cap">
                  <b>{source.title || '未命名的和弦譜'}</b>
                  {loop && <span className="cp-loop-tag">{loopText}</span>}
                  <span className="cp-cap-end">
                    {listening ? (
                      <span data-testid="cp-listen-note">
                        <b>試聽中</b>：只會彈出和弦伴奏，沒有旋律
                      </span>
                    ) : (
                      <ListenTally listen={listener} />
                    )}
                  </span>
                </p>
              }
              line={<Line {...stageProps} totalBeats={totalBeats} />}
            >
              <BigStage key={instrument} {...stageProps} />
            </StageBody>
          ) : (
            <FullStage {...stageProps} title={source.title || '未命名的和弦譜'} onLine={onLine} />
          )}
          <p className="sr-only" role="status" data-testid="cp-status">
            {status}
          </p>
          <div className="cp-bar is-play" data-testid="cp-bar">
            <button type="button" className="cp-bar-btn cp-leave" onClick={leave} aria-label="離開" title="離開練習（Esc）" aria-keyshortcuts="Escape" data-testid="cp-leave">
              <Icon name="close" />
              <span className="cp-wide">離開</span>
              <EscHint />
            </button>
            <button type="button" className="cp-go is-round" onClick={toggle} aria-label={playing ? '暫停' : '播放'} data-testid="cp-play">
              <Icon name={playing ? 'pause' : 'play'} />
            </button>
            {!listening && (
              <button type="button" className="cp-bar-btn cp-mic" onClick={openMic} aria-label={`麥克風：${micText}`} data-testid="cp-mic">
                <Icon name="mic" />
                <i className={listener.status === 'on' ? 'is-live' : ''} aria-hidden="true" />
                <span className="cp-mic-text">{micText}</span>
              </button>
            )}
            <div className="cp-pos">
              <output>
                第 {bar} 小節，共 {bars}
              </output>
              <input
                type="range"
                min={0}
                max={Math.max(1, Math.ceil(totalBeats) - 1)}
                step={1}
                value={Math.floor(display.beat)}
                onChange={(e) => seekTo(Number(e.target.value))}
                // 拖完不要留著焦點，空白鍵才會是播放 / 暫停；用鍵盤移過去的照常
                onPointerUp={(e) => e.currentTarget.blur()}
                aria-label="位置"
                aria-valuetext={`第 ${bar} 小節，共 ${bars} 小節`}
                data-testid="cp-seek"
              />
            </div>
            <div className="cp-seg-group cp-view" role="group" aria-label="畫面">
              {(['big', 'full'] as const).map((v) => (
                <button key={v} type="button" aria-pressed={stageView === v} onClick={() => setStageView(v)} data-testid={`cp-view-${v}`}>
                  {v === 'big' ? '大字' : '整頁譜'}
                </button>
              ))}
            </div>
            {tempoStepper}
            {settingsButton}
            {/* 暫停才出現；浮在控制列上緣，練習台和控制列都不動 */}
            {!playing && (
              <button type="button" className="cp-stage-change" onClick={openPicker} aria-haspopup="dialog" data-testid="cp-stage-change">
                換一首
              </button>
            )}
          </div>
        </section>
      ) : view3 === 'result' && review ? (
        <>
          <section className="cp-paper cp-result" aria-label="這一輪的結果" data-testid="cp-after">
            {head}
            <div className="cp-result-side">
              {lessonResult}
              <p className="cp-counts" data-testid="cp-last-run">
                {(['onTime', 'early', 'late', 'missed'] as const).map((v) => (
                  <span key={v} data-count={v}>
                    <VerdictMark verdict={v} />
                    <b>{review.tally[v]}</b>
                  </span>
                ))}
              </p>
              {weak ? (
                <>
                  <p className="cp-advice" data-testid="cp-advice">
                    {weak.from} 換 {weak.to}，{weak.total} 次裡有 {weak.bad} 次沒對上
                    {`（${[weak.early && `早 ${weak.early}`, weak.late && `晚 ${weak.late}`, weak.missed && `漏掉 ${weak.missed}`].filter(Boolean).join('、')}）`}。
                    {instrument === 'guitar' ? '單獨練這個轉換。' : '慢慢唱這一句，再練一次。'}
                  </p>
                  <div className="cp-shapes">
                    {[weak.from, weak.to].map((c) => (
                      <Shape key={c} chord={c} instrument={instrument} easy={easy} />
                    ))}
                  </div>
                </>
              ) : (
                <p className="cp-allgood">
                  {review.tally.early + review.tally.late + review.tally.missed === 0 ? '每個和弦都準時換到了。' : '換和弦都對上了，只有同一個和弦再刷的時候差一點。'}
                </p>
              )}
              {!finished && <p className="cp-hint">這一輪停在第 {bar} 小節。</p>}
            </div>
            <div className="cp-sheet">
              <SheetView sheet={view.sheet} events={events} activeLine={-1} activeSegment={-1} verdicts={verdicts} weak={weak?.events} />
            </div>
          </section>
          <p className="sr-only" role="status" data-testid="cp-status">
            {finished ? '彈完了' : '已暫停'}
          </p>
          <div className="cp-bar" data-testid="cp-bar">
            {actions}
            {weak && (
              <button type="button" className="cp-bar-btn" onClick={() => loopWeak(weak.events[0])} data-testid="cp-loop-weak">
                <Icon name="loop" />
                只練 {weak.from}→{weak.to}
              </button>
            )}
            <span className="cp-sp" />
            <button type="button" className="cp-bar-btn" onClick={() => setReview(null)} data-testid="cp-back-sheet">
              回到譜
            </button>
          </div>
        </>
      ) : (
        <>
          <section className="cp-paper cp-song">
            {head}
            <p className="cp-status" role="status" data-testid="cp-status">
              {loop && !finished && !session.current ? `按開始就只${loopText}。` : status}
            </p>
            {lessonResult}
            {view.invalid.length > 0 && (
              <p className="cp-warn" role="note" data-testid="cp-invalid">
                有看不懂的和弦：{view.invalid.slice(0, 5).join('、')}
                {view.invalid.length > 5 ? ' 等' : ''}。照原樣顯示在譜上，跟彈時跳過。
              </p>
            )}
            {listening ? (
              <p className="cp-listen-note" data-testid="cp-listen-note">
                <b>試聽中</b>：只會彈出和弦伴奏，沒有旋律
              </p>
            ) : (
              <div className="cp-prep">
                {prepareStatus}
                {prepareCard}
              </div>
            )}
            <div className="cp-shapes" role="group" aria-label="這首用到的和弦" data-testid="cp-shapes">
              {used.map((c) => (
                <Shape key={c} chord={c} instrument={instrument} easy={easy} />
              ))}
            </div>
            <div className={`cp-sheet is-${instrument}`} role="region" aria-label="和弦譜">
              <SheetView sheet={view.sheet} events={events} activeLine={cur?.line ?? -1} activeSegment={cur?.segment ?? -1} loop={loop} onLine={onLine} />
            </div>
            <PracticeHistory source={source.kind === 'sheet' ? { sheetId: source.id } : { demoId: source.id }} />
          </section>
          <div className="cp-bar" data-testid="cp-bar">
            {finished ? (
              <>
                {actions}
                <span className="cp-sp" />
                <button type="button" className="cp-bar-btn" onClick={() => setFinished(false)} data-testid="cp-back-sheet">
                  回到譜
                </button>
              </>
            ) : (
              <>
                <button type="button" className="cp-go" onClick={toggle} data-testid="cp-play">
                  <Icon name="play" />
                  {listening ? '開始試聽' : display.beat > 0 ? '繼續練習' : '開始練習'}
                </button>
                <p className="cp-from">
                  <span>第 {bar} 小節</span> <b data-testid="cp-current">{cur?.chord ?? ''}</b>
                  {loop ? (
                    <button type="button" className="cp-bar-btn" onClick={() => setLoop(null)} aria-label={`取消${loopText}`}>
                      <Icon name="loop" />
                      <Icon name="close" />
                    </button>
                  ) : display.beat > 0 ? (
                    <button type="button" className="cp-bar-btn" onClick={restart} aria-label="從頭開始">
                      <Icon name="start" />
                    </button>
                  ) : null}
                </p>
                <span className="cp-sp" />
                {modeSwitch}
                {tempoStepper}
                {settingsButton}
              </>
            )}
          </div>
        </>
      )}
      {pickerUsed.current && (
        <Suspense fallback={null}>
          <ChordSongPicker open={picker.open} onClose={picker.close} source={source} instrument={instrument} onSwitch={onSwitch} />
        </Suspense>
      )}
      {dialog === 'settings' && (
        <PlayDialog title="設定" testId="cp-settings-dialog" onClose={closeDialog}>
          {settingsPanel}
        </PlayDialog>
      )}
      {dialog === 'mic' && (
        <PlayDialog title="麥克風與判定" testId="cp-mic-dialog" onClose={closeDialog}>
          {prepareStatus}
          {prepareCard}
        </PlayDialog>
      )}
    </div>
  );
}

/** 舞台加上下面那一行譜；螢幕太矮時只有舞台 */
function StageBody({ children, caption, line }: { children: React.ReactNode; caption: React.ReactNode; line: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setH(scoreLineHeight(el.clientHeight, el.clientWidth));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="cp-body" ref={ref}>
      {children}
      {h > 0 && (
        <div className="cp-scoreline" style={{ height: h }} data-testid="cp-scoreline">
          {caption}
          {line}
        </div>
      )}
    </div>
  );
}

/** 紙上的一個和弦：名稱加按法 */
function Shape({ chord, instrument, easy }: { chord: string; instrument: ShapeInstrument; easy: boolean }) {
  const shape = chordShape(chord, instrument, { easy });
  const w = instrument === 'guitar' ? 92 : 70;
  return (
    <figure className="cp-shape">
      <figcaption>{chord}</figcaption>
      {shape ? <Neck shape={shape} name={chord} w={w} h={neckHeight(w, shape.frets.length)} /> : <span className="cp-hint">沒有按法圖</span>}
    </figure>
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

/** 滿版：練習畫面本來就蓋滿視窗，這裡再進瀏覽器的全螢幕（藏起網址列）。iPhone 沒有這個 API，就不顯示按鈕 */
function useFullView(ref: RefObject<HTMLDivElement | null>): [boolean, (v: boolean) => void] {
  const [full, setFull] = useState(false);
  const set = useCallback(
    (v: boolean) => {
      try {
        if (v && ref.current?.requestFullscreen && !document.fullscreenElement) ref.current.requestFullscreen().catch(() => {});
        if (!v && document.fullscreenElement) document.exitFullscreen().catch(() => {});
      } catch {}
    },
    [ref],
  );
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  return [full, set];
}

/** 練習畫面開著：鎖住頁面捲動，後面的頁首、頁尾也不能用鍵盤移過去；離開時全部還原 */
function useStageLock(open: boolean) {
  useLayoutEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const y = scrollY;
    root.classList.add('cp-stage-open');
    const behind = [...document.querySelectorAll<HTMLElement>('.app > header, .app > footer, .mode-gate')].filter((el) => !el.inert);
    for (const el of behind) el.inert = true;
    return () => {
      root.classList.remove('cp-stage-open');
      for (const el of behind) el.inert = false;
      scrollTo(0, y);
    };
  }, [open]);
}
