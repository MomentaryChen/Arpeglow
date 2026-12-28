import { memo, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from 'react';
import type { Note } from './engine';
import type { Practice } from '@arpeglow/midi-core/practice'; // pragma: allowlist secret
import { RhythmPractice } from '@arpeglow/midi-core/rhythm'; // pragma: allowlist secret
import { chordFromPitches } from '@arpeglow/midi-core/chords'; // pragma: allowlist secret
import { stringInstrument, type PracticeMethod } from '@arpeglow/midi-core/instrument'; // pragma: allowlist secret
import { gameScore, sectionAccuracy, type GameJudgement } from '@arpeglow/midi-core/gameScore'; // pragma: allowlist secret
import { instrumentName, musicMessages } from '@arpeglow/midi-core/music/messages';
import { formatNumber } from '../format';
import { rich, useMessages } from '../i18n';
import { useTheme } from '../theme';
import { stageVars } from '../instrumentPalette';
import { LaneBars } from '../tab/laneBars';
import { laneHit, paintLane, readLaneColors, type LaneColors, type LaneScene, type LaneSong } from '../tab/laneDraw';
import '../tab/tabLane.css';
import { defaultShowFingers, fingerSong, noteGroups, saveShowFingers, storedShowFingers, type Fingering } from './instrumentNotes';
import { FALL_BASE_PX } from './transportPrefs';
import { useStringOpen } from '../ukuleleStrings';
import { pitchName } from './Fretboard';
import { tabLaneMessages } from './tabLane.messages';
import {
  chordMarks,
  fitDigits,
  formatDelta,
  fxLive,
  judgeAlpha,
  judgeEm,
  judgeLabel,
  judgementsOf,
  JUDGE_FADE_MS,
  JUDGE_HOLD_MS,
  JudgeTracker,
  laneGutter,
  laneRows,
  laneSpeed,
  typicalGap,
  lastAtOrBefore,
  mapSteps,
  sayGroup,
  type JudgeFx,
  type LaneNote,
  hitLineX,
} from './tabLaneGame';

interface Props {
  instrument: 'guitar' | 'ukulele';
  /** 編好的旋律或和弦（跟指板、跟彈判定同一份），依開始時間排序 */
  notes: Note[];
  /** 整首的指法（跟指板同一份）。沒給就自己算 */
  fingering?: Fingering | null;
  /** 播放位置（秒）：走到判定線的時間 */
  position: number;
  /** 「捲軸」速度設定換算的每秒 px（跟瀑布共用）。跑道自己照歌的疏密定 ×1 的速度，這裡只取倍數 */
  pxPerSec: number;
  practice?: Practice | null;
  /** 練習正停著等使用者彈：要彈的那組會呼吸 */
  waiting?: boolean;
  /** 被全譜蓋住看不到：不畫 */
  paused?: boolean;
  /** 練法：使用者沒按過「顯示手指」時，旋律預設顯示手指 */
  method?: PracticeMethod;
  /** 曲子的段落（循環練習的切法）：資訊列顯示「這一段」的準確率。沒給就算整次練習 */
  sections?: readonly { start: number; end: number }[];
  /** 判定線現在的 x（px，從跑道左緣算）：尺寸變了就回報，光軌的球從同一個位置飛上去 */
  onHitLine?: (x: number) => void;
  /** 正在彈：開關與說明先不顯示，成績跟「再來」排在同一行（窄的畫面不顯示成績），高度留給弦 */
  compact?: boolean;
  /** 點了一個音（TAB 指彈頁開始前、暫停時：改它的位置）。沒給就不能點 */
  onPick?: (note: Note) => void;
  /** 練習暫停中在看別的地方（改指法）：說的那一行照看到的位置，不照練到哪裡 */
  peeking?: boolean;
}

/** 一個詞用判定紙片的字型（tabLane.css，字重 800）畫出來是幾 em */
let ruler: CanvasRenderingContext2D | null = null;
function wordEm(word: string): number {
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) return word.length * 0.7;
  ruler.font = `800 100px ${getComputedStyle(document.body).fontFamily}`;
  return ruler.measureText(word).width / 100;
}

