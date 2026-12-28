import { lazy, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { getAudioContext } from './audio';
import type { Note } from './engine';
import { LiveKeys, PianoTools, useMidiDevices } from './MidiDevicePanel';
import { midiHub } from './midiAccess';
import type { MidiSink } from '@arpeglow/midi-core/midiOut';
import { loadPiano } from './piano';
import { Fretboard } from './Fretboard';
import { KeyboardLegend, PianoKeyboard } from './PianoKeyboard';
import { PianoRoll } from './PianoRoll';
import { Player } from './player';
import { PracticeBar, PracticeCaption, PracticeResult, PracticeSetup, StringPracticeBar, usePractice, type PassEndHandler, type PracticeMode } from './PracticePanel';
import { loadSongPrefs, saveSongPrefs } from './pianoSongPrefs';
import { Icon } from '../components/Icon';
import { PlayerPicker } from './PracticeScores';
import { CoachStatus, CoachToggle, SectionStrip, rateText, usePracticeLoop } from './PracticeLoop';
import { fretSpotsFor, nextGroupSpots, nextPitches, soundingGroup, soundingNotesFor, type Fingering } from './instrumentNotes';
import { instrumentInfo, type InstrumentId } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import { TabLane } from './TabLane';
import { PlaceEditor, type PlaceView } from '../tab/PlaceEditor';
import { useTabPlaces } from '../tab/useTabPlaces';
import { LightTrail } from './LightTrail';
import { useTheme } from '../theme';
import { stageVars } from '../instrumentPalette';
import { FOCUS_MIN_WIDTH, FOCUS_STAFF_MAX_SCALE, staffBoxScale } from './staffLayout';
import { estimateKey, placeBars } from './analysis';
import { displayFifths, noteLabel, pitchClassLabels, spellingForKey } from '@arpeglow/midi-core/noteNames'; // pragma: allowlist secret
import { buildScore } from '@arpeglow/midi-core/score';
import { detectTempo } from '@arpeglow/midi-core/tempo';
import { barBounds } from './staffLoop';
import { assumedTiming, beatToSec, type Timing } from '@arpeglow/midi-core/timing';
import { loopAroundMiss, loopRange, PLAYBACK_RATES, stepNoteEnd, transposeNotes, type PlaybackRate } from '@arpeglow/midi-core/playback'; // pragma: allowlist secret
import { Waterfall, waterfallAutoSimple } from './Waterfall';
import { TakeCompare } from './TakeCompare';
import { LessonContext } from '../course/LessonContext';
import { loadDynamicsFeedback, saveDynamicsFeedback } from './dynamicsPref';
import { pedalSpans, type PedalEvent } from '@arpeglow/midi-core/recording';
import type { LoopRange, PianoControls, StagePlace, Stepper } from './pianoControls';
import { PianoIcon } from './PianoIcons';
import { PianoPause } from './PianoPause';
import { PianoSettings } from './PianoSettings';
import { PianoSongPage } from './PianoSongPage';
import type { PianoStep } from './pianoFlow';
import { useWakeLock } from './useWakeLock';
import { EscHint, useEscape } from '../escape';
import type { PracticeSpot } from '../practiceSpot';
import './pianoFlow.css';
import { pianoFingering } from '@arpeglow/midi-core/pianoFingering'; // pragma: allowlist secret
import { loadPianoFingering, savePianoFingering } from './pianoFingers';
import { fmtTime } from './fmtTime';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { rich, useMessages, withMessages } from '../i18n';
import { midiPreviewMessages } from './midiPreview.messages';
import { withMusicFont } from './musicFont';
import { FALL_BASE_PX, FALL_SPEEDS, STAGE_ZOOMS, clampStageZoom, loadFallSpeed, saveFallSpeed, loadFallEffects, saveFallEffects, loadNoteNames, saveNoteNames, type NoteNames, loadPracticeView, savePracticeView, PRACTICE_VIEWS, type PracticeView, loadCountIn, loadListenHand, loadMetronome, loadRate, loadStageZoom, loadTranspose, loadVolume, saveCountIn, saveListenHand, saveMetronome, saveRate, saveStageZoom, saveTranspose, saveVolume, type ListenHand } from './transportPrefs';

/** 節奏模式的預備拍提早這麼多秒交給練習的時鐘：預備拍後第一下嘀嗒要在它響之前排好 */
const COUNT_IN_HANDOFF_SEC = 0.3;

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
  /** 練哪種樂器，由頁面決定：/midi、/transcribe 是鋼琴（預設），/tab 是網站目前的吉他或烏克麗麗 */
  instrument?: InstrumentId;
  /** 原曲樂器：上傳的 MIDI 從音色猜（parseMidiBytes 的 sourceInstrument），我的曲子裡的轉譜用轉譜時選的來源樂器。吉他譜在吉他上預設照原譜彈 */
  sourceInstrument?: InstrumentId | null;
  /** TAB 檔：固定照原譜練，不顯示練法的選擇 */
  fixedMethod?: boolean;
  /** TAB 檔自己的指法；回 null（例如移調後對不上）就用程式推算的 */
  fingeringFor?: ((notes: Note[]) => Fingering | null) | null;
  /** 曲子的延音踏板（CC64）事件：瀑布右邊畫踏板條、彈完對照也畫一條。沒有就不畫 */
  pedal?: PedalEvent[];
  /** 音符的力度是轉譜估出來的，不是原曲寫的：力度回饋不拿來比 */
  velocityGuessed?: boolean;
  /**
   * 鋼琴練習頁（/midi）：歌曲頁（試聽、學／考、手與速度）和整頁練習兩個畫面，設定收在彈窗，
   * 每首曲子記住上次的手、模式與速度（pianoSongPrefs.ts）。沒給就是原本的練習設定列（轉譜頁、TAB 頁）
   */
  startScreen?: StartScreen;
  /**
   * 吉他、烏克麗麗的 TAB 指彈頁（/tab）：舞台上面一行麥克風狀態燈與開始前準備卡，選好練法、模式按「開始練習」就直接跟彈
   * （沒有另外一層「跟彈練習」），練完多一顆「放慢再練」。沒給就是原本的版面（轉譜頁）
   */
  stringStage?: StringStage;
  /** 從「今天練什麼」連過來：打開時就選好手（練法）與模式、循環這一段（practiceSpot.ts） */
  spot?: PracticeSpot | null;
}

export interface StringStage {
  /** 一行麥克風狀態燈（PrepareStatus）：開始前、練完、準備卡打開著時在舞台上面 */
  status: ReactNode;
  /** 跟彈時狀態列裡的那一小段：麥克風狀態與開始聽／停止聽 */
  playStatus: ReactNode;
  /** 跟彈時用不到、暫停才出現的麥克風選項（重新檢查、調音提醒、4 弦） */
  pauseTools: ReactNode;
  /** 麥克風正在聽。沒在聽時，跟彈的狀態列留著「顯示指板」 */
  listening: boolean;
  /** 少用的設定（循環、節拍器、移調、檢視…）開著沒有。開關由 MidiPreview 擺：開始前在舞台上面，跟彈時在暫停的那一條 */
  settings: { open: boolean; setOpen: (open: boolean) => void };
  /** 開始前準備卡（收起時回 null）。start：開始（或繼續）跟彈；watch：只看不判定，照常播放、不判斷 */
  prepare: (actions: { start: () => void; watch: () => void }) => ReactNode;
  /** 準備卡整張打開著：這時不顯示另外的開始鍵（卡片上就有），練習中打開會先暫停 */
  prepareOpen: boolean;
  /** 選了只看不判定或麥克風開不了：節奏模式要用麥克風聽，不能開始 */
  noMic: boolean;
  /** 打開準備卡（節奏模式沒有麥克風時的說明裡用） */
  openPrepare: () => void;
  /** 檔案的移調夾在第幾格（品數從琴頭算）；沒有是 0。改指法、檢查好不好按時，那一格等於空弦 */
  capo?: number;
  /** 播放或跟彈在走（喇叭有聲音）：準備卡這時不拿麥克風聽到的當測試 */
  onRunning?: (running: boolean) => void;
}

export interface StartScreen {
  /** 選了螢幕鍵盤／電腦鍵盤：可以練，不算分 */
  trial: boolean;
  /** 選了麥克風：鋼琴的節奏模式不判麥克風聽到的音，「考」不能按 */
  mic: boolean;
  /** 現在是歌曲頁還是整頁練習（pianoFlow.ts；曲庫時這個元件不掛著） */
  step: PianoStep;
  /** 按下學或考：頁面先確認輸入（第一次要先選），好了就換到練習畫面並呼叫 go 開始 */
  requestStart: (go: () => void) => void;
  /** 從練習回到歌曲頁／從任何地方回曲庫 */
  toSong: () => void;
  toLibrary: () => void;
  /** 暫停選單與成績的「換一首」：打開選單（SongPicker） */
  changeSong: (e: ReactMouseEvent<HTMLElement>) => void;
  /** 音符數、長度、軌數（寫在曲名下面） */
  info: string;
  inputLight: ReactNode;
  /** 這首專屬的動作（下載自己的錄音） */
  actions?: ReactNode;
  /** 打開「接琴與錄音」 */
  openDevices: () => void;
  /** 換輸入（「考」不能按時的說明裡用） */
  changeInput: () => void;
}

type PianoState = 'loading' | 'ready' | 'failed';

/** 全譜用到 VexFlow（體積不小），按下「全譜」才載入 */
const FullScore = lazy(withMessages(withMusicFont(() => import('./FullScore')), 'transcribe/fullScore'));
/** 五線譜也用 VexFlow，打開這個檢視才載入 */
const StaffView = lazy(withMessages(withMusicFont(() => import('./StaffView'))));

/** 可以各自開關的檢視；鍵盤一直都在 */
type View = 'fall' | 'staff' | 'roll';
const VIEWS: View[] = ['fall', 'staff', 'roll'];
const VIEW_KEY = 'yt2midi.previewViews';

/** 接了 MIDI 輸出裝置時，播放用哪個音色：內建鋼琴、接上的琴，或兩個一起 */
type OutMode = 'internal' | 'external' | 'both';
const OUT_MODE_KEY = 'yt2midi.midiOutMode';
const OUT_MODES: OutMode[] = ['external', 'internal', 'both'];

function loadOutMode(): OutMode {
  try {
    const v = localStorage.getItem(OUT_MODE_KEY);
    if (OUT_MODES.some((m) => m === v)) return v as OutMode;
  } catch {}
  return 'external';
}
const NOTE_NAMES: NoteNames[] = ['off', 'letter', 'solfege'];

/**
 * 吉他、烏克麗麗有 TAB 捲軸時，下面的大指板預設收起來（捲軸的圓球已經寫了品數和手指），
 * 一個畫面放得下光軌、捲軸和控制列。使用者打開過就記住（這個瀏覽器）。
 */
const FRETBOARD_KEY = 'yt2midi.showFretboard';
function loadShowFretboard(): boolean {
  try {
    return localStorage.getItem(FRETBOARD_KEY) === '1';
  } catch {
    return false;
  }
}
function saveShowFretboard(on: boolean) {
  try {
    localStorage.setItem(FRETBOARD_KEY, on ? '1' : '0');
  } catch {
    /* 無痕模式或配額滿了：這次還是用記憶體裡的值 */
  }
}

