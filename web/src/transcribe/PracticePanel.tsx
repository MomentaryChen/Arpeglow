import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import type { Note } from './engine';
import { midiHub } from './midiAccess';
import { uuid } from '../api';
import { buildSteps, Practice, type Hand, type PracticeStats } from '@arpeglow/midi-core/practice';
import { WaitClock } from '@arpeglow/midi-core/waitClock';
import { carryAcrossWrap, CARRY_WINDOW_SEC } from '@arpeglow/midi-core/practiceLoop';
import {
  calibrationClicks,
  estimateLatency,
  parseCalibration,
  parseRhythmLevel,
  PIANO_CALIBRATION,
  PIANO_LATENCY_KEY,
  PIANO_LATENCY_OPTIONS,
  PIANO_LATENCY_RANGE,
  PIANO_RHYTHM_LEVEL_KEY,
  findOnset,
  MIC_PITCH_LAG_SEC,
  MIC_POLL_MARGIN_SEC,
  MIC_UNCALIBRATED_EXTRA_MS,
  RhythmPractice,
  STRING_RHYTHM_LEVEL_KEY,
  STRING_RHYTHM_LEVELS,
  type LatencyCalibration,
  type RhythmLevel,
  type RhythmStepResult,
  type TimingVerdict,
} from '@arpeglow/midi-core/rhythm';
import { getAudioContext } from './audio';
import { scheduleClick, setSafeClicks } from './metronome';
import { micMockEnabled, micPitchState, startMic, stopMic, suppressMicMonitor } from './micPitch';
import { MicError, startListening, type ListenHandle } from '../chords/listenMic';
import { scheduleSafeClick } from '../chords/listenClick';
import {
  CALIBRATION as MIC_CALIBRATION,
  DEFAULT_LATENCY as MIC_LATENCY_OPTIONS,
  LATENCY_KEY as MIC_LATENCY_KEY,
  parseCalibration as parseMicCalibration,
} from '../chords/listenTiming';
import { bestRate, saveRhythmScore, scoreFrom, type RhythmScore, type StringPart } from './rhythmScores';
import { saveWaitScore, waitScoreFrom } from './waitScores';
import { notePracticeActivity } from '../practiceTimer';
import { TakeRecorder } from '@arpeglow/midi-core/takeCompare';
import { notesForHand } from './listenHand';
import {
  arrangeForPractice,
  instrumentInfo,
  practiceHand,
  stringInstrument,
  type FretSpot,
  type InstrumentId,
  type PracticeMethod,
} from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import { Icon } from '../components/Icon';
import { fmtMs, PlayerPicker, PracticeRecord, usePlayers } from './PracticeScores';
import { fretSpotLabel } from './Fretboard';
import { Link } from '../router';
import { stepFingers } from './pianoFingers';
import { fingerSong, fretSpotsFor, initialStringMethod, stageNotesFor, type Fingering, type StringMethod } from './instrumentNotes';
import { useStringOpen } from '../ukuleleStrings';
import { useCloudSynced } from '../sync/status';
import { countsTowardScore } from './pianoInput';

const HAND_KEY = 'yt2midi.practiceHand';
const STRING_METHOD_KEY = 'yt2midi.practiceStringMethod';
const MODE_KEY = 'yt2midi.practiceMode';
/** 節奏模式的伴奏選擇，單手與雙手各記一份（隱私權政策會列出） */
const BACKING_KEY = 'yt2midi.pianoRhythmBacking';
/** 吉他、烏克麗麗選的模式（等待／節奏），跟鋼琴的 MODE_KEY 分開：鋼琴練過節奏的人換到吉他仍從等待開始（隱私權政策會列出） */
const STRING_MODE_KEY = 'yt2midi.stringPracticeMode';
/** 吉他、烏克麗麗節奏模式的伴奏：不播／整首（隱私權政策會列出） */
const STRING_BACKING_KEY = 'yt2midi.stringRhythmBacking';

/** 節奏模式的伴奏：不播／播另一隻手（只練一隻手時）／整首 */
export type RhythmBacking = 'off' | 'other' | 'all';
interface BackingPrefs {
  /** 只練一隻手時 */
  one: RhythmBacking;
  /** 兩手都練時（沒有「另一隻手」） */
  both: Exclude<RhythmBacking, 'other'>;
}
/** 預設：只練一隻手時播另一隻手（像有人幫你彈伴奏）；兩手都練時不播（整首都是你要彈的音，播了就是蓋過你） */
const DEFAULT_BACKING: BackingPrefs = { one: 'other', both: 'off' };
export const LEVEL_TEXT: Record<RhythmLevel, string> = { loose: '寬鬆', standard: '標準', strict: '嚴格' };
const LEVEL_HINT: Record<RhythmLevel, string> = {
  loose: '差 ±120 ms 以內算準',
  standard: '差 ±80 ms 以內算準',
  strict: '差 ±50 ms 以內算準',
};
/** 吉他、烏克麗麗（麥克風）的窗口比較寬，數字照 STRING_RHYTHM_LEVELS */
const STRING_LEVEL_HINT: Record<RhythmLevel, string> = {
  loose: `差 ±${STRING_RHYTHM_LEVELS.loose.toleranceMs} ms 以內算準`,
  standard: `差 ±${STRING_RHYTHM_LEVELS.standard.toleranceMs} ms 以內算準`,
  strict: `差 ±${STRING_RHYTHM_LEVELS.strict.toleranceMs} ms 以內算準`,
};

function loadBacking(): BackingPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(BACKING_KEY) ?? 'null') as Partial<BackingPrefs> | null;
    return {
      one: v?.one === 'off' || v?.one === 'other' || v?.one === 'all' ? v.one : DEFAULT_BACKING.one,
      both: v?.both === 'off' || v?.both === 'all' ? v.both : DEFAULT_BACKING.both,
    };
  } catch {
    return DEFAULT_BACKING;
  }
}

function loadLevel(key = PIANO_RHYTHM_LEVEL_KEY): RhythmLevel {
  try {
    return parseRhythmLevel(localStorage.getItem(key));
  } catch {
    return 'standard';
  }
}

function loadStringBacking(): 'off' | 'all' {
  try {
    return localStorage.getItem(STRING_BACKING_KEY) === 'all' ? 'all' : 'off';
  } catch {
    return 'off';
  }
}

/** 跟彈的模式：等待（停在下一組等你彈對）／節奏（不停，照速度往下播，判早、準、晚） */
export type PracticeMode = 'wait' | 'rhythm';
/** 節奏模式從頭開始（或暫停後繼續）時，第一組至少離現在這麼久（真實秒），手才來得及放上去 */
const RHYTHM_LEAD_SEC = 1.5;
/** 判漏彈前多等這麼久（秒，再加上延遲）：晚一點才送到的按鍵還算得到 */
const RHYTHM_POLL_MARGIN_SEC = 0.03;

export const VERDICT_TEXT: Record<TimingVerdict, string> = { onTime: '準', early: '早了', late: '晚了', missed: '漏彈' };
const fmtDelta = (ms: number) => `${ms > 0 ? '+' : ms < 0 ? '−' : '±'}${Math.abs(ms)} ms`;

function loadMode(key = MODE_KEY): PracticeMode {
  try {
    if (localStorage.getItem(key) === 'rhythm') return 'rhythm';
  } catch {}
  return 'wait';
}

function loadLatency(): LatencyCalibration | null {
  try {
    return parseCalibration(localStorage.getItem(PIANO_LATENCY_KEY), PIANO_LATENCY_RANGE);
  } catch {
    return null;
  }
}

/**
 * 麥克風的延遲：跟和弦「聽我彈」共用同一份校準（yt2midi.chordLatency）。兩邊都是同一個起音偵測器（listenOnset）、
 * 同一個 AudioContext 時鐘，量的是同一段「喇叭出聲 → 你聽到 → 撥弦 → 麥克風收到」，所以這份數字直接適用；
 * 跟鋼琴按鍵的 yt2midi.pianoLatency 分開
 */
function loadMicLatency(): LatencyCalibration | null {
  try {
    return parseMicCalibration(localStorage.getItem(MIC_LATENCY_KEY));
  } catch {
    return null;
  }
}

/** 吉他、烏克麗麗節奏模式的麥克風（起音偵測）：off／開啟中／在聽／打不開 */
export type MicListenState = { status: 'off' | 'starting' | 'on' } | { status: 'error'; message: string };

/** 還沒校準時的估計：瀏覽器回報的音訊輸出延遲（ms）。拿不到就是 0 */
function deviceLatencyMs(): number {
  try {
    const ctx = getAudioContext() as AudioContext & { outputLatency?: number };
    const out = Number.isFinite(ctx.outputLatency) ? (ctx.outputLatency as number) : 0;
    const base = Number.isFinite(ctx.baseLatency) ? ctx.baseLatency : 0;
    return Math.round((out + base) * 1000);
  } catch {
    return 0;
  }
}

/**
 * 輸入事件的時間（performance.now() 的毫秒，MIDI 事件的 timeStamp）→ AudioContext 的時鐘（秒）。
 * 用「現在」這一對時間換算，不用 handler 收到事件的時間。timeStamp 不合理（0、差太多）時才用現在。
 */
function stampToCtx(ctx: AudioContext, stamp: number): number {
  const now = performance.now();
  const ts = stamp > 0 && Math.abs(now - stamp) < 2000 ? stamp : now;
  return ctx.currentTime - (now - ts) / 1000;
}

/** 節奏模式的時鐘對照：ctx 時間 ctxAt 是歌曲時間 songAt，之後照 rate 往下走（ctxAt 之前停在 songAt）。節拍器、伴奏也對在這上面 */
interface RhythmClock {
  ctxAt: number;
  songAt: number;
  rate: number;
}