const NONE: readonly GameJudgement[] = [];
const EMPTY_SAY = { pos: '', finger: '' };
const reduceMotion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

/** 節奏模式：現在這一組之後幾組裡哪些已經判了（位元），判定可能不照順序 */
function judgedAhead(p: Practice): number {
  if (!(p instanceof RhythmPractice)) return 0;
  let mask = 0;
  for (let k = 0; k < 16; k++) if (p.result(p.idx + k)) mask |= 1 << k;
  return mask;
}

/**
 * 吉他、烏克麗麗的 TAB 跑道：弦橫過整個畫面（1 弦在最上面，跟六線譜一樣），品數是大字，旁邊的小圓是手指；
 * 往左滑到判定線時彈，下一小節在淡藍底上。下面一行用說的寫現在這一組和再來那一組。
 * 判完的組在判定線左邊的紙片寫「準／早／晚／漏掉」和時間差，不蓋到接下來的音。
 * 等待模式彈對才會往下走，所以彈完一組不寫字，只有爆開的圈（減少動態效果時是一圈不動的圈）。
 *
 * position 每一格都變，這個元件每一格都重新渲染：整首的排版、分數都在 useMemo／ref 裡，每格只改 scene 的幾個欄位再畫。
 */
export function TabLane({ instrument, notes, fingering = null, position, pxPerSec, practice = null, waiting = false, paused = false, method, sections, onHitLine, compact = false, onPick, peeking = false }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wordRef = useRef<HTMLElement>(null);
  const deltaRef = useRef<HTMLElement>(null);
  const [size, setSize] = useState({ w: 720, h: 220 });
  const theme = useTheme();
  const t = useMessages(tabLaneMessages);
  // 判定字用共用的詞：換語言時也要重新渲染
  const words = useMessages(musicMessages);
  const bars = useContext(LaneBars);
  /** 使用者按過「顯示手指」的選擇；沒按過是 null，照練法決定 */
  const [fingerChoice, setFingerChoice] = useState<boolean | null>(storedShowFingers);
  const showFingers = fingerChoice ?? defaultShowFingers(method);
  const toggleRef = useRef(() => {});
  toggleRef.current = () => {
    setFingerChoice(!showFingers);
    saveShowFingers(!showFingers);
  };
  /** 空弦音高：烏克麗麗低音 G 時 4 弦是 G3 */
  const tuning = useStringOpen(instrument);
  const fingered = useMemo(() => fingering ?? fingerSong(notes, instrument, tuning), [fingering, notes, instrument, tuning]);
  const inst = useMemo(() => stringInstrument(instrument, tuning), [instrument, tuning]);
  const strings = inst?.open.length ?? 0;
  /** 烏克麗麗低音 G：4 弦比 3 弦低 */
  const lowG = instrument === 'ukulele' && !!inst && inst.open[0] < inst.open[1];
  /** 弦號欄：吉他寫音名；烏克麗麗的 4 弦寫明高G／低G，一眼看得出這份 TAB 照哪一種定弦 */
  const labels = useMemo(
    () =>
      (inst?.open ?? [])
        .map((pitch, i): [string, string] => {
          const name = pitchName(pitch).replace(/-?\d+$/, '');
          const no = strings - i;
          return [String(no), instrument === 'ukulele' ? (i === 0 ? t.laneString4(name, lowG) : name) : no === 1 ? name.toLowerCase() : name];
        })
        .reverse(),
    [inst, strings, instrument, lowG, t],
  );

  const groupStarts = useMemo(() => fingered.groups.map((g) => g.start), [fingered]);

  /** 整首的排版資料：哪根弦、第幾品、延音到哪、屬於練習的哪一組 */
  const { song, placed, looseNotes } = useMemo<{ song: LaneSong; placed: Note[]; looseNotes: Note[] }>(() => {
    const placed: Note[] = [];
    const list: LaneNote[] = [];
    const loose: LaneSong['loose'] = [];
    const looseNotes: Note[] = [];
    for (const n of notes) {
      const spot = fingered.spots.get(n);
      if (spot) {
        placed.push(n);
        list.push({ start: n.start, string: spot.string, fret: spot.fret, finger: spot.finger });
      } else if (fingered.unplaced.has(n)) {
        // 按不下去的音：放在音高最接近（空弦不高於它）的那根弦；那根弦同時有品數就換一根，✕ 不蓋到數字
        const used = fingered.groups[lastAtOrBefore(groupStarts, n.start + 1e-6)]?.spots;
        let string = 0;
        let near = Infinity;
        inst?.open.forEach((open, i) => {
          const d = Math.abs(n.pitch - open) + (n.pitch < open ? 100 : 0) + (used?.some((u) => u.string === i) ? 1000 : 0);
          if (d < near) {
            near = d;
            string = i;
          }
        });
        loose.push({ start: n.start, string });
        looseNotes.push(n);
      }
    }
    const ends = new Float64Array(placed.length);
    const reach = new Float64Array(placed.length);
    const last = new Map<number, number>();
    placed.forEach((n, i) => {
      const prev = last.get(list[i].string);
      if (prev !== undefined && placed[prev].start < n.start) ends[prev] = Math.min(ends[prev], n.start);
      ends[i] = n.start + n.duration;
      last.set(list[i].string, i);
    });
    let max = -Infinity;
    for (let i = 0; i < ends.length; i++) reach[i] = max = Math.max(max, ends[i]);
    const stepOf = practice ? mapSteps(notes, practice.steps, (n) => practice.plays(n)).stepOf : null;
    const edited = fingered.edited;
    const song: LaneSong = {
      notes: list,
      ends,
      reach,
      loose,
      edited: edited?.size ? Uint8Array.from(placed, (n) => (edited.has(n) ? 1 : 0)) : null,
      pitches: Int16Array.from(placed, (n) => n.pitch),
      steps: stepOf ? Int32Array.from(placed, (n) => stepOf.get(n) ?? -1) : null,
    };
    return { song, placed, looseNotes };
  }, [notes, fingered, groupStarts, inst, practice]);
  /** 和弦名稱（三個音以上的組認得出和弦才標；旋律沒有） */
  const allChords = useMemo(() => chordMarks(noteGroups(notes).map((grp) => ({ start: grp[0].start, pitches: grp.map((n) => n.pitch) }))), [notes]);

  const rows = useMemo(() => laneRows(size.h, strings), [size.h, strings]);
  const hitX = hitLineX(size.w, rows.digit);
  /** ×1 的速度照歌的疏密定，使用者的「捲軸」設定是它的倍數 */
  const gapSec = useMemo(() => typicalGap(groupStarts), [groupStarts]);
  const speed = laneSpeed(gapSec, size.w, hitX, rows.digit) * (pxPerSec / FALL_BASE_PX);
  /** 和弦換太快時少標幾個，名稱才不會疊在一起 */
  const chords = useMemo(() => {
    let free = -Infinity;
    return allChords.filter((m) => {
      const x = m.time * speed;
      const half = m.name.length * 5.5 + 6;
      if (x - half < free) return false;
      free = x + half;
      return true;
    });
  }, [allChords, speed]);
  const fit = useMemo(() => fitDigits(song.notes, speed, rows.digit, showFingers), [song, speed, rows.digit, showFingers]);

  const rhythm = practice instanceof RhythmPractice;
  // 練習物件是就地改的，每一格都要看；組數、已經判的組沒變就沿用上次的判定與分數，不重算整串
  const judged = useRef<{ p: Practice | null; idx: number; first: number; ahead: number; js: readonly GameJudgement[]; score: string; combo: number }>({ p: null, idx: -1, first: -1, ahead: 0, js: NONE, score: '0', combo: 0 });
  if (practice) {
    const j = judged.current;
    const ahead = judgedAhead(practice);
    if (j.p !== practice || j.idx !== practice.idx || j.first !== practice.startStep || j.ahead !== ahead) {
      const js = judgementsOf(practice, rhythm);
      const score = gameScore(js);
      judged.current = { p: practice, idx: practice.idx, first: practice.startStep, ahead, js, score: formatNumber(score.score), combo: score.combo };
    }
  }
  const judgements = practice ? judged.current.js : NONE;
  const sectionAt = judgements.length ? judgements[judgements.length - 1].time : position;
  let section: { start: number; end: number } | undefined;
  if (practice && sections) for (const sec of sections) if (sectionAt >= sec.start - 1e-6 && sectionAt < sec.end - 1e-6) section = sec;
  const accuracy = useMemo(() => {
    if (!judgements.length) return '—';
    const a = sectionAccuracy(judgements, section ?? { start: -Infinity, end: Infinity });
    return a === null ? '—' : `${Math.round(a * 100)}%`;
  }, [judgements, section]);

  // 現在這一組、再來那一組（用說的）。等待模式看練習停在哪一組，其他看播放位置
  const step = practice && !rhythm && !peeking ? practice.current : null;
  const groupNow = lastAtOrBefore(groupStarts, step ? step.time + 1e-3 : position + 0.06);
  const say = (i: number) => {
    const grp = fingered.groups[i];
    if (!grp) return EMPTY_SAY;
    return sayGroup(grp.spots, strings, grp.spots.length > 2 ? chordFromPitches(grp.spots.map((x) => x.pitch)) : null);
  };
  // say 只看 fingered、strings 與語言
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const nowSay = useMemo(() => say(groupNow), [groupNow, fingered, strings, t]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const nextSay = useMemo(() => say(groupNow + 1), [groupNow, fingered, strings, t]);

  const colors = useRef<LaneColors | null>(null);
  const scene = useRef<LaneScene | null>(null);
  const raf = useRef(0);
  const clearTimer = useRef(0);
  const tracker = useRef(new JudgeTracker());

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setSize((old) => (old.w === el.clientWidth && old.h === el.clientHeight ? old : { w: el.clientWidth, h: el.clientHeight }));
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 判定線的位置跟畫的時候同一個算法（hitLineX），尺寸變了才回報
  useEffect(() => {
    if (strings) onHitLine?.(hitX);
  }, [hitX, strings, onHitLine]);

  useLayoutEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = devicePixelRatio || 1;
    cv.width = Math.round(size.w * dpr);
    cv.height = Math.round(size.h * dpr);
  }, [size]);

  // 主題、樂器換了：重讀顏色（下面每次渲染都會重畫，所以畫面跟著換）
  useLayoutEffect(() => {
    if (boxRef.current) colors.current = readLaneColors(boxRef.current);
  }, [theme, instrument]);

  // 排版換了才重建 scene；每一格只改會動的欄位
  useLayoutEffect(() => {
    if (!colors.current || !strings) return;
    const old = scene.current;
    scene.current = {
      w: size.w,
      h: size.h,
      dpr: devicePixelRatio || 1,
      colors: colors.current,
      strings,
      guitar: instrument === 'guitar',
      labels,
      gutter: laneGutter(size.w),
      rows,
      hitX,
      pxPerSec: speed,
      song,
      fit,
      chords,
      bars,
      barLead: rows.digit * 0.36 + 6,
      holdSec: gapSec * 1.4,
      position,
      waiting,
      practice,
      rhythm,
      fx: old && old.practice === practice ? old.fx : null,
      still: !!reduceMotion?.matches,
      bar: old?.bars === bars ? old.bar : -1,
      turnedAt: -Infinity,
      drawn: new Float32Array(song.notes.length).fill(NaN),
    };
    // position、waiting 每次畫之前會補上，不用列在這裡
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, theme, instrument, strings, labels, rows, hitX, speed, gapSec, song, fit, chords, bars, practice, rhythm]);

  /** 判定紙片：內容和 data-judge 只在換判定時改 */
  const showJudge = (kind: string, delta: number | null) => {
    const box = boxRef.current;
    if (!box || box.dataset.judge === kind) {
      // 同一種判定接著來：時間差還是要換
      if (kind && kind !== 'done' && deltaRef.current) {
        const text = formatDelta(delta);
        if (deltaRef.current.textContent !== text) deltaRef.current.textContent = text;
      }
      return;
    }
    box.dataset.judge = kind;
    if (!kind || kind === 'done') return; // 淡出時字留著
    box.dataset.verdict = kind;
    if (wordRef.current) wordRef.current.textContent = judgeLabel(kind as JudgeFx['kind']);
    if (deltaRef.current) deltaRef.current.textContent = formatDelta(delta);
  };

  const drawRef = useRef<(now: number) => void>(() => {});
  drawRef.current = (now: number) => {
    const s = scene.current;
    const g = canvasRef.current?.getContext('2d');
    if (!s || !g || paused) return;
    s.position = position;
    s.waiting = waiting;
    s.still = !!reduceMotion?.matches;

    // 新判完的組：放到判定區（第一次看到這個練習物件時不放，免得把舊的判定全放一次）
    if (practice) {
      const fresh = tracker.current.update(practice, judgements);
      const last = fresh[fresh.length - 1];
      if (last) s.fx = { index: last.index, kind: last.verdict as JudgeFx['kind'], deltaMs: last.deltaMs ?? null, at: now };
    } else {
      tracker.current.update(null, NONE);
      s.fx = null;
    }

    const moving = paintLane(g, s, now);

    if (practice && !rhythm && practice.wrong.size > 0) showJudge('wrong', null); // 等待模式按著錯的音
    else if (s.fx && judgeAlpha(now - s.fx.at) > 0) showJudge(s.fx.kind === 'hit' ? 'done' : s.fx.kind, s.fx.deltaMs);
    else showJudge('', null);

    // 停著等使用者彈、或判定特效還在動：自己接著畫（減少動態效果時不動）
    if (!s.still && (moving || fxLive(s.fx, now)) && !raf.current) {
      raf.current = requestAnimationFrame((t) => {
        raf.current = 0;
        drawRef.current(t);
      });
    }
    // 減少動態效果：不一格一格淡出，判定字停完後重畫一次把它收掉
    if (s.still && s.fx && fxLive(s.fx, now) && !clearTimer.current) {
      clearTimer.current = window.setTimeout(
        () => {
          clearTimer.current = 0;
          drawRef.current(performance.now());
        },
        JUDGE_HOLD_MS + JUDGE_FADE_MS - (now - s.fx.at) + 20,
      );
    }
  };

  useEffect(() => {
    drawRef.current(performance.now());
  });

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      clearTimeout(clearTimer.current);
      raf.current = 0;
      clearTimer.current = 0;
    },
    [],
  );

  const pick = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    const s = scene.current;
    if (!s || !onPick) return;
    const box = e.currentTarget.getBoundingClientRect();
    const i = laneHit(s, e.clientX - box.left, e.clientY - box.top);
    const note = i >= 0 ? placed[i] : i < -1 ? looseNotes[-2 - i] : undefined;
    if (note) onPick(note);
  };

  const judgeRoom = hitX - rows.digit * 0.36 - laneGutter(size.w) - 8;
  // 換語言（t、words）、換尺寸時重量
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const em = useMemo(() => judgeEm(wordEm), [t, words, size.w]);
  // 中文兩個字的字級不變；比兩個字寬的語言照量到的寬度縮，紙片比 judgeRoom 窄 4 px（tabLane.css）
  const judgeSize = em > 2 ? Math.max(10, Math.floor(Math.min(60, rows.gap * 0.62, (judgeRoom - 4) / (em + 0.1)))) : Math.round(Math.max(20, Math.min(60, rows.gap * 0.62, judgeRoom / 2.2)));
  const style = useMemo(
    () =>
      ({
        ...stageVars(instrument, theme),
        '--lane-judge-left': `${laneGutter(size.w) + 2}px`,
        '--lane-judge-w': `${Math.round(judgeRoom)}px`,
        '--lane-judge-size': `${judgeSize}px`,
      }) as CSSProperties,
    [instrument, theme, size.w, judgeRoom, judgeSize],
  );

  return (
    <div
      className={`tab-lane ${instrument}`}
      ref={boxRef}
      style={style}
      data-score-inst={instrument}
      data-fingers={showFingers ? 'on' : 'off'}
      data-compact={compact || undefined}
      data-hit-x={strings ? hitX : undefined}
      data-strings={strings || undefined}
      data-line-top={Math.round(rows.top)}
      data-line-gap={rows.gap.toFixed(1)}
      data-tuning={lowG ? 'low-g' : undefined}
    >
      <div className="tab-lane-stage" ref={stageRef}>
        {/* 用鍵盤的人從「改指法」按鈕進去，一樣能選每個音 */}
        <canvas ref={canvasRef} onClick={onPick && pick} style={onPick && { cursor: 'pointer' }} role="img" aria-label={t.laneLabel(instrumentName(instrument), showFingers)} />
        <JudgeCard wordRef={wordRef} deltaRef={deltaRef} />
      </div>
      <Say now={nowSay} next={nextSay} last={groupNow >= 0 && groupNow === groupStarts.length - 1} />
      <LaneFoot
        on={!!practice}
        score={judged.current.score}
        combo={judged.current.combo}
        accuracy={accuracy}
        bySection={!!section}
        showFingers={showFingers}
        toggleRef={toggleRef}
        compact={compact}
        canPick={!!onPick}
      />
    </div>
  );
}