const DEFAULT_VIEWS: View[] = ['fall'];
/** 檢視開關記在 localStorage：換一首曲子（元件重新掛載）或下次再來都維持 */
function loadViews(fallback: View[] = DEFAULT_VIEWS): Set<View> {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? 'null');
    if (Array.isArray(v)) return new Set(v.filter((x): x is View => VIEWS.some((d) => d === x)));
  } catch {}
  return new Set(fallback);
}

/**
 * MIDI 試聽：播放列 + 可各自開關的檢視（五線譜、瀑布、卷簾）+ 88 鍵鍵盤。轉譜結果和使用者上傳的 MIDI 共用。
 * 換一首曲子請用 key 讓元件重新掛載；notes 在播放中改變（例如調轉譜參數）會從目前位置接著播。
 */
export function MidiPreview({ notes, duration, original = null, timing, title, bpm: bpmProp, onBpm, bpmEstimated = false, practiceKey, instrument = 'piano', sourceInstrument = null, fixedMethod = false, fingeringFor = null, pedal, velocityGuessed = false, startScreen, stringStage, spot }: Props) {
  const t = useMessages(midiPreviewMessages);
  const LessonRun = useContext(LessonContext)?.Run;
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [mixSynth, setMixSynth] = useState(true);
  const [mixOrig, setMixOrig] = useState(false);
  const [rate, setRate] = useState<PlaybackRate>(loadRate);
  const [semitones, setSemitones] = useState(loadTranspose);
  const [volume, setVolume] = useState(loadVolume);
  const [metro, setMetro] = useState(loadMetronome);
  const [countInOn, setCountInOn] = useState(loadCountIn);
  const [listenHand, setListenHand] = useState<ListenHand>(loadListenHand);
  const [stageZoom, setStageZoom] = useState(loadStageZoom);
  const [full, setFull] = useState(false);
  /** 滿版跟彈時用專注版面（這次開網頁有效，不記在瀏覽器） */
  const [focusPref, setFocusPref] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  /** 專注版面的瀑布：預設不顯示，記住上次的選擇（跟一般畫面的檢視開關分開） */
  const [practiceView, setPracticeView] = useState(loadPracticeView);
  const focusFall = practiceView !== 'staff';
  const drawerOpenRef = useRef(false);
  drawerOpenRef.current = drawerOpen;
  const stageRef = useRef<HTMLDivElement>(null);
  // 滿版時先用視窗剩下的高度排譜和瀑布，畫面放大才把這塊撐高、在裡面捲動
  useLayoutEffect(() => {
    const root = stageRef.current;
    const slot = root?.querySelector('.stage-slot');
    const fit = root?.querySelector('.stage-fit');
    if (!(slot instanceof HTMLElement) || !(fit instanceof HTMLElement)) return;
    if (!full) {
      fit.style.height = '';
      return;
    }
    const apply = () => {
      const h = slot.clientHeight;
      if (h > 0) fit.style.height = `${h}px`;
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(slot);
    return () => {
      ro.disconnect();
      fit.style.height = '';
    };
  }, [full]);
  const [markA, setMarkA] = useState<number | null>(null);
  const [markB, setMarkB] = useState<number | null>(null);
  const [piano, setPiano] = useState<PianoState>('loading');
  const [views, setViews] = useState<Set<View>>(() => loadViews(startScreen ? ['staff'] : undefined));
  const [fretboardOn, setFretboardOn] = useState(loadShowFretboard);
  /** TAB 捲軸回報的判定線 x（px）：光軌的球從同一個位置飛上去 */
  const [laneHitX, setLaneHitX] = useState<number | null>(null);
  const [fallSpeed, setFallSpeed] = useState(loadFallSpeed);
  const fallPxPerSec = FALL_BASE_PX * fallSpeed;
  // 瀑布特效：使用者的選擇記在 localStorage；畫面太慢自動改簡潔只記在這次開網頁
  const [fallFx, setFallFx] = useState(loadFallEffects);
  const [fallAutoSimple, setFallAutoSimple] = useState(waterfallAutoSimple);
  const onFallAutoSimple = useCallback(() => setFallAutoSimple(true), []);
  const fallSimple = fallFx === 'simple' || (fallFx === 'auto' && fallAutoSimple);
  const [noteNames, setNoteNames] = useState<NoteNames>(loadNoteNames);
  const [fingerOn, setFingerOn] = useState(loadPianoFingering);
  const [dynamicsOn, setDynamicsOn] = useState(loadDynamicsFeedback);
  const [scoreOpen, setScoreOpen] = useState(false);
  /** 沒有由呼叫端控制速度時（上傳 MIDI 的頁面），使用者自己設的速度；null = 用偵測的 */
  const [ownBpm, setOwnBpm] = useState<number | null>(null);
  const setBpm = onBpm ?? setOwnBpm;
  const heard = useMemo(() => transposeNotes(notes, semitones), [notes, semitones]);
  /** 踏板踩著的區間（移調不影響） */
  const songPedal = useMemo(() => (pedal?.length ? pedalSpans(pedal, duration) : null), [pedal, duration]);
  const loop = loopRange(markA, markB);
  const rateRef = useRef<number>(rate);
  rateRef.current = rate;
  const loopRef = useRef(loop);
  loopRef.current = loop;
  const durationRef = useRef(duration);
  durationRef.current = duration;
  const originalRef = useRef(original);
  originalRef.current = original;
  const countInRef = useRef<(() => Promise<number | void>) | null>(null);
  /** 節拍器開著：節奏模式聽得到拍子，按鍵才扣延遲校準 */
  const metroRef = useRef(metro);
  metroRef.current = metro;
  const hub = useMidiDevices();
  const [outMode, setOutMode] = useState<OutMode>(loadOutMode);
  // 轉譜頁取消勾選「轉譜結果」（只聽原音）時，琴也不發聲
  const toPiano = hub.outputId !== null && outMode !== 'internal' && mixSynth;
  /** 內建音色要不要出聲：只送到琴時關掉 */
  const synthOn = mixSynth && !(hub.outputId !== null && outMode === 'external');
  /**
   * 節奏模式的伴奏會不會出聲：伴奏一律從內建音色（喇叭）出聲、不送到外接琴（見 backingLocal），
   * 所以只看有沒有關掉「轉譜結果」。從喇叭出聲時伴奏也是聲音參考，按鍵要扣延遲
   */
  const backingAudibleRef = useRef(mixSynth);
  backingAudibleRef.current = mixSynth;
  const playerRef = useRef<Player | null>(null);
  /** 一輪練完（回到 A 等）時：段落熟練度、自動加速（PracticeLoop.tsx） */
  const passRef = useRef<PassEndHandler | null>(null);
  /** 跟彈練習：開著時播放位置由練習的時鐘推進，不經過 Player。樂器也在這裡選 */
  const played = usePractice({
    notes: heard,
    duration,
    position,
    setPosition,
    stopPlayback: () => {
      const p = playerRef.current;
      if (p?.playing) {
        p.stop();
        setPlaying(false);
      }
    },
    rateRef,
    loopRef,
    countInRef,
    audibleRef: metroRef,
    synthAudibleRef: backingAudibleRef,
    instrument,
    sourceInstrument,
    fixedMethod,
    fingeringFor,
    onPassEnd: passRef,
    trial: startScreen?.trial ?? false,
  });
  /** 移調夾只管檔案自己的指法；程式推算的從琴頭算起 */
  const capo = played.fileFingering ? (stringStage?.capo ?? 0) : 0;
  /** TAB 指彈頁：使用者自己換過的弦與格，和好不好按的檢查。其他頁（鋼琴、轉譜）原樣通過 */
  const tabPlaces = useTabPlaces({
    instrument: stringStage && played.instrument !== 'piano' ? played.instrument : null,
    songKey: practiceKey,
    open: played.open,
    method: played.method,
    semitones,
    notes: played.practiceNotes,
    base: played.fingering,
    rate,
    capo,
  });
  // TAB 捲軸、光軌、指板、「等你彈」的文字都讀 practice.fingering，所以換這一份就好
  const practice = tabPlaces.fingering === played.fingering ? played : { ...played, fingering: tabPlaces.fingering };
  /** 學／考按下後，等頁面確認完輸入才開始：那時用最新一次渲染的 practice */
  const practiceRef = useRef(practice);
  practiceRef.current = practice;
  /** 自動加速與段落熟練度。自動加速開著時實際的速度是 playRate（不存成播放列的速度） */
  const practiceLoop = usePracticeLoop({ notes, duration, timing, songKey: practiceKey, practice, loop, baseRate: rate, rateRef, passRef });
  const playRate = practiceLoop.playRate;
  rateRef.current = playRate;
  const stringInstrument = practice.instrument === 'guitar' || practice.instrument === 'ukulele' ? practice.instrument : null;
  /** TAB 指彈頁的開始區（只有吉他、烏克麗麗） */
  const stringStart = stringStage && stringInstrument ? stringStage : null;
  /**
   * 跟彈的專注版面（只有鋼琴）：練習中、還沒練完時，譜佔大半個畫面、自己放大，鍵盤縮成一條，
   * 其他控制收進設定抽屜。滿版時預設打開；沒有滿版時練習列上有「專注練習」按鈕。
   * 練完回到原本的滿版（成績卡、看對照要有地方放；自動加速循環不出成績卡，就留在專注版面）
   */
  const inPractice = startScreen?.step === 'practice';
  const focusReady = !startScreen && practice.on && !stringInstrument && !(practice.practice?.finished && !practiceLoop.engaged) && !scoreOpen;
  /** 鋼琴練習頁的整頁練習一律用這個版面（預備拍時還沒 practice.on，也先排好） */
  const focus = inPractice || (focusReady && full && focusPref);
  // 檔案沒有的資訊才從音符猜：速度（tempo.ts）、第一小節的位置與拍號、調號（analysis.ts）。檔案有寫的一律照檔案。
  // 猜要花一點時間，只在看得到譜（五線譜或全譜開著）時才算；速度改了（使用者設的）就用新速度重算第一拍和拍號
  const needScore = views.has('staff') || scoreOpen || focus;
  const untimed = !timing || timing.assumed;
  const autoBpm = useMemo(() => {
    if (bpmProp !== undefined || !untimed || !needScore) return null;
    const d = detectTempo(notes);
    return d?.reliable ? d.bpm : null;
  }, [bpmProp, untimed, needScore, notes]);
  const bpm = bpmProp ?? ownBpm ?? autoBpm ?? 120;
  const estimated = bpmProp !== undefined ? bpmEstimated : ownBpm === null && autoBpm !== null;
  /**
   * 節奏模式正在放伴奏：伴奏只從內建音色出聲，不送到外接琴。琴開著 MIDI thru（把收到的音再從輸出送回來）時，
   * 送出去的伴奏會被當成你按的鍵、判成「準」。所以這段時間 MIDI 輸出先關掉，內建音色打開（「只送到琴」也一樣）
   */
  const backingLocal = practice.running && practice.backingNotes !== null;
  /** 換樂器後整頁同一份音符：鋼琴是移調後的原曲，吉他、烏克麗麗是編好的旋律或和弦 */
  const stageNotes = practice.practiceNotes;
  // 試聽要出聲的音：鋼琴可以只聽一隻手（樂譜的分法），弦樂器聽編好的那一份
  const sounding = useMemo(
    () => soundingNotesFor(stageNotes, practice.instrument, listenHand),
    [stageNotes, practice.instrument, listenHand],
  );
  const quiet = useMemo(() => {
    if (sounding === stageNotes) return null;
    const audible = new Set(sounding);
    const muted = new Set<Note>();
    for (const n of stageNotes) if (!audible.has(n)) muted.add(n);
    return muted;
  }, [stageNotes, sounding]);
  const soundingRef = useRef(sounding);
  soundingRef.current = sounding;
  // 全譜是蓋住整個畫面的，開著時底下的五線譜、瀑布、卷簾、鍵盤看不到，不要每格跟著重畫
  // （長曲子的五線譜每格捲動、瀑布每格重畫，會把全譜播放拖到掉格）。關掉全譜時再跳到目前位置
  const shownAt = useRef(0);
  if (!scoreOpen) shownAt.current = position;
  const bgPosition = scoreOpen ? shownAt.current : position;
  const bars = useMemo(() => (needScore && untimed ? placeBars(heard, bpm) : null), [needScore, untimed, heard, bpm]);
  // 曲子的調號（移調後）：五線譜、總譜、MusicXML 匯出的調號與臨時記號，和鍵盤、瀑布音名的升降寫法都用這一個，
  // 規則在 noteNames.ts 的 displayFifths：檔案寫了調號就照檔案再跟著移調，沒寫就從移調後的音猜。
  // 只有要畫譜或標音名時才猜（estimateKey 要掃過全部音符）
  const fileFifths = timing && !timing.keyAssumed ? timing.fifths : null;
  const wantKey = needScore || noteNames !== 'off';
  const songFifths = useMemo(
    () => displayFifths(fileFifths, semitones, () => (wantKey ? estimateKey(heard) : 0)),
    [fileFifths, semitones, wantKey, heard],
  );
  const scoreTiming = useMemo(() => {
    let t: Timing;
    if (timing && !timing.assumed) t = timing;
    else {
      t = assumedTiming(bpm, estimated, bars?.origin ?? 0, bars?.num ?? 4);
      if (fileFifths !== null) t = { ...t, keyAssumed: false };
    }
    return { ...t, fifths: songFifths };
  }, [timing, bpm, estimated, bars, fileFifths, songFifths]);
  // 鍵盤、瀑布上的音名。音高是移調後的（stageNotes），標的就是實際要按的鍵。
  // 黑鍵的升降記號跟著曲子的調：檔案寫了調號就照檔案（再跟著移調），沒寫就從移調後的音猜（analysis.ts）；
  // 降記號調（F、B♭、E♭…）寫成 D♭ E♭…，其他（含猜不出來）寫成 C♯ D♯…
  const nameSpelling = spellingForKey(songFifths);
  const nameLabels = useMemo(
    () => (noteNames === 'off' ? null : pitchClassLabels({ style: noteNames, spelling: nameSpelling })),
    [noteNames, nameSpelling],
  );
  // 跟彈提示（等你彈、還差、不對）的音名：選了唱名就寫 Do Re Mi（升降跟鍵盤一樣照調），其他照舊寫字母
  const practiceNoteName = useMemo(
    () => (noteNames === 'solfege' ? (p: number) => noteLabel(p, { style: 'solfege', spelling: nameSpelling }) : undefined),
    [noteNames, nameSpelling],
  );
  const keyNames = useMemo(() => (nameLabels && noteNames !== 'off' ? { labels: nameLabels, style: noteNames } : null), [nameLabels, noteNames]);
  // 鋼琴的建議指法（「指法」開關）：整首一次算好（pianoFingering.ts），不是每格算；移調後的音（stageNotes）變了才重算
  const pianoFingers = useMemo(
    () => (fingerOn && practice.instrument === 'piano' ? pianoFingering(stageNotes) : null),
    [fingerOn, practice.instrument, stageNotes],
  );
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
        // 節奏模式的伴奏（following）不會走到這裡：播完由練習的時鐘收尾
        const range = loopRef.current;
        const p = playerRef.current;
        if (range && p) {
          void p.play(soundingRef.current, durationRef.current, originalRef.current, range.a);
          setPosition(range.a);
          return;
        }
        setPlaying(false);
        setPosition(p ? p.position : 0);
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
  }, []);

  useEffect(() => player().setMix(synthOn || (backingLocal && mixSynth), mixOrig), [synthOn, mixOrig, backingLocal, mixSynth]);

  // 播放到實體琴：換裝置、拔掉或關掉時，Player 會先讓舊裝置全部停下
  useEffect(() => {
    player().setMidiOut(toPiano && !backingLocal ? (midiHub().getOutput() as MidiSink | null) : null);
  }, [toPiano, hub.outputId, backingLocal]);

  // 關分頁、重新整理、離開網站：讓琴上還按著的音放開（站內換頁時元件卸載，dispose 會處理）
  useEffect(() => {
    const onHide = () => playerRef.current?.stop();
    addEventListener('pagehide', onHide);
    return () => removeEventListener('pagehide', onHide);
  }, []);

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
      const p = player();
      let pos = p.position;
      const range = loopRef.current;
      if (range && pos >= range.b - 0.03) {
        pos = range.a;
        void p.play(soundingRef.current, durationRef.current, originalRef.current, range.a);
      }
      setPosition(pos);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [playing]);

  useEffect(() => {
    setMarkA(null);
    setMarkB(null);
  }, [notes]);

  // notes 改了，正在播的排程就過時了：從目前位置重播（移調也走這裡）
  useEffect(() => {
    const p = playerRef.current;
    // 節奏模式的伴奏另外管（下面），這裡不要把它換成試聽的音
    if (p?.playing && !p.following) void p.play(sounding, duration, original, p.position);
  }, [sounding, duration, original]);

  countInRef.current = countInOn
    ? () => {
        const beats = scoreTiming.meters[0]?.num ?? 4;
        const tempo = scoreTiming.tempos[0]?.bpm ?? 120;
        // 節奏模式：提早回傳，接手的節拍器才來得及排預備拍後的第一下（見 Player.countIn）
        return player().countIn(beats, tempo, practice.mode === 'rhythm' ? COUNT_IN_HANDOFF_SEC : 0);
      }
    : null;

  useEffect(() => {
    const p = player();
    p.setVolume(volume);
    p.setRate(playRate);
    const tempo = scoreTiming.tempos[0];
    const beats = scoreTiming.meters[0]?.num ?? 4;
    const bpmNow = tempo?.bpm ?? 120;
    const origin = tempo?.sec ?? 0;
    p.setMetronome(metro && !practice.on ? { bpm: bpmNow, beatsPerBar: beats, origin } : null);
    // 節奏模式：嘀嗒對齊樂譜的拍子（練習時鐘的對照）；等待模式照舊從開始時數
    const anchor = practice.pulseAnchor;
    // 節奏模式的對照是用舊速度對的（剛改速度、練習的時鐘還沒重新對好）：先停，等新的對照
    if (metro && practice.running && !(anchor && anchor.rate !== playRate)) p.startPulse(bpmNow, beats, anchor ? { ...anchor, origin } : null);
    else p.stopPulse();
  }, [volume, playRate, metro, practice.on, practice.running, practice.pulseAnchor, scoreTiming]);

  // 節奏模式的伴奏：跟著練習的時鐘播（對照換了、暫停、改速度、拖動都重新接上）。判斷仍只看使用者的按鍵
  const backingNotes = practice.backingNotes;
  useEffect(() => {
    const anchor = practice.pulseAnchor;
    if (!practice.running || !backingNotes || !anchor || anchor.rate !== playRate) return;
    const p = player();
    void p.play(backingNotes, duration, null, anchor.songAt, anchor);
    return () => {
      if (p.following) p.stop();
    };
  }, [practice.running, practice.pulseAnchor, backingNotes, duration, playRate]);
  const running = playing || practice.running;
  const onRunningRef = useRef(stringStage?.onRunning);
  onRunningRef.current = stringStage?.onRunning;
  useEffect(() => onRunningRef.current?.(running), [running]);
  useEffect(() => () => onRunningRef.current?.(false), []);

  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement === stageRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  /** TAB 指彈頁正在跟彈（或在數預備拍）：Esc 由下面的 useEscape 處理 */
  const stringPracticing = !!stringStart && (practice.on || practice.counting);
  useEffect(() => {
    if (!full || stringPracticing || document.fullscreenElement) return;
    const onKey = (e: KeyboardEvent) => {
      // 設定抽屜開著時 Esc 只關抽屜（dialog 自己處理），不離開滿版
      if (e.key === 'Escape' && !drawerOpenRef.current) setFull(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [full, stringPracticing]);

  function changeZoom(next: number) {
    const z = clampStageZoom(next);
    setStageZoom(z);
    saveStageZoom(z);
  }

  async function toggleFull() {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement === el) {
      await document.exitFullscreen();
      return;
    }
    if (full) {
      setFull(false);
      return;
    }
    try {
      await el.requestFullscreen();
    } catch {
      setFull(true);
    }
  }

  async function togglePlay() {
    if (practice.on) {
      setStringHeld(!!stringStart && practice.running);
      return practice.toggleRun();
    }
    const p = player();
    if (p.playing) {
      p.stop();
      setPlaying(false);
      setPosition(p.position);
    } else {
      p.setMix(synthOn, mixOrig);
      await p.play(sounding, duration, original, position >= duration - 0.1 ? 0 : position);
      setPlaying(true);
    }
  }

  function seek(sec: number) {
    setPosition(sec);
    if (practice.on) return practice.seek(sec);
    const p = player();
    if (p.playing) void p.play(sounding, duration, original, sec);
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
      void p.play(sounding, duration, original, from).then(() => setPlaying(true));
    }
  }

  // 全譜的鍵盤快捷鍵用：參照固定、內容永遠是最新的 togglePlay
  const toggleRef = useRef(togglePlay);
  toggleRef.current = togglePlay;
  const togglePlayRef = useCallback(() => void toggleRef.current(), []);
  const closeScore = useCallback(() => setScoreOpen(false), []);

  function chooseSemi(next: number) {
    const s = Math.max(-12, Math.min(12, Math.round(next)));
    setSemitones(s);
    saveTranspose(s);
  }

  function chooseRate(next: PlaybackRate) {
    setRate(next);
    saveRate(next);
  }

  function chooseListenHand(next: ListenHand) {
    setListenHand(next);
    saveListenHand(next);
  }

  // 鋼琴練習頁：開曲子時照這首上次的手、模式、速度；之後改了就記下來（沒改過不寫，開過的曲子不會都留一筆）
  const songPrefsKey = startScreen && practiceKey ? practiceKey : null;
  const prefsSeen = useRef<string | null>(null);
  const [prefsReady, setPrefsReady] = useState(false);
  useEffect(() => {
    if (!songPrefsKey) return;
    const saved = loadSongPrefs(songPrefsKey);
    const target = saved ?? { hand: practice.hand, mode: practice.mode, rate };
    prefsSeen.current = JSON.stringify([target.hand, target.mode, target.rate]);
    if (saved) {
      practice.chooseHand(saved.hand);
      practice.chooseMode(saved.mode);
      chooseRate(saved.rate);
    }
    setPrefsReady(true);
    // 只在換曲子時跑；practice / chooseRate 用當下那次渲染
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [songPrefsKey]);
  useEffect(() => {
    if (!songPrefsKey || !prefsReady) return;
    const now = JSON.stringify([practice.hand, practice.mode, rate]);
    if (now === prefsSeen.current) return;
    prefsSeen.current = now;
    saveSongPrefs(songPrefsKey, { hand: practice.hand, mode: practice.mode, rate });
  }, [songPrefsKey, prefsReady, practice.hand, practice.mode, rate]);

  /** 開始畫面的學／考：先解除瀏覽器的自動播放限制（要在這次點擊裡），再交給頁面確認輸入 */
  function startAs(m: PracticeMode) {
    if (!startScreen) return;
    player().unlock();
    practice.chooseMode(m);
    startScreen.requestStart(() => practiceRef.current.start());
  }

  /** 整頁練習的暫停選單。打開著就一定停著：換手、換模式會讓練習自己接著走，這裡再停下來 */
  const [pauseOpen, setPauseOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => {
    if (pauseOpen && practice.running) practiceRef.current.toggleRun();
  }, [pauseOpen, practice.running]);
  function resume() {
    setPauseOpen(false);
    if (practice.on && !practice.running) practice.toggleRun();
  }
  // 離開整頁練習（返回鍵、回歌曲頁）：練習和它的聲音都停，循環清掉
  const wasInPractice = useRef(false);
  useEffect(() => {
    if (inPractice) {
      wasInPractice.current = true;
      return;
    }
    if (!wasInPractice.current) return;
    wasInPractice.current = false;
    setPauseOpen(false);
    setSettingsOpen(false);
    setMarkA(null);
    setMarkB(null);
    practiceRef.current.stop();
  }, [inPractice]);
  // 練完之後點錯音：循環設好、跳過去，接著直接開始彈（循環要等這次渲染才生效）
  const [runTick, setRunTick] = useState(0);
  useEffect(() => {
    const cur = practiceRef.current;
    if (runTick > 0 && cur.on && !cur.running) cur.toggleRun();
  }, [runTick]);
  const finished = !!practice.practice?.finished && !practiceLoop.engaged;
  useWakeLock(inPractice && !finished);
  /** 回歌曲頁是退一筆瀏覽紀錄，下一刻才換畫面：這之間再按一次 Esc 不能多退一步 */
  const leaving = useRef(false);
  useEffect(() => {
    leaving.current = false;
  }, [inPractice]);
  /** Esc 結束練習，跟畫面上的按鈕（回歌曲頁／結束練習）做一樣的事。TAB 指彈頁先一層層關掉打開著的東西 */
  useEscape(inPractice || stringPracticing, () => {
    if (inPractice) {
      if (leaving.current) return;
      leaving.current = true;
      startScreen?.toSong();
      return;
    }
    if (!stringStart) return;
    const stage = stageRef.current;
    if (scoreOpen) closeScore(); // 全譜還在載入；載入好了由它自己關
    else if (stringStart.prepareOpen) stage?.querySelector<HTMLElement>('[data-testid="prepare-close"]')?.click();
    else if (stringStart.settings.open) {
      if (stage?.querySelector('.string-settings')?.contains(document.activeElement)) stage.querySelector<HTMLElement>('[data-testid="tab-tools"]')?.focus();
      stringStart.settings.setOpen(false);
    } else endStrings();
  });

  /**
   * TAB 指彈頁在跟彈的哪一段；其他頁是 null。play、pause 時練習台蓋滿整個畫面。
   * done：練完（或跟彈中打開了準備卡），回到頁面裡
   */
  const [stringHeld, setStringHeld] = useState(false);
  const stringPhase = !stringStart ? null : !practice.on ? 'ready' : finished || stringStart.prepareOpen ? 'done' : practice.running && !stringHeld ? 'play' : 'pause';
  // 使用者按了暫停（stringHeld）：在設定裡換練法、模式會讓練習自己接著走，這裡再停下來（鋼琴的暫停選單也是這樣）
  useEffect(() => {
    if (!practice.on) setStringHeld(false);
    else if (stringHeld && practice.running) practiceRef.current.toggleRun();
  }, [stringHeld, practice.on, practice.running]);
  // 開始彈了就收起設定，畫面留給弦
  useEffect(() => {
    if (stringPhase === 'play') stringStart?.settings.setOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stringPhase]);

  /** TAB 指彈頁的「開始練習」：直接開始跟彈（練習中暫停著就繼續）。節奏模式沒有麥克風時改打開準備卡說明 */
  function startStrings() {
    if (!stringStart) return;
    setStringHeld(false);
    if (practice.on) {
      if (!practice.running && !practice.practice?.finished) practice.toggleRun();
      return;
    }
    if (practice.mode === 'rhythm' && stringStart.noMic && !practice.counting) {
      stringStart.openPrepare();
      return;
    }
    player().unlock();
    practice.start();
  }

  /** 「結束練習」：回到開始前的頁面。數預備拍時就是取消 */
  function endStrings() {
    setStringHeld(false);
    practice.stop();
  }

  /** 只看不判定：不跟彈，照常播放（TAB 捲軸、光軌照樣走），不判斷彈得對不對 */
  function watchStrings() {
    if (practice.on) {
      practice.stop();
      return;
    }
    if (!playerRef.current?.playing) void togglePlay();
  }

  // 準備卡打開（練習中按「重新檢查」、麥克風出錯）：先暫停，不然卡片收不起來、跟彈也一直在走
  const prepareOpen = !!stringStart?.prepareOpen;
  useEffect(() => {
    if (!prepareOpen) return;
    const cur = practiceRef.current;
    if (cur.on) {
      if (cur.running) cur.toggleRun();
    } else if (playerRef.current?.playing) {
      playerRef.current.stop();
      setPlaying(false);
      setPosition(playerRef.current.position);
    }
  }, [prepareOpen]);

  /** 練完的「放慢再練」：慢一級的速度 */
  const slowerRate: PlaybackRate | undefined = PLAYBACK_RATES[PLAYBACK_RATES.indexOf(rate) - 1];
  // 速度換好（rateRef 在那次渲染才更新，練習照新的速度排）之後才重新開始，所以放在 effect 裡
  const pendingSlower = useRef(false);
  useEffect(() => {
    if (!pendingSlower.current) return;
    pendingSlower.current = false;
    practiceRef.current.restart();
  }, [rate]);
  function slowerAgain() {
    if (slowerRate === undefined) return;
    pendingSlower.current = true;
    chooseRate(slowerRate);
  }

  // 右上角那一組就是換手：鋼琴試聽跟跟彈用同一隻手。吉他、烏克麗麗沒有左右手，聽全部。
  useEffect(() => {
    if (practice.instrument !== 'piano') {
      if (listenHand !== 'both') chooseListenHand('both');
      return;
    }
    if (practice.method === 'both' || practice.method === 'right' || practice.method === 'left') {
      if (listenHand !== practice.method) chooseListenHand(practice.method);
    }
  }, [practice.instrument, practice.method, listenHand]);

  /** 有 TAB 捲軸（吉他、烏克麗麗開著瀑布）時指板可以收起來；沒有捲軸時指板一直在 */
  const fretboardFoldable = !!stringInstrument && views.has('fall');
  const theme = useTheme();
  const fretboardShown = !fretboardFoldable || fretboardOn;
  const toggleFretboard = () => {
    const next = !fretboardOn;
    setFretboardOn(next);
    saveShowFretboard(next);
  };
  const fretboardToggle = (
    <button type="button" className="fretboard-fold-toggle" aria-pressed={fretboardOn} onClick={toggleFretboard}>
      {t.showFretboard}
    </button>
  );
  /**
   * 指板亮的格子：跟彈時是等你彈的那一組，還沒跟彈時是這一拍在這把琴上要彈的音。
   * 位置用整首的指法（practice.fingering），跟 TAB 捲軸、「等你彈」的文字一樣。
   */
  const fretSpots = (() => {
    if (!stringInstrument) return [];
    if (practice.on) {
      const step = practice.practice?.current;
      return step ? fretSpotsFor(practice.fingering, step.time, step.pitches, stringInstrument, practice.open) : [];
    }
    const group = soundingGroup(stageNotes, bgPosition);
    if (!group) return [];
    return fretSpotsFor(practice.fingering, group[0].start, [...new Set(group.map((n) => n.pitch))], stringInstrument, practice.open);
  })();
  // 沒跟彈時正在響的音也標成「現在」，綠色只留給跟彈時彈對的音
  const fretHit = practice.on ? practice.practice?.hit : undefined;
  /** 指板上淡淡標出下一組，手可以先移過去（瀑布看得到後面，指板只看得到現在） */
  const fretNext = (() => {
    if (!stringInstrument) return [];
    if (practice.on) {
      const step = practice.practice?.steps[practice.practice.idx + 1];
      return step ? fretSpotsFor(practice.fingering, step.time, step.pitches, stringInstrument, practice.open) : [];
    }
    if (practice.fingering) return nextGroupSpots(practice.fingering, bgPosition);
    return fretSpotsFor(null, null, nextPitches(stageNotes, bgPosition), stringInstrument, practice.open);
  })();
  /** 鋼琴練習頁把練習設定放在舞台上面一列；轉譜頁（要跟原音對照）與 TAB 指彈頁放在檢視列旁邊 */
  const setupOnTop = original === null && practice.instrument === 'piano';
  /** 照原譜時，跟同時的音按不下去的音數（照樣要彈，TAB 上另外標出來） */
  const unplacedCount = stringInstrument ? (practice.fingering?.unplaced.size ?? 0) : 0;

  /** 結果卡上的錯音：A–B 圈住那一拍，並跳到循環開頭。練習還開著就走練習的 seek（會重來這一輪） */
  function jumpToMiss(at: number) {
    const steps = practice.practice?.steps ?? [];
    const i = steps.findIndex((s) => Math.abs(s.waitAt - at) < 1e-4);
    const step = i >= 0 ? steps[i] : null;
    const next = step && i + 1 < steps.length ? steps[i + 1].time : null;
    const noteEnd = step ? stepNoteEnd(stageNotes, step) : at;
    const range = loopAroundMiss(step?.waitAt ?? at, next, noteEnd, duration);
    setMarkA(range.a);
    setMarkB(range.b);
    seek(range.a);
  }

  /** 譜上拖出來的循環；null = 取消 */
  function chooseLoop(range: { a: number; b: number } | null) {
    setMarkA(range?.a ?? null);
    setMarkB(range?.b ?? null);
    // 播放線不在範圍裡才跳過去：正在彈的那一段不要被打斷
    if (range && (position < range.a || position >= range.b)) seek(range.a);
  }

  /** 熱度條上點一段：A–B 設在那一段，跳到開頭 */
  function loopSection(s: { start: number; end: number }) {
    setMarkA(s.start);
    setMarkB(s.end);
    seek(s.start);
  }

  // 從「今天練什麼」連過來：放在每首的上次設定（songPrefsKey）與清循環的 effect 後面，才不會被蓋掉。只在打開時做一次
  useEffect(() => {
    if (!spot) return;
    if (spot.part && instrumentInfo(practice.instrument).methods.some((m) => m.id === spot.part) && !fixedMethod) practice.chooseMethod(spot.part);
    if (spot.mode) practice.chooseMode(spot.mode);
    const section = practiceLoop.sections[spot.section];
    if (section) loopSection(section);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function stepRate(dir: -1 | 1) {
    const next = PLAYBACK_RATES[PLAYBACK_RATES.indexOf(rate) + dir];
    if (next !== undefined) chooseRate(next);
  }

  function stepZoom(dir: -1 | 1) {
    const next = STAGE_ZOOMS[STAGE_ZOOMS.indexOf(stageZoom) + dir];
    if (next !== undefined) changeZoom(next);
  }

  function stepFall(dir: -1 | 1) {
    const next = FALL_SPEEDS[FALL_SPEEDS.indexOf(fallSpeed) + dir];
    if (next === undefined) return;
    setFallSpeed(next);
    saveFallSpeed(next);
  }

  const rateIdx = PLAYBACK_RATES.indexOf(rate);
  const fallIdx = FALL_SPEEDS.indexOf(fallSpeed);
  const zoomIdx = STAGE_ZOOMS.indexOf(stageZoom);

  const gearRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDialogElement>(null);
  const focusStaffRef = useRef<HTMLDivElement>(null);
  /** 專注版面譜放大的倍數（CSS zoom）：盒子高度 ÷ 譜原本的高度，最多 FOCUS_STAFF_MAX_SCALE */
  const [staffZoom, setStaffZoom] = useState(1);
  const staffZoomRef = useRef(1);

  function choosePracticeView(v: PracticeView) {
    setPracticeView(v);
    savePracticeView(v);
  }

  function enterFocus() {
    setFocusPref(true);
    if (!full) void toggleFull();
  }

  function closeDrawer() {
    if (drawerRef.current?.open) drawerRef.current.close();
    if (!drawerOpenRef.current) return;
    setDrawerOpen(false);
    gearRef.current?.focus();
  }

  function leaveFocus() {
    setDrawerOpen(false);
    setFocusPref(false);
  }

  // 抽屜跟著 drawerOpen 開關；離開專注版面時抽屜也一起收掉
  useEffect(() => {
    if (!focus) {
      if (drawerOpen) setDrawerOpen(false);
      return;
    }
    const d = drawerRef.current;
    if (!d) return;
    if (drawerOpen && !d.open) d.showModal();
    else if (!drawerOpen && d.open) d.close();
  }, [focus, drawerOpen]);

  // 專注版面：量譜的盒子（CSS 決定的高度）和譜現在的高度，算出放大倍數。兩個都用畫面上的大小，比例不受外層縮放影響。
  // 看得到幾拍由 StaffView 自己的疏密顧（focus），這裡只顧寬度：放大後譜至少還有 FOCUS_MIN_WIDTH 寬，窄的視窗不要只剩譜號
  useLayoutEffect(() => {
    if (!focus) {
      staffZoomRef.current = 1;
      setStaffZoom(1);
      return;
    }
    const box = focusStaffRef.current;
    if (!box) return;
    const apply = () => {
      const inner = box.querySelector('.focus-staff-zoom');
      if (!(inner instanceof HTMLElement) || !inner.querySelector('.staff-view')) return;
      const r = box.getBoundingClientRect();
      const cur = staffZoomRef.current;
      const natural = inner.getBoundingClientRect().height / cur;
      if (!(r.height > 0) || !(natural > 0)) return;
      const max = Math.max(1, Math.min(FOCUS_STAFF_MAX_SCALE, r.width / FOCUS_MIN_WIDTH));
      const next = staffBoxScale(r.height, natural, max);
      if (Math.abs(next - cur) < 0.012) return;
      staffZoomRef.current = next;
      setStaffZoom(next);
    };
    apply();
    // 盒子變了（視窗大小）或譜變了（延後載入的五線譜出現、加線讓譜變高）都重算
    const ro = new ResizeObserver(apply);
    ro.observe(box);
    const inner = box.querySelector('.focus-staff-zoom');
    if (inner) ro.observe(inner);
    return () => ro.disconnect();
  }, [focus, practiceView === 'fall']);

  /**
   * 每一小節從第幾秒開始（鋼琴練習頁：現在第幾小節、循環這一小節）。和譜上拖出來的循環用同一套：
   * 檔案常比最後一個音長一點，譜上沒畫出來的小節不算。最後一個時間是曲子的結尾
   */
  const barLines = useMemo(() => {
    if (!startScreen) return [];
    const last = buildScore(stageNotes, scoreTiming).at(-1);
    return barBounds(scoreTiming, duration, last ? beatToSec(scoreTiming, (last.start + last.length) / 4) : undefined);
  }, [!startScreen, stageNotes, scoreTiming, duration]); // eslint-disable-line react-hooks/exhaustive-deps
  const barTimes = barLines.slice(0, -1);

  const metroToggle = (
    <label className="small">
      <input
        type="checkbox"
        checked={metro}
        onChange={(e) => {
          player().unlock();
          setMetro(e.target.checked);
          saveMetronome(e.target.checked);
        }}
      />{' '}
      {t.metronome}
    </label>
  );

  const seekEl = (
        <div className={`seek-wrap${practiceLoop.mastery.length ? ' has-sections' : ''}`}>
          {duration > 0 && markA !== null && (
            <span className="seek-mark" style={{ left: `${(markA / duration) * 100}%` }}>
              A
            </span>
          )}
          {duration > 0 && markB !== null && (
            <span className="seek-mark seek-mark-b" style={{ left: `${(markB / duration) * 100}%` }}>
              B
            </span>
          )}
          {loop && duration > 0 && (
            <span
              className="seek-loop"
              style={{ left: `${(loop.a / duration) * 100}%`, width: `${((loop.b - loop.a) / duration) * 100}%` }}
            />
          )}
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
            onChange={(e) => scrubTo(Number(e.target.value))}
            onPointerUp={endScrub}
            onPointerCancel={endScrub}
            onBlur={endScrub}
          />
          <SectionStrip loop={practiceLoop} duration={duration} range={loop} onPick={loopSection} />
        </div>
  );

  // ── 播放列與檢視列的零件：每一種版面自己排，同一個控制只寫一次 ──
  const timeEl = (
        <span className="time">
          {fmtTime(position)} / {fmtTime(duration)}
        </span>
  );
  const volumeEl = (
        <label className="vol small">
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
  );
  const outEl = hub.outputId !== null && (
          <label className="out-mode small">
            {t.output}
            <select className="midi-select" value={outMode} onChange={(e) => changeOutMode(e.target.value as OutMode)}>
              {OUT_MODES.map((m) => (
                <option key={m} value={m}>
                  {t.outModes[m]}
                </option>
              ))}
            </select>
          </label>
        );
  const pianoNote = (
    <>
        {piano === 'loading' && <span className="muted small">{t.pianoLoading}</span>}
        {piano === 'failed' && <span className="muted small">{t.pianoFailed}</span>}
    </>
  );
  const transportTools = (
        <div className="transport-tools">
          <span className="tool-group">
            <span className="tool-label">{t.loop}</span>
            <span className="loop-marks">
              <button type="button" className={markA !== null ? 'on' : ''} onClick={() => setMarkA(position)} aria-label={markA !== null ? `A ${fmtTime(markA)}` : t.setMark('A')}>
                A{markA !== null ? ` ${fmtTime(markA)}` : ''}
              </button>
              <button type="button" className={markB !== null ? 'on' : ''} onClick={() => setMarkB(position)} aria-label={markB !== null ? `B ${fmtTime(markB)}` : t.setMark('B')}>
                B{markB !== null ? ` ${fmtTime(markB)}` : ''}
              </button>
              <button type="button" onClick={() => { setMarkA(null); setMarkB(null); }} disabled={markA === null && markB === null}>
                {t.clearLoop}
              </button>
            </span>
          </span>
          <span className="tool-group">
            <span className="tool-label">{t.practice}</span>
            {(!practice.on || stringStart) && metroToggle}
            <label className="small" title={t.countInHint}>
              <input
                type="checkbox"
                checked={countInOn}
                onChange={(e) => {
                  player().unlock();
                  setCountInOn(e.target.checked);
                  saveCountIn(e.target.checked);
                }}
              />{' '}
              {t.countIn}
            </label>
            <CoachToggle loop={practiceLoop} />
            <span className="semi-step" title={t.transposeHint}>
              <span className="tool-label">{t.transpose}</span>
              <button type="button" onClick={() => chooseSemi(semitones - 1)} disabled={semitones <= -12} aria-label={t.semitoneDown}>
                −
              </button>
              <span className="semi-value">{semitones === 0 ? '0' : semitones > 0 ? `+${semitones}` : String(semitones)}</span>
              <button type="button" onClick={() => chooseSemi(semitones + 1)} disabled={semitones >= 12} aria-label={t.semitoneUp}>
                ＋
              </button>
            </span>
            {semitones !== 0 && <span className="muted small">{t.transposed}</span>}
          </span>
        </div>
  );
  const viewToggles = (
        <span className="toggle-group" role="group" aria-label={t.viewsLabel}>
          {VIEWS.map((v) => {
            // 吉他、烏克麗麗：同一個開關換成 TAB 捲軸（瀑布對著琴鍵畫，TAB 對著弦）
            const tab = v === 'fall' && stringInstrument !== null;
            if (focus) {
              // 專注版面：五線譜一定開、卷簾不顯示；瀑布另外記（不改一般畫面的檢視開關）
              const fixed = v !== 'fall';
              return (
                <label key={v} title={fixed ? t.focusFixedView : t.focusFallView}>
                  <input
                    type="checkbox"
                    checked={v === 'fall' ? focusFall : v === 'staff'}
                    disabled={fixed}
                    onChange={() => {
                      choosePracticeView(focusFall ? 'staff' : 'both');
                    }}
                  />{' '}
                  {t.views[v]}
                </label>
              );
            }
            return (
              <label key={v} title={tab ? t.tabLaneHint : undefined}>
                <input type="checkbox" checked={views.has(v)} onChange={() => toggleView(v)} /> {tab ? t.tabLane : t.views[v]}
              </label>
            );
          })}
        </span>
  );
  const scoreButton = (
        <button className="btn score-btn" onClick={() => setScoreOpen(true)}>
          <Icon name="score" size={16} /> {t.fullScore}
        </button>
  );
  const speedStep = (
          <span className="stage-step" role="group" aria-label={t.speedLabel}>
            <span className="tool-label">{t.speed}</span>
            <button type="button" onClick={() => stepRate(-1)} disabled={rateIdx <= 0} aria-label={t.slower}>
              －
            </button>
            <span className={`step-value${playRate !== rate ? ' auto' : ''}`} title={playRate !== rate ? t.speedingUp : undefined}>
              {rateText(playRate)}
            </span>
            <button type="button" onClick={() => stepRate(1)} disabled={rateIdx >= PLAYBACK_RATES.length - 1} aria-label={t.faster}>
              ＋
            </button>
          </span>
  );
  const zoomStep = (
          <span className="stage-step" role="group" aria-label={t.zoomLabel}>
            <span className="tool-label">{t.zoom}</span>
            <button type="button" onClick={() => stepZoom(-1)} disabled={zoomIdx <= 0} aria-label={t.zoomOut}>
              －
            </button>
            <span className="step-value">{stageZoom === 1 ? t.zoomNormal : `${Math.round(stageZoom * 100)}%`}</span>
            <button type="button" onClick={() => stepZoom(1)} disabled={zoomIdx >= STAGE_ZOOMS.length - 1} aria-label={t.zoomIn}>
              ＋
            </button>
          </span>
  );
  const fullButton = (
          <button type="button" className={full ? 'on' : ''} aria-pressed={full} onClick={() => void toggleFull()}>
            {full ? t.exitFullscreen : t.fullscreen}
          </button>
  );
  const fallSpeedEl = (focus ? focusFall : views.has('fall')) && (
          <span
            className="stage-controls fall-speed"
            role="group"
            aria-label={stringInstrument ? t.laneSpeedLabel : t.fallSpeedLabel}
            title={stringInstrument ? t.laneSpeedHint : t.fallSpeedHint}
          >
            <span className="stage-step">
              <span className="fall-label">{stringInstrument ? t.laneSpeed : t.fallSpeed}</span>
              <button type="button" onClick={() => stepFall(-1)} disabled={fallIdx <= 0} aria-label={t.fallSlower}>
                －
              </button>
              <span className="step-value">×{fallSpeed}</span>
              <button type="button" onClick={() => stepFall(1)} disabled={fallIdx >= FALL_SPEEDS.length - 1} aria-label={t.fallFaster}>
                ＋
              </button>
            </span>
            {!stringInstrument && (
              <label
                className="fall-fx"
                title={
                  fallSimple && fallFx === 'auto'
                    ? t.simpleFxAutoHint
                    : t.simpleFxHint
                }
              >
                <input
                  type="checkbox"
                  checked={fallSimple}
                  onChange={(e) => {
                    const next = e.target.checked ? 'simple' : 'full';
                    setFallFx(next);
                    saveFallEffects(next);
                  }}
                />{' '}
                {t.simpleFx}{fallSimple && fallFx === 'auto' && <span className="muted">{t.simpleFxAuto}</span>}
              </label>
            )}
          </span>
        );

  /** 播放列與檢視列，排在舞台上面。TAB 指彈頁用上面同一批零件自己排（stringLayout） */
  const transport = (
    <>
      <div className="player-bar">
        <div className="player-main">
        <button className="play" onClick={togglePlay} aria-label={running ? t.pause : t.play}>
          <PianoIcon name={running ? 'pause' : 'play'} />
        </button>
        {timeEl}
        {seekEl}
        {volumeEl}
        {original && (
          <>
            <span className="toggle-group" role="group" aria-label={t.content}>
              <label>
                <input type="checkbox" checked={mixSynth} onChange={(e) => setMixSynth(e.target.checked)} /> {t.contentResult}
              </label>
              <label>
                <input type="checkbox" checked={mixOrig} onChange={(e) => setMixOrig(e.target.checked)} /> {t.contentOriginal}
              </label>
            </span>
            <span className="muted small">{t.contentHint}</span>
          </>
        )}
        {outEl}
        {pianoNote}
        </div>
        {transportTools}
      </div>
      <div className="view-bar">
        {viewToggles}
        <span className="view-bar-end">
        {!setupOnTop && <PracticeSetup state={practice} />}
        {!practice.on && (
          <button
            className="btn practice-btn"
            onClick={() => {
              player().unlock();
              practice.start();
            }}
            title={
              practice.counting
                ? t.cancelCountInHint
                : practice.instrument === 'piano'
                  ? t.playAlongPianoHint
                  : t.playAlongStringHint
            }
          >
            {practice.counting ? t.cancelCountIn : t.playAlong}
          </button>
        )}
        {practice.counting && <span className="muted small">{t.counting}</span>}
        {scoreButton}
        <span className="stage-controls" title={t.sizeHint}>
          {speedStep}
          <span className="stage-step-gap" aria-hidden="true" />
          {zoomStep}
          {fullButton}
        </span>
        {playRate !== 1 && original && <span className="muted small">{t.noOriginalAtSpeed}</span>}
        {fallSpeedEl}
        {!stringInstrument && (
          <span
            className="stage-controls note-names"
            role="group"
            aria-label={t.noteNames}
            title={t.noteNamesHint}
          >
            <span className="names-label">{t.noteNames}</span>
            {NOTE_NAMES.map((value) => (
              <button
                key={value}
                type="button"
                className={noteNames === value ? 'on' : ''}
                aria-pressed={noteNames === value}
                aria-label={t.noteNameOptions[value].label}
                onClick={() => {
                  setNoteNames(value);
                  saveNoteNames(value);
                }}
              >
                {t.noteNameOptions[value].text}
              </button>
            ))}
          </span>
        )}
        {!stringInstrument && (
          <span className="stage-controls piano-fingers">
            <button
              type="button"
              className={fingerOn ? 'on' : ''}
              aria-pressed={fingerOn}
              title={t.fingersHint}
              onClick={() => {
                setFingerOn(!fingerOn);
                savePianoFingering(!fingerOn);
              }}
            >
              {t.fingers}
            </button>
          </span>
        )}
        </span>
      </div>
    </>
  );
  /** 改指法：只在停著的時候（開始前、暫停、練完）。打開著時換成看那一組 */
  const [placeView, setPlaceView] = useState<PlaceView | null>(null);
  const canEditPlaces = !!stringStart && !running && !practice.counting && !stringStart.prepareOpen;
  const viewedGroup = placeView?.view === 'edit' ? practice.fingering?.groups[placeView.group] : undefined;
  /** 跟彈暫停時只移動 TAB 捲軸看到的地方，練到哪裡、成績都不動 */
  const peeking = !!viewedGroup && practice.on;
  const lanePosition = peeking ? viewedGroup.start : bgPosition;
  function showPlace(v: PlaceView | null) {
    setPlaceView(v);
    const g = v?.view === 'edit' ? practice.fingering?.groups[v.group] : undefined;
    if (g && !practice.on) seek(g.start);
  }
  function editPlaceOf(note: Note) {
    const group = tabPlaces.groups.findIndex((g) => g.includes(note));
    if (group >= 0) showPlace({ view: 'edit', group, note, back: false });
  }
  function openPlaces() {
    if (tabPlaces.findings.length || !tabPlaces.groups.length) return setPlaceView({ view: 'list' });
    // 沒有要看的：直接改現在這一組（跟彈時是等你彈的那一組）
    const at = practice.practice?.current?.time ?? position;
    const i = Math.max(0, tabPlaces.groups.filter((g) => g[0].start <= at + 1e-3).length - 1);
    showPlace({ view: 'edit', group: i, note: tabPlaces.groups[i].reduce((a, b) => (b.pitch > a.pitch ? b : a)), back: false });
  }
  const placesButton = stringStart && (
    <button type="button" className="tab-tools-btn" onClick={openPlaces} disabled={!canEditPlaces} aria-haspopup="dialog" data-testid="tab-places" data-findings={tabPlaces.findings.length}>
      {tabPlaces.findings.length > 0 && <Icon name="warn" size={18} />}
      {tabPlaces.findings.length > 0 ? t.hardPlaces(tabPlaces.findings.length) : t.editPlaces}
    </button>
  );
  /** 指法從哪裡來、有幾個音按不下去（吉他、烏克麗麗） */
  const fingeringNotes = stringInstrument && (
    <>
      <span className="muted small fingering-source" role="status">
        {practice.fileFingering
          ? practice.fileFingers
            ? t.fingeringFromFile
            : t.placesFromFile
          : fingeringFor && semitones !== 0 ? t.fingeringTransposed : t.fingeringComputed}
      </span>
      {unplacedCount > 0 && (
        <span className="muted small" role="status">
          {t.unplaced(unplacedCount, instrumentName(practice.instrument))}
        </span>
      )}
    </>
  );
  /** 播放列、檢視開關、樂器：平常排在舞台上面，專注版面整組搬進設定抽屜（同一份，不會出現兩次） */
  const controls = (
    <>
      {setupOnTop && (
        // 練哪隻手與模式放在最上面自己一列（鋼琴練習頁）：切換時下面的按鈕不會跑位
        <div className="practice-pick">
          <PracticeSetup state={practice} />
        </div>
      )}
      {stringInstrument && <div className="practice-pick">{fingeringNotes}</div>}
      {transport}
    </>
  );
  const staffEl = (
    <Suspense fallback={<div className="roll staff staff-loading muted small">{t.staffLoading}</div>}>
      <StaffView
        notes={stageNotes}
        timing={scoreTiming}
        duration={duration}
        position={bgPosition}
        onSeek={seek}
        onBpm={timing && !timing.assumed ? undefined : setBpm}
        practice={practice.practice}
        fitToBox={full && !focus}
        fingers={pianoFingers}
        noteNames={noteNames === 'solfege' ? 'solfege' : 'letter'}
        focus={focus}
        loop={inPractice ? loop : undefined}
        onLoop={inPractice ? chooseLoop : undefined}
      />
    </Suspense>
  );
  // 鍵盤條亮的鍵：這一組要彈的、已經彈對的。Practice 的內容會變、物件不變，所以每次重畫都重新取（PianoKeyboard 比對內容，沒變不重畫琴鍵）
  const focusKeys = focus ? { target: new Set(practice.practice?.current?.pitches ?? []), hit: practice.practice?.hit ?? new Set<number>() } : null;
  const steps = practice.practice?.steps.length ?? 0;
  const progress = rich(t.progress((text) => <b>{text}</b>, Math.min((practice.practice?.idx ?? 0) + 1, steps), steps));

  // 實體琴正在按的鍵只重畫鍵盤和瀑布，不重畫整頁
  const keyboardEl = (
      <LiveKeys>{(live) => <PianoKeyboard
        notes={stageNotes}
        position={bgPosition}
        live={live}
        wrong={practice.wrong}
        names={keyNames}
        strip={focus}
        practiceKeys={focusKeys}
        above={
          (focus ? focusFall : views.has('fall')) ? (
            <Waterfall
              notes={stageNotes}
              position={bgPosition}
              pxPerSec={fallPxPerSec}
              live={live}
              practice={practice.practice}
              waiting={practice.waiting}
              paused={scoreOpen}
              quiet={quiet}
              running={running}
              effects={fallFx}
              onAutoSimple={onFallAutoSimple}
              labels={nameLabels}
              pedal={songPedal}
              fingers={pianoFingers}
            />
          ) : undefined
        }
      />}</LiveKeys>
  );
  const scoreEl = scoreOpen && (
        <Suspense fallback={<div className="score-overlay"><div className="score-busy muted">{t.scoreLoading}</div></div>}>
          <FullScore
            notes={stageNotes}
            timing={scoreTiming}
            title={stringInstrument ? t.scoreTitle(title ?? null, instrumentName(stringInstrument), t.methods[practice.method]) : title}
            duration={duration}
            position={position}
            playing={running}
            onTogglePlay={togglePlayRef}
            onSeek={seek}
            onClose={closeScore}
            onBpm={timing && !timing.assumed ? undefined : setBpm}
            instrument={practice.instrument}
          />
        </Suspense>
      );

  if (startScreen) {
    const stepper = (text: string, i: number, last: number, step: (dir: -1 | 1) => void): Stepper => ({ text, canDown: i > 0, canUp: i < last, step });
    const pianoControls: PianoControls = {
      practice,
      coach: practiceLoop,
      rate: stepper(rateText(rate), rateIdx, PLAYBACK_RATES.length - 1, stepRate),
      sound: {
        volume,
        setVolume: (v) => {
          setVolume(v);
          saveVolume(v);
        },
        metronome: {
          on: metro,
          set: (on) => {
            player().unlock();
            setMetro(on);
            saveMetronome(on);
          },
        },
        countIn: {
          on: countInOn,
          set: (on) => {
            player().unlock();
            setCountInOn(on);
            saveCountIn(on);
          },
        },
        out: hub.outputId !== null ? { value: outMode, options: OUT_MODES.map((id) => ({ id, label: t.outModes[id] })), choose: (id) => changeOutMode(id as OutMode) } : null,
        note: piano === 'loading' ? t.pianoLoading : piano === 'failed' ? t.pianoFailed : null,
      },
      view: {
        practiceView: { value: practiceView, options: PRACTICE_VIEWS.map((v) => [v, t.practiceViews[v]]), choose: choosePracticeView },
        songViews: VIEWS.map((v) => ({ id: v, label: t.views[v], on: views.has(v), toggle: () => toggleView(v) })),
        noteNames: {
          value: noteNames,
          options: NOTE_NAMES.map((v) => [v, t.noteNameOptions[v].text, t.noteNameOptions[v].label]),
          choose: (v) => {
            setNoteNames(v);
            saveNoteNames(v);
          },
        },
        fingers: {
          on: fingerOn,
          set: (on) => {
            setFingerOn(on);
            savePianoFingering(on);
          },
        },
        dynamics: {
          on: dynamicsOn,
          set: (on) => {
            setDynamicsOn(on);
            saveDynamicsFeedback(on);
          },
        },
        fallSpeed: stepper(`×${fallSpeed}`, fallIdx, FALL_SPEEDS.length - 1, stepFall),
        simpleFx: {
          on: fallSimple,
          auto: fallSimple && fallFx === 'auto',
          set: (on) => {
            const next = on ? 'simple' : 'full';
            setFallFx(next);
            saveFallEffects(next);
          },
        },
        zoom: stepper(stageZoom === 1 ? t.zoomNormal : `${Math.round(stageZoom * 100)}%`, zoomIdx, STAGE_ZOOMS.length - 1, stepZoom),
      },
      method: {
        transpose: { text: semitones > 0 ? `+${semitones}` : String(semitones), canDown: semitones > -12, canUp: semitones < 12, step: (dir) => chooseSemi(semitones + dir) },
      },
      input: { mic: startScreen.mic, trial: startScreen.trial, connected: hub.inputId !== null, change: startScreen.changeInput, openDevices: startScreen.openDevices },
    };
    const barAt = (sec: number) => Math.max(0, barTimes.filter((t) => t <= sec + 1e-3).length - 1);
    const bar = barAt(position);
    const where: StagePlace = barTimes.length ? { bar: bar + 1, bars: barTimes.length } : { time: fmtTime(position) };
    const looping: LoopRange | null = !loop
      ? null
      : barTimes.length
        ? { from: barAt(loop.a) + 1, to: barAt(loop.b - 0.01) + 1 }
        : { time: `${fmtTime(loop.a)}–${fmtTime(loop.b)}` };
    const settings = <PianoSettings open={settingsOpen} onClose={() => setSettingsOpen(false)} controls={pianoControls} />;
    return (
      <div
        ref={stageRef}
        className={`preview pf-root${inPractice ? ' practice-focus pf-stage' : ''}${inPractice && focusFall ? ' focus-with-fall' : ''}${scoreOpen ? ' score-open' : ''}`}
        data-testid={inPractice ? 'practice-stage' : 'song-page'}
        style={{ ['--stage-zoom' as string]: String(stageZoom) }}
      >
        {inPractice ? (
          <>
            <div className="pf-top" role="group" aria-label={t.playAlong}>
              <div className="focus-progress" aria-hidden="true" data-sec={position.toFixed(2)}>
                <i style={{ width: `${duration ? (Math.min(position, duration) / duration) * 100 : 0}%` }} />
              </div>
              <button type="button" className="pf-square" onClick={() => (pauseOpen ? resume() : setPauseOpen(true))} disabled={!practice.on || finished} aria-label={pauseOpen ? t.resumePractice : t.pausePractice}>
                <PianoIcon name={pauseOpen ? 'play' : 'pause'} />
              </button>
              <div className="pf-title">
                <strong>{title || t.playAlong}</strong>
                <span>{t.runSummary(practice.mode === 'rhythm', practice.hand, rateText(playRate), looping)}</span>
              </div>
              {practice.trial && (
                <span className="trial-badge" aria-label={t.trialLabel}>
                  {t.trial}
                </span>
              )}
              <CoachStatus loop={practiceLoop} />
              {hub.inputId !== null && <PianoTools canMonitor={false} />}
              {startScreen.inputLight}
              <span className="pf-where">
                {'time' in where ? where.time : t.barOf(where.bar, where.bars)}
                <small>{progress}</small>
              </span>
            </div>
            <div className="stage-views">
              {practiceView !== 'fall' && (
                <div className="focus-staff" ref={focusStaffRef}>
                  <div className="focus-staff-zoom" style={{ zoom: staffZoom }}>
                    {staffEl}
                  </div>
                </div>
              )}
              {practice.counting ? (
                <div className="practice-caption" role="status">
                  {t.counting}
                </div>
              ) : (
                <PracticeCaption state={practice} fingers={pianoFingers} noteName={practiceNoteName} />
              )}
              {keyboardEl}
            </div>
            {pauseOpen && !finished && (
              <PianoPause
                controls={pianoControls}
                where={where}
                loop={looping}
                canDrag={practiceView !== 'fall'}
                onResume={resume}
                onRestart={() => {
                  setPauseOpen(false);
                  practice.restart();
                }}
                onLoopHere={() => barTimes.length && chooseLoop({ a: barTimes[bar], b: barLines[bar + 1] })}
                onClearLoop={() => chooseLoop(null)}
                onSettings={() => setSettingsOpen(true)}
                onSong={startScreen.toSong}
                onChangeSong={startScreen.changeSong}
              />
            )}
            {finished && practice.practice && (
              <div className="pf-result">
                {LessonRun && <LessonRun practice={practice} />}
                <PracticeResult
                  state={practice}
                  spotRestarts
                  stats={practice.practice.stats(performance.now())}
                  songKey={practiceKey}
                  songTitle={title}
                  spots={practice.practice.missSpots()}
                  onSpot={(at) => {
                    jumpToMiss(at);
                    setRunTick((n) => n + 1);
                  }}
                  slower={{ rate: slowerRate === undefined ? null : rateText(slowerRate), onClick: slowerAgain }}
                  extra={
                    <TakeCompare
                      practice={practice.practice}
                      sessionId={practice.sessionId}
                      take={practice.take}
                      notes={stageNotes}
                      songPedal={songPedal}
                      onSpot={jumpToMiss}
                      dynamics={
                        dynamicsOn
                          ? {
                              bars: barLines,
                              guessed: velocityGuessed,
                              onBars: (range) => {
                                loopSection(range);
                                setRunTick((n) => n + 1);
                              },
                            }
                          : undefined
                      }
                    />
                  }
                />
                <div className="pf-result-foot">
                  <button type="button" className="pf-btn" onClick={startScreen.toSong} title={t.toSongHint} aria-keyshortcuts="Escape">
                    {t.toSong}
                    <EscHint />
                  </button>
                  <button type="button" className="pf-btn" onClick={startScreen.changeSong}>
                    <PianoIcon name="list" />
                    {t.changeSong}
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <PianoSongPage
            title={title ?? ''}
            info={looping ? t.infoWithLoop(startScreen.info, looping) : startScreen.info}
            controls={pianoControls}
            inputLight={startScreen.inputLight}
            actions={startScreen.actions}
            onBack={startScreen.toLibrary}
            onStart={startAs}
            onFullScore={() => setScoreOpen(true)}
            onSettings={() => setSettingsOpen(true)}
            player={
              <>
                <button type="button" className="pf-square" data-playing={running || undefined} onClick={() => void togglePlay()} aria-label={running ? t.pause : t.play}>
                  <PianoIcon name={running ? 'pause' : 'play'} />
                </button>
                <span className="time">
                  {fmtTime(position)} / {fmtTime(duration)}
                </span>
                {seekEl}
              </>
            }
            preview={
              <div className="stage-fit">
                <div className="stage-views">
                  {views.has('staff') && staffEl}
                  {views.has('roll') && <PianoRoll notes={stageNotes} duration={duration} position={bgPosition} follow={running} onSeek={seek} />}
                  {keyboardEl}
                </div>
              </div>
            }
          />
        )}
        {settings}
        {scoreEl}
      </div>
    );
  }

  // ── TAB 指彈頁：上面一列狀態、弦、（暫停時）一條選單、最下面的控制列 ──
  const stringSettingsOpen = !!stringStart?.settings.open;
  const settingsButton = stringStart && (
    <button type="button" className="tab-tools-btn" aria-expanded={stringSettingsOpen} onClick={() => stringStart.settings.setOpen(!stringSettingsOpen)} data-testid="tab-tools">
      <PianoIcon name="settings" />
      {stringSettingsOpen ? t.lessSettings : t.moreSettings}
    </button>
  );
  const practiceActions = (
    <span className="practice-actions">
      <button
        type="button"
        className="btn"
        onClick={() => {
          setStringHeld(false);
          practice.restart();
        }}
      >
        {t.restart}
      </button>
      <button type="button" className="btn" onClick={endStrings} title={t.endHint} aria-keyshortcuts="Escape">
        {t.end}
        <EscHint />
      </button>
    </span>
  );
  const stringTop = stringStart && (
    // 狀態燈 → 練法與模式 → 開始前準備卡（打開時它的「開始練習」就是開始鍵）或開始鍵；跟彈時只剩一列
    <div className="string-start" data-testid="string-start">
      {practice.on ? (
        <StringPracticeBar state={practice} status={stringPhase === 'done' ? stringStart.status : stringStart.playStatus} fretboardHidden={!fretboardShown} hearing={stringStart.listening}>
          {stringPhase === 'play' && fretboardFoldable && !stringStart.listening && fretboardToggle}
          {stringPhase === 'done' && practiceActions}
          {stringPhase === 'done' && placesButton}
          {stringPhase === 'done' && settingsButton}
        </StringPracticeBar>
      ) : (
        <>
          {stringStart.status}
          {placesButton}
          {settingsButton}
          <div className="practice-pick string-start-setup">
            <PracticeSetup state={practice} brief={!stringSettingsOpen} />
          </div>
        </>
      )}
      {stringStart.prepare({ start: startStrings, watch: watchStrings })}
      {!practice.on && !stringStart.prepareOpen && (
        <div className="string-start-go">
          <button
            type="button"
            className="btn primary lg"
            onClick={startStrings}
            data-testid="tab-start"
            title={practice.mode === 'rhythm' ? t.startRhythmHint : t.startWaitHint}
          >
            {practice.counting ? (
            t.cancelCountIn
          ) : (
            <>
              <Icon name="play" size={18} /> {t.startMode(practice.mode === 'rhythm')}
            </>
          )}
          </button>
          <span className="muted small">
            {practice.counting
              ? t.counting
              : practice.mode === 'rhythm'
                ? t.rhythmNote
                : t.waitNote}
          </span>
        </div>
      )}
      {!practice.on && loop && (
        <p className="small string-start-note" role="note" data-testid="tab-loop-note">
          {rich(
            t.loopNote(fmtTime(loop.a), fmtTime(loop.b), (text) => (
              <button type="button" className="link-btn" onClick={() => chooseLoop(null)}>
                {text}
              </button>
            )),
          )}
        </p>
      )}
      {!practice.on && practice.mode === 'rhythm' && stringStart.noMic && (
        <p className="small string-start-note" role="note" data-testid="tab-rhythm-needs-mic">
          {rich(
            t.rhythmNeedsMic((text) => (
              <button type="button" className="link-btn" onClick={stringStart.openPrepare}>
                {text}
              </button>
            )),
          )}
        </p>
      )}
    </div>
  );
  const stringSettings = stringStart && stringSettingsOpen && stringPhase !== 'play' && (
    <div className="string-settings" role="group" aria-label={t.moreSettings}>
      {transportTools}
      <div className="view-bar">
        {viewToggles}
        <span className="view-bar-end">
          {practice.on && <PracticeSetup state={practice} />}
          {scoreButton}
          <span className="stage-controls">
            {zoomStep}
            {!full && fullButton}
          </span>
          {fallSpeedEl}
        </span>
      </div>
      <div className="string-settings-more">
        {outEl}
        {volumeEl}
        <CoachStatus loop={practiceLoop} />
        {practice.on && !practice.rhythm && <PlayerPicker players={practice.players} />}
      </div>
    </div>
  );
  /** 指法來源平常收著，跟設定一起看；開始前有按不下去的音時一定要看得到 */
  const stringFingering = stringStart && (
    <div className="practice-pick" hidden={!stringSettings && !(unplacedCount > 0 && (stringPhase === 'ready' || stringPhase === 'done'))}>
      {fingeringNotes}
    </div>
  );
  const stringPause = stringStart && stringPhase === 'pause' && (
    <section className="string-pause" aria-label={t.pause}>
      <strong className="string-pause-title">{t.paused}</strong>
      {practiceActions}
      {placesButton}
      {settingsButton}
      <span className="string-pause-tools">{stringStart.pauseTools}</span>
    </section>
  );
  const stringBar = stringStart && (
    <div className="player-bar">
      <button type="button" className="play" onClick={() => void togglePlay()} aria-label={running ? t.pause : t.play}>
        <PianoIcon name={running ? 'pause' : 'play'} size={26} />
      </button>
      {timeEl}
      {seekEl}
      {volumeEl}
      {pianoNote}
      <span className="stage-controls">
        {speedStep}
        {full && fullButton}
      </span>
    </div>
  );

  return (
    <div
      ref={stageRef}
      className={`preview${scoreOpen ? ' score-open' : ''}${full ? ' stage-full' : ''}${focus ? ' practice-focus' : ''}${focus && focusFall ? ' focus-with-fall' : ''}`}
      style={{ ['--stage-zoom' as string]: String(stageZoom) }}
      data-string-phase={stringPhase ?? undefined}
    >
      {stringStart ? (
        <>
          {stringTop}
          {stringPhase !== 'pause' && stringSettings}
          {stringPhase !== 'pause' && stringFingering}
        </>
      ) : focus ? (
        // 專注版面的頂列：暫停、曲名、第幾組、設定。其他控制都在設定抽屜裡
        <div className="focus-top" role="group" aria-label={t.playAlong}>
          <div className="focus-progress" aria-hidden="true">
            <i style={{ width: `${duration ? (Math.min(position, duration) / duration) * 100 : 0}%` }} />
          </div>
          <button type="button" className="focus-round" onClick={() => void togglePlay()} aria-label={running ? t.pausePractice : t.resumePractice}>
            <PianoIcon name={running ? 'pause' : 'play'} />
          </button>
          <div className="focus-title">
            <strong>{title || t.playAlong}</strong>
            <small className="muted">{t.focusMode(practice.mode === 'rhythm', practice.hand)}</small>
          </div>
          <span className="focus-chip focus-step">{progress}</span>
          <span className="focus-chip focus-opt" title={t.speedLabel}>
            {rateText(playRate)}
          </span>
          <button
            type="button"
            ref={gearRef}
            className="focus-round"
            aria-label={t.settings}
            aria-haspopup="dialog"
            aria-expanded={drawerOpen}
            title={t.settingsHint}
            onClick={() => setDrawerOpen(true)}
          >
            <PianoIcon name="settings" />
          </button>
        </div>
      ) : (
        controls
      )}

      <div className="stage-slot">
      <div className="stage-fit">
      {practice.on && !focus && !stringStart && (
        <PracticeBar
          state={practice}
          inputConnected={hub.inputId !== null}
          fretboardHidden={!fretboardShown}
          fingers={pianoFingers}
          noteName={practiceNoteName}
          tools={
            <>
              {metroToggle}
              <CoachStatus loop={practiceLoop} />
              {hub.inputId !== null && <PianoTools canMonitor={false} />}
              {focusReady && (
                <button type="button" className="btn" onClick={enterFocus} title={t.focusHint}>
                  {t.focus}
                </button>
              )}
            </>
          }
        />
      )}
      {/* 自動加速循環時不出成績卡（循環包含最後一組時每一輪都會練完，不要每一輪都記一筆） */}
      {practice.practice?.finished && !practiceLoop.engaged && LessonRun && <LessonRun practice={practice} />}
      {practice.practice?.finished && !practiceLoop.engaged && (
        <PracticeResult
          state={practice}
          stats={practice.practice.stats(performance.now())}
          songKey={practiceKey}
          songTitle={title}
          spots={practice.practice.missSpots()}
          onSpot={jumpToMiss}
          slower={stringStart ? { rate: slowerRate === undefined ? null : rateText(slowerRate), onClick: slowerAgain } : undefined}
          extra={
            practice.instrument === 'piano' && (
              <TakeCompare
                practice={practice.practice}
                sessionId={practice.sessionId}
                take={practice.take}
                notes={stageNotes}
                songPedal={songPedal}
                onSpot={jumpToMiss}
              />
            )
          }
        />
      )}
      <div className="stage-views">
      {focus ? (
        // 譜佔掉頂列、提示、鍵盤以外的高度，整個放大（zoom）填滿：符頭、譜號、播放線一起變大
        <div className="focus-staff" ref={focusStaffRef}>
          <div className="focus-staff-zoom" style={{ zoom: staffZoom }}>
            {staffEl}
          </div>
        </div>
      ) : (
        views.has('staff') && staffEl
      )}
      {!focus && views.has('roll') && <PianoRoll notes={stageNotes} duration={duration} position={bgPosition} follow={running} onSeek={seek} />}

      {stringInstrument && views.has('fall') && (
        // 光軌：彈中的音浮到 TAB 捲軸上方的弧上（可以收起來）
        <LightTrail
          instrument={stringInstrument}
          notes={stageNotes}
          fingering={practice.fingering}
          sections={practiceLoop.sections}
          position={lanePosition}
          practice={practice.practice}
          paused={scoreOpen}
          hitPx={laneHitX}
          compact={stringPhase === 'play'}
        />
      )}
      {stringInstrument && views.has('fall') && (
        // 吉他、烏克麗麗：TAB 捲軸在瀑布的位置，指板在鍵盤的位置
        <TabLane
          instrument={stringInstrument}
          notes={stageNotes}
          fingering={practice.fingering}
          position={lanePosition}
          pxPerSec={fallPxPerSec}
          practice={practice.practice}
          waiting={practice.waiting}
          paused={scoreOpen}
          method={practice.method}
          sections={practiceLoop.sections}
          onHitLine={setLaneHitX}
          compact={stringPhase === 'play'}
          onPick={canEditPlaces ? editPlaceOf : undefined}
          peeking={peeking}
        />
      )}
      {fretboardFoldable && stringPhase !== 'play' && (
        // 指板收起來時只留一條開關；點格子是沒有麥克風或琴時的彈法，所以收起來時寫出來
        <div className={`fretboard-fold${fretboardOn ? '' : ' is-off'}`} style={stringInstrument ? (stageVars(stringInstrument, theme) as CSSProperties) : undefined}>
          <span className="fretboard-fold-note">
            {fretboardOn ? t.fretboardOpen : t.fretboardFolded}
          </span>
          {fretboardToggle}
        </div>
      )}
      {focus && <PracticeCaption state={practice} fingers={pianoFingers} noteName={practiceNoteName} />}
      {stringInstrument ? (
        fretboardShown && (
          <Fretboard
            instrument={stringInstrument}
            spots={fretSpots}
            nextSpots={fretNext}
            hit={fretHit}
            wrong={practice.on ? practice.wrong : undefined}
            fileFingers={practice.fileFingers}
          />
        )
      ) : (
        keyboardEl
      )}
      </div>
      </div>
      </div>
      {stringPhase === 'pause' && stringFingering}
      {stringPhase === 'pause' && stringSettings}
      {stringPause}
      {stringBar}
      {stringStart && stringInstrument && (
        <PlaceEditor
          state={tabPlaces}
          view={placeView}
          setView={showPlace}
          instrument={stringInstrument}
          open={practice.open}
          capo={capo}
          fmtTime={fmtTime}
          onPlayFrom={practice.on ? seek : null}
        />
      )}
      {focus && (
        // 設定抽屜：原本舞台上面那幾列與練習列整組搬進來。showModal 讓焦點留在裡面，Esc 關掉後焦點回到設定鍵
        <dialog ref={drawerRef} className="focus-drawer" aria-label={t.settings} onClose={closeDrawer}>
          <div className="focus-drawer-head">
            <strong>{t.settings}</strong>
            <button type="button" className="btn" onClick={closeDrawer} autoFocus>
              {t.close}
            </button>
          </div>
          {controls}
          <PracticeBar
            state={practice}
            inputConnected={hub.inputId !== null}
            fingers={pianoFingers}
            noteName={practiceNoteName}
            label={t.playAlongOptions}
            tools={
              <>
                {metroToggle}
                <CoachStatus loop={practiceLoop} />
                {hub.inputId !== null && <PianoTools canMonitor={false} />}
              </>
            }
          />
          <KeyboardLegend />
          <p className="muted small focus-drawer-note">
            {t.focusNote}
          </p>
          <button type="button" className="btn" onClick={leaveFocus}>
            {t.leaveFocus}
          </button>
        </dialog>
      )}
      {scoreEl}
    </div>
  );
}