export type CalibrationState =
  | { phase: 'idle' }
  | { phase: 'running'; taps: number; total: number }
  | { phase: 'done'; ms: number }
  | { phase: 'failed'; reason: 'tooFew' | 'unsteady' };
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
/** 放開一個鍵。回傳畫面要不要重畫：拿掉了錯音的紅色，或放開了按著的長音（五線譜的光帶停止填色） */
function releaseKey(p: Practice, pitch: number): boolean {
  const wasHeld = p.held.has(pitch);
  return p.release(pitch) || wasHeld;
}
const noteName = (p: number) => `${NAMES[p % 12]}${Math.floor(p / 12) - 1}`;
/** 「等你彈」音名後面的建議手指，例如 C4（1）；沒有就不標 */
const fingerMark = (f: number | undefined) => (f ? `（${f}）` : '');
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
  /**
   * 節奏模式：現在聽得到拍子（節拍器開著）。聽得到才扣延遲校準：校準量的是「喇叭出聲 → 你聽到 → 按鍵」，
   * 節拍器關著時是看瀑布彈，畫面沒有這段聲音延遲，扣了反而每一下都會偏早。沒給就當聽得到。
   * 伴奏也是聲音參考，見 synthAudibleRef
   */
  audibleRef?: { current: boolean };
  /**
   * 節奏模式的伴奏會從喇叭出聲（伴奏一律用內建音色、不送到外接琴，見 MidiPreview 的 backingLocal）。
   * 出聲時伴奏就是你跟著彈的聲音，一樣要扣延遲；不出聲時跟看畫面一樣不扣。沒給就當會出聲
   */
  synthAudibleRef?: { current: boolean };
  /** 有勾預備拍時，開始練習前先響一個小節。回傳預備拍之後那一拍的 AudioContext 時間（節奏模式從那一拍開始走） */
  countInRef: { current: (() => Promise<number | void>) | null };
  /** 這一頁練哪種樂器（由頁面決定：/midi、/transcribe 是鋼琴，/tab 是網站目前的吉他或烏克麗麗）。頁面上不能換 */
  instrument?: InstrumentId;
  /** 原曲樂器（上傳的 MIDI 從音色猜；轉譜的曲子用轉譜時選的來源樂器）。吉他、烏克麗麗沒選過練法時拿來決定預設練法 */
  sourceInstrument?: InstrumentId | null;
  /** 固定照原譜練、不顯示練法的選擇（TAB 檔：本來就是這把琴的譜） */
  fixedMethod?: boolean;
  /** 外面給的指法（TAB 檔自己的弦與品）。回 null 就用程式推算的 */
  fingeringFor?: ((notes: Note[]) => Fingering | null) | null;
  /**
   * 一輪結束（回到 A、練完、或拖動／重新開始／結束前）時呼叫，統計還沒清掉：段落熟練度與自動加速看這一輪的結果（practiceLoop.ts）。
   * 每一輪只呼叫一次。range 是當時的 A–B
   */
  onPassEnd?: { current: PassEndHandler | null };
  /**
   * 鋼琴練習頁選了「螢幕鍵盤／電腦鍵盤（試玩）」：可以練，但不算分（不存分數、節奏成績、段落熟練度）。
   * 沒選試玩時，這一輪只要有一個音是用螢幕或電腦鍵盤按的，這一輪也當試玩（pianoInput.ts 的 countsTowardScore）。只管鋼琴
   */
  trial?: boolean;
}

/** loop：播到 B 回到 A；end：練完最後一組；leave：拖動、重新開始、換手換模式、結束練習 */
export type PassEndReason = 'loop' | 'end' | 'leave';
export type PassEndHandler = (p: Practice, reason: PassEndReason, range: { a: number; b: number } | null) => void;

/**
 * 跟彈練習的狀態與時鐘：播放位置由這裡推進（不經過 Player，不發聲），停在下一組音等使用者在琴上彈對。
 * 輸入來自 midiHub 的 MIDI 輸入裝置。
 */