/** 判定的紙片：形狀加字。哪一種由 .tab-lane 的 data-verdict 決定（tabLane.css），內容直接改 DOM，不重新渲染 */
const JudgeCard = memo(function JudgeCard({ wordRef, deltaRef }: { wordRef: React.RefObject<HTMLElement | null>; deltaRef: React.RefObject<HTMLElement | null> }) {
  return (
    <div className="tab-lane-judge" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
        <path className="v-onTime" d="M3 13l6 6L21 5" />
        <path className="v-early" d="M20 4L9 12l11 8M4 4v16" />
        <path className="v-late" d="M4 4l11 8L4 20M20 4v16" />
        <path className="v-missed" d="M5 12h14" />
        <path className="v-wrong" d="M5 5l14 14M19 5L5 19" />
      </svg>
      <b ref={wordRef} />
      <small className="num" ref={deltaRef} />
    </div>
  );
});

const Say = memo(function Say({ now, next, last }: { now: { pos: string; finger: string }; next: { pos: string; finger: string }; last: boolean }) {
  const t = useMessages(tabLaneMessages);
  const aside = (text: string) => <span className="tab-lane-say-finger">{text}</span>;
  return (
    <div className="tab-lane-say" data-testid="tab-lane-say">
      <strong className="tab-lane-now">{now.pos && rich(t.sayNow(now.pos, now.finger, aside))}</strong>
      <span className="tab-lane-next">{next.pos ? rich(t.sayNext(next.pos, next.finger, aside)) : last ? t.sayLast : ''}</span>
    </div>
  );
});