export function usePractice({ notes, duration, position, setPosition, stopPlayback, rateRef, loopRef, countInRef, instrument = 'piano', sourceInstrument = null, fixedMethod = false, fingeringFor = null, audibleRef, synthAudibleRef, onPassEnd, trial = false }: Options) {
  const [on, setOn] = useState(false);
  const [running, setRunning] = useState(false);
  const [counting, setCounting] = useState(false);
  const [hand, setHand] = useState<Hand>(loadHand);
  const [mode, setMode] = useState<PracticeMode>(loadMode);
  /** 吉他、烏克麗麗的模式，跟鋼琴分開記 */
  const [stringMode, setStringMode] = useState<PracticeMode>(() => loadMode(STRING_MODE_KEY));
  const [level, setLevel] = useState<RhythmLevel>(() => loadLevel());
  const levelRef = useRef(level);
  /** 吉他、烏克麗麗的判定寬嚴，跟鋼琴分開記（窗口也不同，見 STRING_RHYTHM_LEVELS） */
  const [stringLevel, setStringLevel] = useState<RhythmLevel>(() => loadLevel(STRING_RHYTHM_LEVEL_KEY));
  const stringLevelRef = useRef(stringLevel);
  const [stringBacking, setStringBacking] = useState<'off' | 'all'>(loadStringBacking);
  const [micLatency, setMicLatency] = useState<LatencyCalibration | null>(loadMicLatency);
  const [micListen, setMicListen] = useState<MicListenState>({ status: 'off' });
  const [backingPrefs, setBackingPrefs] = useState<BackingPrefs>(loadBacking);
  const [latency, setLatency] = useState<LatencyCalibration | null>(loadLatency);
  // 音訊還沒開始（頁面剛載入）時瀏覽器多半回報 0：選節奏模式、開始練習時再讀一次
  const [deviceMs, setDeviceMs] = useState(deviceLatencyMs);
  const [calibration, setCalibration] = useState<CalibrationState>({ phase: 'idle' });
  const [micIgnored, setMicIgnored] = useState(false);
  /** 節奏模式的拍點對照（給節拍器對齊樂譜的拍子、伴奏跟著播）；等待模式是 null。rate 是對照用的速度 */
  const [pulseAnchor, setPulseAnchor] = useState<RhythmClock | null>(null);
  // 換一首曲子元件會重新掛載，這裡每首曲子算一次
  const [initialMethod] = useState(() => initialStringMethod(loadStringMethod(), instrument, sourceInstrument));
  const piano = instrument === 'piano';
  /** 鋼琴與吉他、烏克麗麗各記各的模式。吉他、烏克麗麗的節奏模式用麥克風聽 */
  const effectiveMode: PracticeMode = piano ? mode : stringMode;
  const modeRef = useRef(effectiveMode);
  modeRef.current = effectiveMode;
  const latencyMs = latency?.ms ?? deviceMs;
  /** 節奏模式的伴奏（照這次選的手）。等待模式沒有；吉他、烏克麗麗沒有「另一隻手」，只有不播／整首 */
  const backing: RhythmBacking = effectiveMode !== 'rhythm' ? 'off' : !piano ? stringBacking : hand === 'both' ? backingPrefs.both : backingPrefs.one;
  const backingNotes = useMemo(() => {
    if (backing === 'off') return null;
    if (backing === 'all' || hand === 'both' || !piano) return notes;
    const other = notesForHand(notes, hand === 'right' ? 'left' : 'right');
    return other.length ? other : null;
  }, [backing, hand, notes, piano]);
  /**
   * 這次按鍵要扣的延遲（ms）：聽得到聲音參考才扣。節拍器開著，或伴奏從喇叭出聲（你會跟著伴奏的聲音彈，
   * 聽到的比排定的晚一段輸出延遲，跟節拍器一樣）。兩者都沒有時是看瀑布彈，不扣。判斷仍只看你的按鍵
   */
  const latencyApplied = (audibleRef?.current ?? true) || (backingNotes !== null && (synthAudibleRef?.current ?? true));
  const latencyRef = useRef(latencyMs);
  latencyRef.current = latencyApplied ? latencyMs : 0;
  /** 麥克風的延遲（ms）：校準過用校準的；沒有就用裝置回報的輸出延遲再加上麥克風輸入與偵測的估計 */
  const micLatencyMs = micLatency?.ms ?? deviceMs + MIC_UNCALIBRATED_EXTRA_MS;
  /**
   * 麥克風這條路一定有輸入與起音偵測的延遲，所以就算沒有聲音參考（看畫面彈）也要扣，只是不扣喇叭輸出那一段。
   * 鋼琴按鍵沒有這段，照舊（latencyRef）
   */
  const micLatencyRef = useRef(micLatencyMs);
  micLatencyRef.current = latencyApplied ? micLatencyMs : Math.max(0, micLatencyMs - deviceMs);
  /** 最近聽到的起音（AudioContext 秒，還沒扣延遲）：麥克風的音高 note on 找回它是哪一下彈的 */
  const onsetsRef = useRef<number[]>([]);
  /** 校準中：起音交給校準 */
  const micCalibRef = useRef<((t: number) => void) | null>(null);
  /** 練習中開著的起音偵測（吉他、烏克麗麗的節奏模式） */
  const listenRef = useRef<ListenHandle | null>(null);
  /** 起音偵測已經在聽了。還沒好之前節奏模式的時鐘先停著（不然開麥克風、等權限的那段時間會被判成漏彈） */
  const micReadyRef = useRef(false);
  /** 時鐘是在麥克風還沒好的時候對的：好了之後從目前位置重新對 */
  const needsAnchorRef = useRef(false);
  const clockRef = useRef<RhythmClock | null>(null);
  const runningRef = useRef(false);
  const calibratingRef = useRef<(() => void) | null>(null);
  const [stringMethod, setStringMethod] = useState<StringMethod>(fixedMethod ? 'original' : initialMethod);
  const handRef = useRef(hand);
  const instrumentRef = useRef(instrument);
  instrumentRef.current = instrument;
  /** 空弦音高（烏克麗麗低音 G 時 4 弦是 G3）；吉他、鋼琴是 undefined */
  const open = useStringOpen(instrument);
  const openRef = useRef(open);
  openRef.current = open;
  const stringMethodRef = useRef(stringMethod);
  const countToken = useRef(0);
  const ref = useRef<Practice | null>(null);
  /** 每次開始（含重新開始、換手、拖動進度）一個新的 id：練完存分數時用來去重 */
  const sessionRef = useRef('');
  /** 已經回報過結束的那一輪（sessionRef 的 id） */
  const passReported = useRef('');
  /** 節奏模式最近按的鍵（ctx 是減掉延遲後的 AudioContext 秒）：循環回到 A 時帶進新的一輪 */
  const recentPresses = useRef<{ pitch: number; ctx: number; velocity: number; touch: boolean }[]>([]);
  const players = usePlayers(on);
  /** 這一輪有沒有用螢幕或電腦鍵盤按過音（鋼琴：這一輪就不算分）。換一輪（sessionRef 換了）就清掉 */
  const screenUsedRef = useRef(false);
  const [screenUsed, setScreenUsed] = useState(false);
  const trialRef = useRef(trial);
  trialRef.current = trial;
  /** 換一輪：新的 id，螢幕鍵盤的標記清掉（之前要先 endPass，讓那一輪照它自己的標記算） */
  function newSession() {
    sessionRef.current = uuid();
    screenUsedRef.current = false;
    setScreenUsed(false);
  }
  /** 現在這一輪算不算分（給 onPassEnd 的段落熟練度用；讀 ref，不等重畫） */
  const counts = () => countsTowardScore(instrumentRef.current, trialRef.current, screenUsedRef.current);
  /** 這一輪實際彈的音與踏板（練完「看對照」用，只在記憶體）。換一輪（session 換了）自己清空 */
  const [takeRec] = useState(() => new TakeRecorder());
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const posRef = useRef(position);
  posRef.current = position;
  /** 等待模式的時鐘：練習的位置（waitClock.at）和畫面的位置（position）分開，畫面平順地跟上（waitClock.ts） */
  const [waitClock] = useState(() => new WaitClock());
  /** 練到哪（歌曲秒）。等待模式的畫面可能還在追，換手、換模式重新開始時要用這個，不然會回到剛彈完的那一組 */
  const practicePos = () => (ref.current && !(ref.current instanceof RhythmPractice) ? waitClock.at : posRef.current);
  /** 上一輪 effect 看到的 notes。參照沒變就不要重開（StrictMode 會讓 effect 再跑一次） */
  const seenNotes = useRef(notes);
  // 事件處理用：永遠是最新的值
  const latest = useRef({ notes, duration, setPosition, stopPlayback });
  latest.current = { notes, duration, setPosition, stopPlayback };
  runningRef.current = running;

  /**
   * 節奏模式：把時鐘對在 songAt。ctxAt 有給（預備拍之後的那一拍）就從那時候開始走；
   * 沒給就從現在開始，但下一組離現在不到 RHYTHM_LEAD_SEC 時先停一下，手才來得及放上去。
   */
  function anchor(songAt: number, ctxAt?: number) {
    const p = ref.current;
    if (!(p instanceof RhythmPractice)) {
      clockRef.current = null;
      setPulseAnchor(null);
      return;
    }
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    setDeviceMs(deviceLatencyMs());
    const rate = Math.max(0.25, rateRef.current);
    p.setRate(rate);
    let at = ctxAt;
    if (at === undefined) {
      const next = p.current;
      const gap = next ? (next.time - songAt) / rate : Infinity;
      at = ctx.currentTime + 0.05 + Math.max(0, RHYTHM_LEAD_SEC - gap);
    }
    clockRef.current = { ctxAt: at, songAt, rate };
    setPulseAnchor({ ctxAt: at, songAt, rate });
    needsAnchorRef.current = instrumentRef.current !== 'piano' && !micReadyRef.current;
  }

  /**
   * 節奏模式回到 A：剛好在回去之前按、循環裡的組用不到的鍵（例如 A 的第一組提早一點彈）換到新的時鐘，交給新的一輪。
   * old 是回到 A 之前的時鐘對照；呼叫前新的一輪已經 seek、anchor 好
   */
  function carryPresses(p: RhythmPractice, old: RhythmClock, range: { a: number; b: number }, now: number) {
    const c = clockRef.current;
    const recent = recentPresses.current.filter((x) => now - x.ctx <= CARRY_WINDOW_SEC);
    recentPresses.current = [];
    if (!c || !recent.length) return;
    const olds = recent.map((x) => ({ ...x, song: old.songAt + (x.ctx - old.ctxAt) * old.rate }));
    for (const x of carryAcrossWrap(p, olds, range)) {
      const t = c.songAt + (x.ctx - c.ctxAt) * c.rate;
      const kind = p.play(x.pitch, t, false).kind;
      // 帶進新的一輪的鍵也記進這一輪的對照（sessionRef 已經是新的一輪）
      if (kind !== 'ignored') takeRec.press(sessionRef.current, x.pitch, t, x.velocity, kind, performance.now(), 1, x.touch);
    }
  }

  /** 按鍵的 timeStamp → 歌曲時間（減掉延遲）。時鐘還沒開始走時可以是負的差，照樣算早 */
  function stampToSong(stamp: number): number | null {
    const c = clockRef.current;
    if (!c) return null;
    const t = stampToCtx(getAudioContext(), stamp) - latencyRef.current / 1000;
    return c.songAt + (t - c.ctxAt) * c.rate;
  }

  // 開發模式給端對端測試：歌曲時間 → 要在 performance.now() 的哪一毫秒按（含延遲）。正式 build 會拿掉
  if (import.meta.env.DEV && typeof window !== 'undefined') {
    (window as unknown as { __rhythmClock?: unknown }).__rhythmClock = {
      songToPerf(sec: number): number | null {
        const c = clockRef.current;
        if (!c) return null;
        const ctx = getAudioContext();
        const t = c.ctxAt + (sec - c.songAt) / c.rate + latencyRef.current / 1000;
        return performance.now() + (t - ctx.currentTime) * 1000;
      },
    };
  }

  /** 這一輪結束：統計清掉之前交給 onPassEnd（同一輪只一次） */
  function endPass(reason: PassEndReason) {
    const p = ref.current;
    if (!p || passReported.current === sessionRef.current) return;
    passReported.current = sessionRef.current;
    onPassEnd?.current?.(p, reason, loopRef.current);
  }

  /** fresh = 按「開始」：停在最後一組之後（剛練完一遍）就從頭，不然一組都不剩 */
  function begin(from: number, downbeat?: number, fresh = false) {
    endPass('leave');
    const cur = latest.current;
    cur.stopPlayback();
    const inst = instrumentRef.current;
    const method: PracticeMethod = inst === 'piano' ? handRef.current : stringMethodRef.current;
    const arranged = arrangeForPractice(cur.notes, inst, method, openRef.current);
    const judgedHand = practiceHand(inst, method);
    const steps = buildSteps(arranged, judgedHand);
    const over = from >= cur.duration - 0.1 || (fresh && steps.length > 0 && from > steps[steps.length - 1].waitAt + 1e-3);
    const start = over ? 0 : from;
    const rhythm = modeRef.current === 'rhythm';
    const p = !rhythm
      ? new Practice(steps, judgedHand, inst === 'piano' ? cur.notes : arranged)
      : inst === 'piano'
        ? new RhythmPractice(steps, judgedHand, cur.notes, levelRef.current, Math.max(0.25, rateRef.current))
        : new RhythmPractice(steps, judgedHand, arranged, stringLevelRef.current, Math.max(0.25, rateRef.current), STRING_RHYTHM_LEVELS);
    p.seek(start);
    ref.current = p;
    newSession();
    posRef.current = start;
    waitClock.jump(start);
    cur.setPosition(start);
    anchor(start, downbeat);
    setMicIgnored(false);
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
      begin(from, undefined, true);
      return;
    }
    setCounting(true);
    let downbeat: number | undefined;
    void count()
      .then((t) => {
        if (typeof t === 'number') downbeat = t;
      })
      .finally(() => {
        if (token !== countToken.current) return;
        setCounting(false);
        setOn(true);
        // 節奏模式：練習從預備拍之後的那一拍開始走
        begin(from, downbeat, true);
      });
  }

  function stop() {
    endPass('leave');
    countToken.current++;
    setCounting(false);
    setOn(false);
    setRunning(false);
    ref.current = null;
    clockRef.current = null;
    setPulseAnchor(null);
  }

  function chooseMode(m: PracticeMode) {
    modeRef.current = m;
    setDeviceMs(deviceLatencyMs());
    if (instrumentRef.current !== 'piano') {
      setStringMode(m);
      remember(STRING_MODE_KEY, m);
    } else {
      setMode(m);
      remember(MODE_KEY, m);
    }
    if (on) begin(practicePos());
  }

  /** 判定的寬嚴。練習中換了就從目前位置重新開始（這一輪的成績用一個等級算） */
  function chooseLevel(lv: RhythmLevel) {
    if (instrumentRef.current !== 'piano') {
      stringLevelRef.current = lv;
      setStringLevel(lv);
      remember(STRING_RHYTHM_LEVEL_KEY, lv);
    } else {
      levelRef.current = lv;
      setLevel(lv);
      remember(PIANO_RHYTHM_LEVEL_KEY, lv);
    }
    if (on && ref.current instanceof RhythmPractice) begin(posRef.current);
  }

  /** 伴奏：單手、雙手各記一份（吉他、烏克麗麗另記一份）。練習中換了不用重新開始，播放那邊會跟著換 */
  function chooseBacking(b: RhythmBacking) {
    if (instrumentRef.current !== 'piano') {
      const v = b === 'all' ? 'all' : 'off';
      setStringBacking(v);
      remember(STRING_BACKING_KEY, v);
      return;
    }
    setBackingPrefs((prev) => {
      const next = handRef.current === 'both' ? { ...prev, both: b === 'other' ? 'off' : b } : { ...prev, one: b };
      remember(BACKING_KEY, JSON.stringify(next));
      return next;
    });
  }

  /** 停止校準（取消或做完）：不再收按鍵，還沒響的嘀嗒停掉 */
  function endCalibration() {
    calibratingRef.current?.();
    calibratingRef.current = null;
  }

  /**
   * 延遲校準：跟著嘀嗒在琴上（或螢幕鍵、電腦鍵）按任一個鍵。前 lead 下抓速度不算，後面 count 下的
   * 「按鍵（換到 AudioContext 時鐘）− 嘀嗒排定的時間」取中位數，就是這台裝置「喇叭出聲 → 你聽到 → 按鍵送到」的偏移。
   * 麥克風聽到的音不算。練習進行中會先暫停。
   */
  function calibrate() {
    if (calibratingRef.current) {
      endCalibration();
      setCalibration({ phase: 'idle' });
      return;
    }
    if (instrumentRef.current !== 'piano') {
      void calibrateMic();
      return;
    }
    setRunning(false);
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const plan = PIANO_CALIBRATION;
    const { lead, counted } = calibrationClicks(ctx.currentTime + 0.4, plan);
    const oscs = [...lead, ...counted].map((t, i) => scheduleClick(ctx, ctx.destination, t, i % 4 === 0));
    const taps: number[] = [];
    const first = counted[0] - PIANO_LATENCY_OPTIONS.maxEarly;
    const off = midiHub().onInput((e, stamp, source) => {
      if (e.type !== 'noteon' || source === 'mic') return;
      const t = stampToCtx(ctx, stamp);
      taps.push(t);
      if (t >= first) setCalibration({ phase: 'running', taps: taps.filter((x) => x >= first).length, total: plan.count });
    });
    const last = counted[counted.length - 1];
    const timer = window.setTimeout(() => {
      endCalibration();
      const r = estimateLatency(counted, taps, PIANO_LATENCY_OPTIONS);
      if (!r.ok) {
        setCalibration({ phase: 'failed', reason: r.reason });
        return;
      }
      const cal: LatencyCalibration = { ms: r.ms, spreadMs: r.spreadMs, used: r.used, at: Date.now() };
      if (cal.ms < PIANO_LATENCY_RANGE.min || cal.ms > PIANO_LATENCY_RANGE.max) {
        setCalibration({ phase: 'failed', reason: 'unsteady' });
        return;
      }
      remember(PIANO_LATENCY_KEY, JSON.stringify(cal));
      if (import.meta.env.DEV) delete (window as unknown as { __pianoCalibration?: unknown }).__pianoCalibration;
      setLatency(cal);
      setCalibration({ phase: 'done', ms: cal.ms });
    }, (last - ctx.currentTime + PIANO_LATENCY_OPTIONS.maxLate + 0.15) * 1000);
    calibratingRef.current = () => {
      off();
      window.clearTimeout(timer);
      for (const o of oscs) {
        try {
          o.stop();
        } catch {
          /* 已經響完 */
        }
      }
    };
    setCalibration({ phase: 'running', taps: 0, total: plan.count });
    // 開發模式給端對端測試：要跟的那幾下嘀嗒在 performance.now() 的哪一毫秒響。正式 build 會拿掉
    if (import.meta.env.DEV) {
      (window as unknown as { __pianoCalibration?: unknown }).__pianoCalibration = {
        clicksPerf: () => counted.map((t) => performance.now() + (t - ctx.currentTime) * 1000),
      };
    }
  }

  /**
   * 吉他、烏克麗麗的延遲校準：跟著嘀嗒撥弦或刷弦，麥克風聽起音（跟和弦「聽我彈」同一套：listenOnset、
   * 70 BPM、聽不到的高頻嘀嗒），結果存在同一個 yt2midi.chordLatency。練習中沒開起音偵測時，校準期間自己開一個
   */
  async function calibrateMic() {
    setRunning(false);
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
    const taps: number[] = [];
    let first = Infinity;
    const plan = MIC_CALIBRATION;
    micCalibRef.current = (t) => {
      taps.push(t);
      if (t >= first) setCalibration({ phase: 'running', taps: taps.filter((x) => x >= first).length, total: plan.count });
    };
    let temp: ListenHandle | null = null;
    let cancelled = false;
    // 先佔住，開麥克風的這段時間再按一次就是取消
    calibratingRef.current = () => {
      cancelled = true;
      micCalibRef.current = null;
      temp?.stop();
    };
    setCalibration({ phase: 'running', taps: 0, total: plan.count });
    if (!listenRef.current) {
      try {
        temp = await startListening(ctx, (o) => micCalibRef.current?.(o.time));
      } catch (e) {
        if (cancelled) return;
        calibratingRef.current = null;
        micCalibRef.current = null;
        setMicListen({ status: 'error', message: e instanceof MicError ? e.message : '無法開啟麥克風。' });
        setCalibration({ phase: 'idle' });
        return;
      }
      if (cancelled) {
        temp.stop();
        return;
      }
    }
    const { lead, counted } = calibrationClicks(ctx.currentTime + 0.6, plan);
    first = counted[0] - MIC_LATENCY_OPTIONS.maxEarly;
    const oscs = [...lead, ...counted].map((t, i) => scheduleSafeClick(ctx, ctx.destination, t, i % 4 === 0));
    const last = counted[counted.length - 1];
    const timer = window.setTimeout(() => {
      endCalibration();
      const r = estimateLatency(counted, taps, MIC_LATENCY_OPTIONS);
      if (!r.ok) {
        setCalibration({ phase: 'failed', reason: r.reason });
        return;
      }
      const cal: LatencyCalibration = { ms: r.ms, spreadMs: r.spreadMs, used: r.used, at: Date.now() };
      const raw = JSON.stringify(cal);
      if (!parseMicCalibration(raw)) {
        setCalibration({ phase: 'failed', reason: 'unsteady' });
        return;
      }
      remember(MIC_LATENCY_KEY, raw);
      setMicLatency(cal);
      setCalibration({ phase: 'done', ms: cal.ms });
    }, (last - ctx.currentTime + MIC_LATENCY_OPTIONS.maxLate + 0.2) * 1000);
    calibratingRef.current = () => {
      micCalibRef.current = null;
      temp?.stop();
      window.clearTimeout(timer);
      for (const o of oscs) {
        try {
          o.stop();
        } catch {
          /* 已經響完 */
        }
      }
    };
  }

  // 離開頁面時停掉校準
  useEffect(() => () => endCalibration(), []);

  function chooseHand(h: Hand) {
    handRef.current = h;
    setHand(h);
    remember(HAND_KEY, h);
    if (on && instrumentRef.current === 'piano') begin(practicePos());
  }

  function chooseMethod(m: PracticeMethod) {
    if (m === 'both' || m === 'right' || m === 'left') {
      chooseHand(m);
      return;
    }
    stringMethodRef.current = m;
    setStringMethod(m);
    remember(STRING_METHOD_KEY, m);
    if (on && instrumentRef.current !== 'piano') begin(practicePos());
  }

  function restart() {
    begin(0);
  }

  // 練習中換了烏克麗麗 4 弦（高音 G ↔ 低音 G）：用新的定弦重新編曲、重新判定
  const openSeen = useRef(open);
  useEffect(() => {
    if (openSeen.current === open) return;
    openSeen.current = open;
    if (on && instrumentRef.current !== 'piano') begin(practicePos());
    // 只在定弦換了的時候跑；begin 用當下那次渲染
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /** 播放 / 暫停鍵 */
  function toggleRun() {
    const p = ref.current;
    if (!p) return;
    if (!running && p.finished && posRef.current >= duration - 0.1) return restart();
    // 節奏模式暫停後繼續：從停下的地方重新對時鐘（下一組太近時先等一下）
    if (!running) anchor(posRef.current);
    setRunning(!running);
  }

  /** 拖動進度、點譜跳轉 */
  function seek(sec: number) {
    const p = ref.current;
    if (!p) return;
    endPass('leave');
    p.seek(sec);
    newSession();
    posRef.current = sec;
    waitClock.jump(sec);
    anchor(sec);
    bump();
  }

  // 曲子換了（例如調轉譜參數）：從目前位置重新開始。
  // notes 參照沒變就跳過：練習頁載入後會在後面的 effect 呼叫 start()，
  // 若這裡再 begin 一次，剛開始的練習會被清掉重來（子元件 effect 先於父元件，同一輪只能開始一次）。
  useEffect(() => {
    if (seenNotes.current === notes) return;
    seenNotes.current = notes;
    if (ref.current) begin(practicePos());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes]);

  // 時鐘：往前走，但停在目前這一組等使用者彈
  useEffect(() => {
    if (!on || !running || effectiveMode !== 'wait') return;
    let id = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const p = ref.current;
      if (!p) return;
      if (p.finished) endPass('end');
      const dt = Math.max(0, (now - last) / 1000);
      last = now;
      const end = latest.current.duration;
      waitClock.tick(p, dt, Math.max(0.25, rateRef.current), end);
      const range = loopRef.current;
      // 回到 A 會清掉這一輪的統計；沒練完的循環不存分數
      if (range && waitClock.at >= range.b - 1e-3) {
        endPass('loop');
        p.seek(range.a);
        newSession();
        waitClock.jump(range.a);
      } else if (waitClock.shown >= end) {
        setRunning(false);
      }
      const pos = waitClock.shown;
      if (pos !== posRef.current) {
        posRef.current = pos;
        latest.current.setPosition(pos);
      }
      if (pos < end) id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [on, running, effectiveMode]);

  // 節奏模式的時鐘：照 AudioContext 的時間往下走，不停。配對範圍過了的組判早、準、晚、漏彈
  useEffect(() => {
    if (!on || !running || effectiveMode !== 'rhythm') return;
    const ctx = getAudioContext();
    let id = 0;
    const loop = () => {
      const p = ref.current;
      let c = clockRef.current;
      if (!(p instanceof RhythmPractice) || !c) return;
      // 吉他、烏克麗麗：麥克風還沒在聽，先停著等（好了會從目前位置重新對時鐘）
      if (needsAnchorRef.current) {
        id = requestAnimationFrame(loop);
        return;
      }
      const now = ctx.currentTime;
      const rate = Math.max(0.25, rateRef.current);
      if (rate !== c.rate) {
        // 換速度：從現在的位置重新對（還在開頭的等待裡就保留等待）
        const songNow = c.songAt + Math.max(0, now - c.ctxAt) * c.rate;
        clockRef.current = c = { ctxAt: Math.max(now, c.ctxAt), songAt: songNow, rate };
        p.setRate(rate);
        setPulseAnchor(c);
      }
      let pos = c.songAt + Math.max(0, now - c.ctxAt) * c.rate;
      const end = latest.current.duration;
      const range = loopRef.current;
      // 吉他、烏克麗麗聽麥克風：音高的 note on 比起音晚 100–200 ms 才到，漏彈要多等一下（MIC_POLL_MARGIN_SEC）
      const lag =
        instrumentRef.current === 'piano'
          ? latencyRef.current / 1000 + RHYTHM_POLL_MARGIN_SEC
          : Math.max(latencyRef.current, micLatencyRef.current) / 1000 + MIC_POLL_MARGIN_SEC;
      if (p.poll(pos - lag * c.rate).length) bump();
      if (p.finished) endPass('end');
      if (range && pos >= range.b - 1e-3) {
        // 回到 A：這一輪的統計清掉重來，時鐘接著走（不再等）。自動加速可能在這裡改速度，anchor 用改過的
        endPass('loop');
        const old = c;
        p.seek(range.a);
        newSession();
        pos = range.a;
        anchor(range.a, now);
        carryPresses(p, old, range, now);
        bump();
      } else if (pos >= end) {
        pos = end;
        p.finish();
        endPass('end');
        setRunning(false);
        bump();
      }
      if (pos !== posRef.current) {
        posRef.current = pos;
        latest.current.setPosition(pos);
      }
      if (pos < end) id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, running, effectiveMode]);

  /** AudioContext 的時間（已扣延遲）→ 歌曲時間。時鐘還沒開始走時可以是負的差，照樣算早 */
  function ctxToSong(t: number): number | null {
    const c = clockRef.current;
    return c ? c.songAt + (t - c.ctxAt) * c.rate : null;
  }

  /** 麥克風聽到一下起音（ctxTime 是 AudioContext 秒，還沒扣延遲）：和弦只看這個判時間 */
  function onMicOnset(ctxTime: number) {
    if (micCalibRef.current) {
      micCalibRef.current(ctxTime);
      return;
    }
    onsetsRef.current = [...onsetsRef.current.filter((t) => ctxTime - t <= 2), ctxTime];
    notePracticeActivity();
    const p = ref.current;
    if (!(p instanceof RhythmPractice) || !runningRef.current || calibratingRef.current) return;
    const t = ctxToSong(ctxTime - micLatencyRef.current / 1000);
    if (t === null) return;
    const r = p.strum(t, micPitchState().held);
    if (r.kind !== 'ignored') bump();
  }

  // 按下開始（含預備拍）就開麥克風：權限的詢問跟開始練習是同一下，預備拍的嘀嗒也換成聽不到的那一種
  const stringRhythm = (on || counting) && !piano && effectiveMode === 'rhythm';
  // 吉他、烏克麗麗的節奏模式：開起音偵測（判時間）與音高偵測（單音判音高），嘀嗒換成麥克風聽不到的那一種
  useEffect(() => {
    if (!stringRhythm) return;
    let dead = false;
    let ownPitch = false;
    setSafeClicks(true);
    suppressMicMonitor(true);
    setMicListen({ status: 'starting' });
    const ctx = getAudioContext();
    void startListening(ctx, (o) => onMicOnset(o.time)).then(
      (h) => {
        if (dead) return h.stop();
        listenRef.current = h;
        micReadyRef.current = true;
        setMicListen({ status: 'on' });
        // 時鐘是在等麥克風的時候對的：從目前位置重新對（下一組太近時先等一下）
        if (needsAnchorRef.current && ref.current instanceof RhythmPractice && runningRef.current) anchor(posRef.current);
        needsAnchorRef.current = false;
      },
      (e) => {
        if (dead) return;
        setMicListen({ status: 'error', message: e instanceof MicError ? e.message : '無法開啟麥克風。' });
        // 聽不到就不要一路判漏彈：停下來
        setRunning(false);
        needsAnchorRef.current = false;
      },
    );
    // 開發用的 micMock（?micmock）自己餵音高：不另外開麥克風，不然沒有聲音的那一路會把餵進來的音蓋掉
    if (micPitchState().status === 'off' && !micMockEnabled()) {
      ownPitch = true;
      void startMic();
    }
    return () => {
      dead = true;
      listenRef.current?.stop();
      listenRef.current = null;
      micReadyRef.current = false;
      needsAnchorRef.current = false;
      onsetsRef.current = [];
      setSafeClicks(false);
      suppressMicMonitor(false);
      // 是這裡開的音高偵測就一起關；使用者自己在「用聲音或樂器彈」開的不動
      if (ownPitch) stopMic();
      setMicListen({ status: 'off' });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stringRhythm]);

  // 實體琴的輸入
  useEffect(() => {
    if (!on) return;
    return midiHub().onInput((e, stamp, source) => {
      const p = ref.current;
      if (!p || calibratingRef.current) return;
      // 鋼琴：螢幕鍵盤、電腦鍵盤按的音照樣判，但這一輪不算分
      if (source === 'screen' && e.type === 'noteon' && instrumentRef.current === 'piano' && !screenUsedRef.current) {
        screenUsedRef.current = true;
        setScreenUsed(true);
      }
      if (p instanceof RhythmPractice && source === 'mic' && instrumentRef.current !== 'piano') {
        // 吉他、烏克麗麗：音高偵測的 note on 比撥弦晚又不固定，時間改用它前面那一下起音（findOnset；聽不到起音就減掉固定的偵測延遲），再扣麥克風的延遲
        if (e.type === 'noteon') {
          if (!runningRef.current) return;
          const heard = stampToCtx(getAudioContext(), stamp);
          const onset = findOnset(heard, onsetsRef.current);
          const t = ctxToSong((onset ?? heard - MIC_PITCH_LAG_SEC) - micLatencyRef.current / 1000);
          if (t === null) return;
          const kind = p.micPlay(e.pitch, t, onset !== null).kind;
          takeRec.press(sessionRef.current, e.pitch, t, e.velocity, kind, performance.now());
          if (kind !== 'ignored') bump();
        } else if (e.type === 'noteoff') {
          takeRec.release(sessionRef.current, e.pitch, stampToSong(stamp), performance.now());
          if (releaseKey(p, e.pitch)) bump();
        }
        return;
      }
      if (p instanceof RhythmPractice) {
        // 節奏模式：用事件的 timeStamp 判時間。麥克風聽音高有幾十到上百毫秒的延遲又不固定，v1 不判節奏
        if (source === 'mic') {
          if (e.type === 'noteon') setMicIgnored(true);
          return;
        }
        if (e.type === 'noteon') {
          if (!runningRef.current) return;
          const t = stampToSong(stamp);
          if (t === null) return;
          const ctxT = stampToCtx(getAudioContext(), stamp) - latencyRef.current / 1000;
          recentPresses.current = [...recentPresses.current.filter((x) => ctxT - x.ctx <= CARRY_WINDOW_SEC), { pitch: e.pitch, ctx: ctxT, velocity: e.velocity, touch: source === 'device' }];
          const kind = p.play(e.pitch, t).kind;
          takeRec.press(sessionRef.current, e.pitch, t, e.velocity, kind, performance.now(), 1, source === 'device');
          if (kind !== 'ignored') bump();
        } else if (e.type === 'noteoff') {
          takeRec.release(sessionRef.current, e.pitch, stampToSong(stamp), performance.now());
          if (releaseKey(p, e.pitch)) bump();
        } else if (e.type === 'sustain') {
          const t = stampToSong(stamp);
          if (t !== null) takeRec.pedal(sessionRef.current, e.down, e.value, t);
        }
        return;
      }
      if (e.type === 'noteon') {
        const step = p.current;
        const r = p.press(e.pitch, performance.now());
        // 等待模式沒有早晚：記在按下時的播放位置，長度用真實按住的時間 × 速度
        takeRec.press(sessionRef.current, e.pitch, waitClock.at, e.velocity, r, performance.now(), Math.max(0.25, rateRef.current), source === 'device');
        if (r === 'ignored') return;
        // 比播放線早彈完這一組：算是到了這一組，畫面在時鐘裡追上。暫停中彈完最後一組不會再走時鐘，直接到
        if (r === 'step' && step) {
          waitClock.finishStep(step.waitAt);
          if (p.finished && !runningRef.current) {
            waitClock.jump(waitClock.at);
            posRef.current = waitClock.at;
            latest.current.setPosition(waitClock.at);
          }
        }
        // 暫停中彈對了：繼續
        if (r !== 'wrong' && !p.finished) setRunning(true);
        if (p.finished) endPass('end');
        bump();
      } else if (e.type === 'noteoff') {
        takeRec.release(sessionRef.current, e.pitch, null, performance.now());
        if (releaseKey(p, e.pitch)) bump();
      } else if (e.type === 'sustain') {
        takeRec.pedal(sessionRef.current, e.down, e.value, waitClock.at);
      }
    });
  }, [on]);

  const method: PracticeMethod = instrument === 'piano' ? hand : stringMethod;
  const practiceNotes = useMemo(() => stageNotesFor(notes, instrument, method, open), [notes, instrument, method, open]);
  /** 整首的指法：TAB 捲軸、指板、「等你彈」都用這一份 */
  const given = useMemo(
    () => (fingeringFor && (instrument === 'guitar' || instrument === 'ukulele') ? fingeringFor(practiceNotes) : null),
    [fingeringFor, practiceNotes, instrument],
  );
  const fingering = useMemo(
    () => given ?? (instrument === 'guitar' || instrument === 'ukulele' ? fingerSong(practiceNotes, instrument, open) : null),
    [given, practiceNotes, instrument, open],
  );
  const p = ref.current;
  return {
    on,
    running,
    counting,
    hand,
    /** 選的模式（鋼琴與吉他、烏克麗麗各記各的） */
    mode: effectiveMode,
    chooseMode,
    /** 節奏模式判定的寬嚴（這把樂器的） */
    level: piano ? level : stringLevel,
    chooseLevel,
    /** 節奏模式的伴奏選擇（照這次選的手）；等待模式是 'off' */
    backing,
    /** 節奏模式會用的伴奏（照這次選的手），等待模式也照選的顯示：開始前在「考（節奏）」的設定裡選 */
    backingPref: (!piano ? stringBacking : hand === 'both' ? backingPrefs.both : backingPrefs.one) as RhythmBacking,
    chooseBacking,
    /** 節奏模式要播的伴奏音符；不播是 null */
    backingNotes,
    rhythm: p instanceof RhythmPractice ? p : null,
    /** 用的延遲（ms）：校準過用校準的，沒有就用瀏覽器回報的輸出延遲。吉他、烏克麗麗是麥克風的延遲 */
    latencyMs: piano ? latencyMs : micLatencyMs,
    latencyCalibrated: piano ? latency !== null : micLatency !== null,
    /** 吉他、烏克麗麗節奏模式的麥克風（起音偵測） */
    micListen,
    /** 現在有沒有扣延遲（節拍器開著才扣） */
    latencyApplied,
    calibration,
    calibrate,
    micIgnored,
    pulseAnchor,
    instrument,
    /** 空弦音高（烏克麗麗低音 G）；undefined 是標準定弦 */
    open,
    method,
    practiceNotes,
    fingering,
    /** 指法是外面給的（TAB 檔自己的），不是程式推算的 */
    fileFingering: given !== null,
    /** 檔案的指法裡有檔案自己寫的手指 */
    fileFingers: given?.fileFingers === true,
    /** 練法固定照原譜（TAB 檔），不顯示練法的選擇 */
    fixedMethod,
    start,
    stop,
    restart,
    toggleRun,
    seek,
    chooseHand,
    chooseMethod,
    practice: p,
    sessionId: sessionRef.current,
    /** 這一輪是試玩（鋼琴：選了螢幕鍵盤，或這一輪用了螢幕／電腦鍵盤）：成績只看，不存 */
    trial: !countsTowardScore(instrument, trial, screenUsed),
    /** 同上，讀 ref（一輪結束的當下用） */
    counts,
    /** 這一輪實際彈的音與踏板（看對照用） */
    take: () => takeRec.take(sessionRef.current),
    players,
    wrong: p?.wrong ?? NO_WRONG,
    // 節奏模式不停下來等
    waiting: !(p instanceof RhythmPractice) && !!(p && p.current && running && position >= p.current.waitAt - 1e-6),
  };
}

export type PracticeState = ReturnType<typeof usePractice>;

/**
 * 練什麼：手（鋼琴）或練法（吉他、烏克麗麗），緊鄰「跟彈練習」。樂器由頁面決定（/midi 鋼琴、/tab 吉他或烏克麗麗），這裡不能換。
 * brief：先不顯示少用的節奏選項（判定寬嚴、伴奏），延遲校準留著，沒校準要看得到
 */
export function PracticeSetup({ state, brief = false }: { state: PracticeState; brief?: boolean }) {
  const info = instrumentInfo(state.instrument);
  const piano = state.instrument === 'piano';
  const rhythm = state.mode === 'rhythm';
  // TAB 檔照原譜：不選練法，只選等待／節奏
  if (state.fixedMethod)
    return (
      <span className="tool-group practice-setup">
        <ModeToggle state={state} />
        {rhythm && !brief && <RhythmOptions state={state} />}
        {rhythm && <RhythmLatency state={state} />}
      </span>
    );
  return (
    <span className="tool-group practice-setup">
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
      <ModeToggle state={state} />
      {rhythm && !brief && <RhythmOptions state={state} />}
      {rhythm && <RhythmLatency state={state} />}
    </span>
  );
}

/** 鋼琴練習頁開始畫面的「手」：左手／右手／雙手（跟 PracticeSetup 同一組選項） */
export function HandPicker({ state }: { state: PracticeState }) {
  const info = instrumentInfo(state.instrument);
  return (
    <span className="setup-pair">
      <span className="tool-label">手</span>
      <span className="toggle-group" role="radiogroup" aria-label="練習哪隻手">
        {info.methods.map((m) => (
          <label key={m.id} title={m.hint}>
            <input type="radio" name="practice-hand" checked={state.method === m.id} onChange={() => state.chooseMethod(m.id)} /> {m.label}
          </label>
        ))}
      </span>
    </span>
  );
}

/** 「考（節奏）」的設定：判定寬嚴、伴奏、延遲校準。開始畫面在按「考」之前就能設 */
export function RhythmSettings({ state }: { state: PracticeState }) {
  return (
    <span className="tool-group practice-setup">
      <RhythmOptions state={state} />
      <RhythmLatency state={state} />
    </span>
  );
}

/** 等待／節奏。吉他、烏克麗麗的節奏模式用麥克風聽 */
function ModeToggle({ state }: { state: PracticeState }) {
  const piano = state.instrument === 'piano';
  return (
    <span className="setup-pair">
      <span className="tool-label">模式</span>
      <span className="toggle-group" role="radiogroup" aria-label="跟彈模式">
        <label title="播放停在下一組，等你彈對才繼續">
          <input type="radio" name="practice-mode" checked={state.mode === 'wait'} onChange={() => state.chooseMode('wait')} /> 等待
        </label>
        <label title={piano ? '不停下來，照速度往下播；每一組判彈得早、準、晚，或漏彈' : STRING_RHYTHM_HINT}>
          <input type="radio" name="practice-mode" checked={state.mode === 'rhythm'} onChange={() => state.chooseMode('rhythm')} /> 節奏
        </label>
      </span>
    </span>
  );
}

const STRING_RHYTHM_HINT = '不停下來，照速度往下播；用麥克風聽，每一組判彈得早、準、晚，或漏彈。單音要音高對，和弦只聽刷下去的時間';
/** 吉他、烏克麗麗：喇叭的聲音（伴奏、監聽的鋼琴聲）會被麥克風聽成你彈的 */
const STRING_HEADPHONE_HINT = '麥克風會把喇叭放出來的聲音也當成你彈的，伴奏請戴耳機聽';

/** 伴奏一律用內建音色：琴若開著 MIDI thru，送出去的伴奏會傳回來被當成你按的鍵 */
const BACKING_OUT_HINT = '伴奏只從這台裝置的喇叭出聲，不送到外接的琴（琴若會把收到的音再送回來，伴奏會被當成你按的鍵）';

/** 節奏模式的判定寬嚴與伴奏 */
function RhythmOptions({ state }: { state: PracticeState }) {
  const piano = state.instrument === 'piano';
  const one = piano && state.hand !== 'both';
  const hints = piano ? LEVEL_HINT : STRING_LEVEL_HINT;
  const choices: [RhythmBacking, string, string][] = piano
    ? [
        ['off', '不播', '只有節拍器（有開的話）'],
        ...(one ? ([['other', '另一隻手', '播你沒在練的那隻手，判斷只看你的按鍵']] as [RhythmBacking, string, string][]) : []),
        ['all', '整首', '兩手都播（你彈的音也會一起響），判斷只看你的按鍵'],
      ]
    : [
        ['off', '不播', '只有節拍器（有開的話）'],
        ['all', '整首', `用內建音色播整首。${STRING_HEADPHONE_HINT}`],
      ];
  return (
    <>
      <span className="setup-pair">
        <span className="tool-label">判定</span>
        <span className="toggle-group" role="radiogroup" aria-label="節奏判定">
          {(['loose', 'standard', 'strict'] as const).map((lv) => (
            <label key={lv} title={hints[lv]}>
              <input type="radio" name="rhythm-level" checked={state.level === lv} onChange={() => state.chooseLevel(lv)} /> {LEVEL_TEXT[lv]}
            </label>
          ))}
        </span>
      </span>
      <span className="setup-pair">
        <span className="tool-label" title={piano ? BACKING_OUT_HINT : STRING_HEADPHONE_HINT}>伴奏</span>
        <span className="toggle-group" role="radiogroup" aria-label="節奏伴奏" title={piano ? BACKING_OUT_HINT : STRING_HEADPHONE_HINT}>
          {choices.map(([id, label, hint]) => (
            <label key={id} title={hint}>
              <input type="radio" name="rhythm-backing" checked={state.backingPref === id} onChange={() => state.chooseBacking(id)} /> {label}
            </label>
          ))}
        </span>
      </span>
    </>
  );
}

/** 節奏模式用的延遲：顯示目前用多少，可以（重新）校準。吉他、烏克麗麗是麥克風的延遲（跟和弦「聽我彈」共用） */
function RhythmLatency({ state }: { state: PracticeState }) {
  const c = state.calibration;
  const piano = state.instrument === 'piano';
  const mic = state.micListen;
  return (
    <span className="setup-pair rhythm-latency" role="group" aria-label="節奏延遲校準">
      <span className="tool-label">{piano ? '延遲' : '麥克風延遲'}</span>
      <span
        className="small"
        title={
          piano
            ? '按鍵的時間會先減掉這段，再跟拍子比。藍牙耳機的延遲通常比較大，換了喇叭或耳機請重新校準'
            : '麥克風聽到的時間會先減掉這段，再跟拍子比。跟和弦「聽我彈」用同一份校準；換了喇叭、耳機或麥克風請重新校準'
        }
      >
        {state.latencyMs} ms{state.latencyCalibrated ? '' : '（裝置估計，未校準）'}
        {piano && !state.latencyApplied && <span className="muted">（節拍器、伴奏都沒有出聲：照畫面彈，不扣延遲）</span>}
      </span>
      <button type="button" className="btn" onClick={state.calibrate}>
        {c.phase === 'running' ? '取消校準' : state.latencyCalibrated ? '重新校準' : '校準延遲'}
      </button>
      <span className="small calibration-status" aria-live="polite">
        {c.phase === 'running' &&
          (piano
            ? `跟著嘀嗒在琴上按任一個鍵（前 ${PIANO_CALIBRATION.lead} 下先聽）：${c.taps} / ${c.total}`
            : `跟著嗶聲撥一下弦或刷一下（前 ${MIC_CALIBRATION.lead} 下先聽）：${c.taps} / ${c.total}`)}
        {c.phase === 'done' && `校準完成：${c.ms} ms`}
        {c.phase === 'failed' &&
          (c.reason === 'tooFew'
            ? piano
              ? '按到的太少，請再試一次'
              : '聽到的太少，請靠近麥克風再試一次'
            : '每一下差太多，請跟著嘀嗒再試一次')}
        {!piano && mic.status === 'error' && <span className="error"> <Icon name="warn" size={16} /> {mic.message}</span>}
      </span>
    </span>
  );
}

function stringFingering(instrument: 'guitar' | 'ukulele', pitches: number[], hit: Set<number>, spots: FretSpot[], open?: readonly number[]): string {
  const inst = stringInstrument(instrument, open);
  if (!inst) return pitches.filter((x) => !hit.has(x)).map(noteName).join(' ');
  const placed = new Set(spots.map((s) => s.pitch));
  const parts = [
    ...spots.filter((s) => !hit.has(s.pitch)).map((s) => fretSpotLabel(inst.open[s.string], s.fret)),
    ...pitches.filter((x) => !hit.has(x) && !placed.has(x)).map(noteName),
  ];
  return parts.join('、');
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

function verdictText(r: RhythmStepResult): string {
  if (r.verdict === 'missed') return VERDICT_TEXT.missed;
  const base = `${VERDICT_TEXT[r.verdict]} ${fmtDelta(r.deltaMs ?? 0)}`;
  return r.missing > 0 ? `${base}（少 ${r.missing} 個音）` : base;
}

/** 節奏模式：最近一組的結果，和最近幾組的小標記 */
function RhythmFeedback({ rhythm, micIgnored }: { rhythm: RhythmPractice; micIgnored: boolean }) {
  const recent = rhythm.recent(8);
  const last = recent[recent.length - 1];
  const s = rhythm.rhythmStats();
  return (
    <span className="rhythm-feedback small">
      <span className={`rhythm-last${last ? ` verdict-${last.verdict}` : ''}`} aria-live="polite">
        {last ? verdictText(last) : '跟著拍子彈，不會停下來等'}
      </span>
      <span className="rhythm-recent" aria-hidden="true">
        {recent.map((r) => (
          <span key={r.index} className={`rhythm-dot verdict-${r.verdict}`} title={verdictText(r)} />
        ))}
      </span>
      <span className="muted rhythm-tally">
        準 {s.onTime}・早 {s.early}・晚 {s.late}・漏 {s.missed}
        {s.wrong > 0 && `・錯音 ${s.wrong}`}
      </span>
      {micIgnored && <span className="muted">（麥克風聽到的音不判節奏，請用琴；螢幕鍵盤、電腦鍵盤可以試玩，不計分）</span>}
    </span>
  );
}

/** 吉他、烏克麗麗的節奏模式：麥克風的狀態 */
function MicListenNote({ state }: { state: PracticeState }) {
  const m = state.micListen;
  if (m.status === 'error') return <span className="error small"><Icon name="warn" size={16} /> {m.message}（節奏模式要用麥克風聽你彈）</span>;
  return (
    <span className="muted small mic-listen-note" aria-live="polite">
      {(m.status === 'on' || m.status === 'starting') && <Icon name="mic" size={16} />}
      {m.status === 'on' ? ' 在聽' : m.status === 'starting' ? ' 開啟麥克風…' : ''}
      {state.backing !== 'off' && `（${STRING_HEADPHONE_HINT}）`}
    </span>
  );
}

/**
 * 「等你彈」後面那串：這一組還沒彈對的音（鋼琴是音名，開了「指法」再標手指；吉他、烏克麗麗是弦與品）。
 * 練習列和專注版面譜下的提示共用。沒有在等就是 null
 */
function pendingText(state: PracticeState, fingers: Uint8Array | null | undefined, name: (p: number) => string = noteName): string | null {
  const p = state.practice;
  const cur = p?.current;
  if (!p || !cur || !state.waiting) return null;
  if (state.instrument !== 'piano')
    return stringFingering(state.instrument, cur.pitches, p.hit, fretSpotsFor(state.fingering, cur.time, cur.pitches, state.instrument, state.open), state.open);
  // 開了「指法」：音名後面標建議的手指（例如 C4（1））
  const fingerOf = fingers ? stepFingers(state.practiceNotes, fingers, cur) : null;
  return cur.pitches.filter((x) => !p.hit.has(x)).map((x) => name(x) + fingerMark(fingerOf?.get(x))).join(' ');
}

/**
 * 專注版面譜下面的一行提示：這一組彈對了哪些、還差哪些、按錯了哪個鍵。
 * 節奏模式不停下來等，改顯示最近一組的判定。高度固定，譜才不會每一組跟著跳
 */
export function PracticeCaption({
  state,
  fingers,
  noteName: name = noteName,
}: {
  state: PracticeState;
  fingers?: Uint8Array | null;
  /** 音名的寫法（「音名」開了唱名就是 Do Re Mi）；沒給就是字母 */
  noteName?: (pitch: number) => string;
}) {
  const p = state.practice;
  const rhythm = state.rhythm;
  let body: ReactNode = null;
  if (rhythm) {
    const last = rhythm.recent(1)[0];
    body = <span className={`rhythm-last${last ? ` verdict-${last.verdict}` : ''}`}>{last ? verdictText(last) : '跟著拍子彈，不會停下來等'}</span>;
  } else if (p?.current) {
    const cur = p.current;
    const pending = pendingText(state, fingers, name);
    const hit = state.instrument === 'piano' ? cur.pitches.filter((x) => p.hit.has(x)) : [];
    const wrong = [...state.wrong].sort((a, b) => a - b);
    body =
      pending === null ? (
        <span className="muted">下一組：{cur.pitches.map(name).join(' ')}</span>
      ) : (
        <>
          {wrong.length > 0 && <span className="caption-wrong">{wrong.map(name).join(' ')} 不對</span>}
          {hit.length > 0 && <span className="caption-hit"><Icon name="check" size={18} /> 彈對 {hit.map(name).join(' ')}</span>}
          <span className="practice-hint">
            {hit.length > 0 || wrong.length > 0 ? '還差' : '等你彈'}：<b>{pending}</b>
          </span>
        </>
      );
  } else if (p?.finished) body = <span className="caption-hit"><Icon name="check" size={18} /> 練習完成</span>;
  return (
    <div className="practice-caption" aria-live="polite">
      {body}
    </div>
  );
}

/**
 * 練習中的控制列：選手、進度、目前要彈的音、重新開始、結束。tools 是跟彈時要留在這列的節拍器。
 * label：專注版面把這一列放進設定抽屜，名字換掉，跟上面那條「跟彈練習」分開
 * fretboardHidden：吉他、烏克麗麗的指板收起來了（提示改成先打開指板）
 */
export function PracticeBar({
  state,
  inputConnected,
  tools,
  fingers,
  label = '跟彈練習',
  fretboardHidden = false,
  noteName: name = noteName,
}: {
  state: PracticeState;
  inputConnected: boolean;
  tools?: ReactNode;
  fingers?: Uint8Array | null;
  label?: string;
  fretboardHidden?: boolean;
  /** 音名的寫法，同 PracticeCaption */
  noteName?: (pitch: number) => string;
}) {
  /** 上一次「等你彈」的內容：兩組之間播放線在走、還沒停下來等時，用看不見的同一段字佔住位置，練習列才不會忽然少一行、把下面的鍵盤往上拉（滑鼠按著的鍵會滑走） */
  const lastPending = useRef<string | null>(null);
  const p = state.practice;
  if (!p) return null;
  const cur = p.current;
  const pending = pendingText(state, fingers, name);
  if (pending !== null) lastPending.current = pending;
  const rhythm = state.rhythm;
  const hintTail =
    state.instrument === 'piano' ? (
      !inputConnected && <span className="muted">{state.trial ? '（沒接琴時可以開麥克風，或用滑鼠點下方鍵盤）' : '（沒接琴時可以開麥克風；點下方鍵盤是試玩）'}</span>
    ) : (
      <span className="muted">{stringHintTail(fretboardHidden)}</span>
    );
  return (
    <div className="practice-bar" role="group" aria-label={label}>
      <strong className="practice-title">跟彈練習{rhythm ? '（節奏）' : ''}</strong>
      {state.trial && (
        <span className="trial-badge" title={TRIAL_NOTE} aria-label="試玩，不計分">
          試玩
        </span>
      )}
      {!rhythm && <PlayerPicker players={state.players} />}
      <span className="muted small">
        {Math.min(p.idx + 1, p.steps.length)} / {p.steps.length} 組
      </span>
      {rhythm && <RhythmFeedback rhythm={rhythm} micIgnored={state.micIgnored} />}
      {rhythm && state.instrument !== 'piano' && <MicListenNote state={state} />}
      {cur && pending !== null && (
        <span className="practice-hint small" aria-live="polite">
          等你彈：
          {pending}
          {hintTail}
        </span>
      )}
      {cur && pending === null && !rhythm && lastPending.current !== null && (
        <span className="practice-hint-slot small" aria-hidden="true">
          等你彈：
          {lastPending.current}
          {hintTail}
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

/** 「等你彈」後面的說明：沒有麥克風時怎麼彈（吉他、烏克麗麗） */
const stringHintTail = (fretboardHidden: boolean) =>
  fretboardHidden ? ' 沒接琴時可以開麥克風，或按「顯示指板」點格子。音高對了就過。' : ' 沒接琴時可以開麥克風，或點指板。音高對了就過。';

/**
 * TAB 指彈頁跟彈時弦上面唯一的一列：麥克風、第幾組、等你彈什麼（節奏模式是剛才那一組的判定）。
 * 其他控制（重新開始、結束、設定）在暫停時才出現，由 MidiPreview 擺；children 放在這一列的右邊
 */
export function StringPracticeBar({
  state,
  status,
  hearing,
  fretboardHidden,
  children,
}: {
  state: PracticeState;
  /** 麥克風狀態燈 */
  status: ReactNode;
  /** 麥克風正在聽：不用再教沒有麥克風時怎麼彈 */
  hearing: boolean;
  fretboardHidden: boolean;
  children?: ReactNode;
}) {
  const p = state.practice;
  if (!p) return null;
  const pending = pendingText(state, null);
  const mic = state.micListen;
  return (
    <div className="practice-bar" role="group" aria-label="跟彈練習">
      <strong className="sr-only">跟彈練習{state.rhythm ? '（節奏）' : ''}</strong>
      {status}
      <span className="practice-count">
        <b>{Math.min(p.idx + 1, p.steps.length)}</b> / {p.steps.length} 組
      </span>
      {state.rhythm ? (
        <>
          <RhythmFeedback rhythm={state.rhythm} micIgnored={state.micIgnored} />
          {mic.status === 'error' ? (
            <span className="error small"><Icon name="warn" size={16} /> {mic.message}（節奏模式要用麥克風聽你彈）</span>
          ) : (
            <span className="sr-only" aria-live="polite">
              {mic.status === 'on' ? '在聽' : mic.status === 'starting' ? '開啟麥克風…' : ''}
            </span>
          )}
          {state.backing !== 'off' && <span className="muted small practice-headphones">{STRING_HEADPHONE_HINT}</span>}
        </>
      ) : (
        <span className="practice-hint" aria-live="polite">
          {pending !== null && (
            <>
              等你彈：{pending}
              {!hearing && <span className="muted">{stringHintTail(fretboardHidden)}</span>}
            </>
          )}
        </span>
      )}
      {children}
    </div>
  );
}

/** 試玩（鋼琴用螢幕鍵盤、電腦鍵盤彈）：成績只看，不存 */
export const TRIAL_NOTE = '試玩：這一輪用了螢幕鍵盤或電腦鍵盤，成績只顯示在這裡，不存分數、段落熟練度與練習紀錄。接上琴或用麥克風彈才會記錄。';

function TrialNote() {
  return (
    <p className="practice-trial-note small" role="note">
      <span className="trial-badge">試玩</span> {TRIAL_NOTE.replace(/^試玩：/, '')}
    </p>
  );
}

export interface SlowerAgain {
  rate: string | null;
  onClick: () => void;
}

/** 練完：「再練一次」，TAB 指彈頁再多一顆「放慢再練」（已經最慢時停用） */
function AgainButtons({ state, slower }: { state: PracticeState; slower?: SlowerAgain }) {
  const again = (
    <button className="btn primary" onClick={state.restart} data-testid="practice-again">
      再練一次
    </button>
  );
  if (!slower) return again;
  return (
    <div className="practice-again">
      {again}
      <button className="btn" onClick={slower.onClick} disabled={slower.rate === null} data-testid="practice-slower">
        {slower.rate === null ? '已經是最慢的速度' : `放慢再練（${slower.rate}）`}
      </button>
    </div>
  );
}

/** 練完的統計；songKey 有給就存到伺服器並顯示這首曲子的歷史（試玩不存） */
export function PracticeResult({
  state,
  stats,
  songKey,
  songTitle,
  spots,
  onSpot,
  extra,
  slower,
  spotHint = '（點一下就從那裡循環，可以按播放聽，或開始跟彈）',
}: {
  state: PracticeState;
  stats: PracticeStats;
  songKey?: string | null;
  songTitle?: string;
  /** 這一輪按錯的時間點（記憶體，不含在上傳的 misses 裡） */
  spots: { pitch: number; at: number }[];
  /** 把 A–B 設在那一拍並跳過去 */
  onSpot: (at: number) => void;
  /** 放在錯音清單下面的東西（例如「看對照」） */
  extra?: ReactNode;
  /** 錯音清單的說明：點了會怎樣 */
  spotHint?: string;
  /** 「再練一次」旁邊的「放慢再練」（TAB 指彈頁）：rate 是慢一級的速度文字，已經最慢是 null */
  slower?: SlowerAgain;
}) {
  const groups = groupSpots(spots);
  if (state.rhythm) return <RhythmResult state={state} rhythm={state.rhythm} songKey={songKey} songTitle={songTitle} groups={groups} onSpot={onSpot} extra={extra} slower={slower} spotHint={spotHint} />;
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
          <p>這次彈錯的地方{spotHint}</p>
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
      {extra}
      <AgainButtons state={state} slower={slower} />
      {state.trial ? (
        <TrialNote />
      ) : state.instrument === 'piano' ? (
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
        <StringWaitRecord state={state} stats={stats} songKey={songKey} songTitle={songTitle} />
      )}
    </div>
  );
}

/** 吉他、烏克麗麗等待模式練完：成績記在瀏覽器（waitScores.ts，登入時也私人同步到帳號），在 /practice 看得到 */
function StringWaitRecord({ state, stats, songKey, songTitle }: { state: PracticeState; stats: PracticeStats; songKey?: string | null; songTitle?: string }) {
  const inst = state.instrument;
  const method = state.method;
  const synced = useCloudSynced();
  useEffect(() => {
    if (!songKey || inst === 'piano' || !(method === 'melody' || method === 'chords' || method === 'original')) return;
    saveWaitScore(waitScoreFrom(state.sessionId, songKey, inst, method, stats, Date.now(), songTitle));
    // 同一輪只記一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.sessionId, songKey]);
  return (
    <p className="muted small practice-local">
      {songKey ? (
        <>
          {synced ? '等待模式的成績會私人同步到你的帳號' : '等待模式的成績只記在這台裝置的瀏覽器'}，可以在<Link to="/practice">練習紀錄</Link>看每首的進步。
        </>
      ) : (
        <>
          這首沒有曲子的識別碼，這次成績只留在畫面上；其他曲子的成績記在<Link to="/practice">練習紀錄</Link>。
        </>
      )}
    </p>
  );
}

const fmtOffset = (ms: number | null) => (ms === null ? '—' : ms === 0 ? '0 ms' : `${fmtDelta(ms)}（偏${ms > 0 ? '晚' : '早'}）`);

/**
 * 節奏模式練完的統計：準時率、早 / 準 / 晚 / 漏彈、平均偏差。
 * 成績記在瀏覽器（rhythmScores.ts，登入時也私人同步到帳號），不跟等待模式的正確率混在一起。
 */
function RhythmResult({
  state,
  rhythm,
  songKey,
  songTitle,
  groups,
  onSpot,
  extra,
  slower,
  spotHint,
}: {
  spotHint: string;
  state: PracticeState;
  rhythm: RhythmPractice;
  songKey?: string | null;
  songTitle?: string;
  groups: { at: number; pitches: number[] }[];
  onSpot: (at: number) => void;
  extra?: ReactNode;
  slower?: SlowerAgain;
}) {
  const s = rhythm.rhythmStats();
  const [before, setBefore] = useState<RhythmScore[] | null>(null);
  const session = state.sessionId;
  const inst = state.instrument;
  const method = state.method;
  // 吉他、烏克麗麗：記下琴與練法，成績跟鋼琴、跟別的練法分開比；手一律記雙手
  const part: StringPart | null =
    inst !== 'piano' && (method === 'melody' || method === 'chords' || method === 'original') ? { instrument: inst, method } : null;
  const partText = part
    ? `${instrumentInfo(part.instrument).label}・${instrumentInfo(part.instrument).methods.find((m) => m.id === part.method)?.label ?? ''}`
    : state.hand === 'both'
      ? '雙手'
      : state.hand === 'right'
        ? '右手'
        : '左手';
  const trial = state.trial;
  const synced = useCloudSynced();
  useEffect(() => {
    if (!songKey || trial) return;
    setBefore(saveRhythmScore(scoreFrom(session, songKey, part ? 'both' : state.hand, rhythm.playbackRate, rhythm.level, s, Date.now(), part, songTitle)));
    // 同一輪只記一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, songKey]);
  const best = before ? bestRate(before) : null;
  const row = (name: string, value: ReactNode) => (
    <div>
      <dt>{name}</dt>
      <dd>{value}</dd>
    </div>
  );
  return (
    <div className="practice-result rhythm-result" role="status">
      <div className="practice-result-title">練習完成（節奏）</div>
      <dl>
        {row('判定', LEVEL_TEXT[rhythm.level])}
        {row('準時率', s.onTimeRate === null ? '—' : pct(s.onTimeRate))}
        {row('準', `${s.onTime} 組`)}
        {row('早了', `${s.early} 組`)}
        {row('晚了', `${s.late} 組`)}
        {row('漏彈', `${s.missed} 組`)}
        {row('錯音', s.wrong)}
        {row('平均偏差', fmtOffset(s.meanOffsetMs))}
        {row('平均差距', s.meanAbsOffsetMs === null ? '—' : `${s.meanAbsOffsetMs} ms`)}
      </dl>
      {s.partial > 0 && <p className="muted small">其中 {s.partial} 組和弦沒彈齊（照有彈到的音判早晚）。</p>}
      {part && <p className="muted small">和弦只聽刷下去的時間（麥克風分不出每一根弦），單音要音高對。</p>}
      {groups.length > 0 && (
        <div className="practice-misses">
          <p>這次彈錯的地方{spotHint}</p>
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
      {extra}
      <AgainButtons state={state} slower={slower} />
      {trial && <TrialNote />}
      <p className="muted small practice-local" hidden={trial}>
        {synced ? '節奏模式的成績會私人同步到你的帳號' : '節奏模式的成績只記在這台裝置的瀏覽器'}，可以在<Link to="/practice">練習紀錄</Link>看每首的進步
        {part ? '。' : '（跟等待模式的正確率分開列）。'}
        {best !== null &&
          ` 這首（${partText}、判定${LEVEL_TEXT[rhythm.level]}）之前最好的準時率 ${pct(best)}。`}
      </p>
    </div>
  );
}