const LaneFoot = memo(function LaneFoot({ on, score, combo, accuracy, bySection, showFingers, toggleRef, compact, canPick }: {
  on: boolean;
  score: string;
  combo: number;
  accuracy: string;
  bySection: boolean;
  showFingers: boolean;
  toggleRef: React.RefObject<() => void>;
  compact: boolean;
  canPick: boolean;
}) {
  const t = useMessages(tabLaneMessages);
  return (
    <div className="tab-lane-bar">
      {on && (
        <dl className="tab-lane-stats" aria-label={t.stats}>
          <div>
            <dt>{t.score}</dt>
            <dd className="num">{score}</dd>
          </div>
          <div>
            <dt>{t.combo}</dt>
            <dd className="num">×{combo}</dd>
          </div>
          <div>
            <dt>{bySection ? t.accuracySection : t.accuracy}</dt>
            <dd className="num">{accuracy}</dd>
          </div>
        </dl>
      )}
      {!compact && (
        <span className="tab-lane-tools">
          <span className="tab-lane-hint" aria-hidden="true">
            {t.hint(canPick, showFingers)}
          </span>
          <button type="button" className="tab-lane-fingers" aria-pressed={showFingers} onClick={() => toggleRef.current()}>
            {t.showFingers}
          </button>
        </span>
      )}
    </div>
  );
});
