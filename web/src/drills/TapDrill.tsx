/**
 * 小練習「打拍子」。鋼琴看音符與休止符（兩小節，拍兩遍）；吉他、烏克麗麗看上下刷的箭頭（一小節，重複四遍，像伴奏）。
 * 用空白鍵、畫面上的按鈕或接上的 MIDI 琴拍，不用麥克風。
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { seededRng } from '@arpeglow/midi-core/drillQuiz';
import { drillKey } from '@arpeglow/midi-core/drillRecords';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import type { RhythmStats, RhythmStepResult } from '@arpeglow/midi-core/rhythm';
import {
  BEATS_PER_BAR,
  Q_PER_BAR,
  summarizeTaps,
  TAP_LEVELS,
  TAP_REPEATS,
  TAP_ROUNDS,
  tapAdvice,
  tapPatterns,
  type TapFigure,
  type TapInstrument,
  type TapPattern,
  type TapSummary,
} from '@arpeglow/midi-core/tapDrill';
import { strokePath } from '../chords/marks';
import { Icon } from '../components/Icon';
import { useMessages, withMessages } from '../i18n';
import { getAudioContext } from '../transcribe/audio';
import { midiHub } from '../transcribe/midiAccess';
import { withMusicFont } from '../transcribe/musicFont';
import { useWakeLock } from '../transcribe/useWakeLock';
import { useStringOpen } from '../ukuleleStrings';
import { DrillDone, DrillFrame, quickDrill, type BestInfo, type DrillNav } from './drillFrame';
import { saveResult } from './drillStore';
import { drillsMessages } from './messages';
import { PianoConnect } from './PianoConnect';
import { tapDrillMessages } from './tapDrill.messages';
import { looksLikeLatency, playDemo, TapRun } from './tapRun';

const BarStaff = lazy(withMessages(withMusicFont(() => import('./BarStaff'))));

const SPEEDS = [
  { id: 'slow', rate: 0.75 },
  { id: '', rate: 1 },
  { id: 'fast', rate: 1.25 },
] as const;

/** 一題結束後，空白鍵要停這麼久才會變成「下一題」 */
const STILL_MS = 1200;

type Phase = 'ready' | 'demo' | 'run' | 'review';

export default function TapDrill({
  instrument,
  levelId,
  title,
  levelLabel,
  nav,
}: {
  instrument: TapInstrument;
  levelId: string;
  title: string;
  levelLabel: string;
  nav: DrillNav;
}) {
  const t = useMessages(tapDrillMessages);
  const c = useMessages(drillsMessages);
  const levels = TAP_LEVELS[instrument];
  const level = levels.find((l) => l.id === levelId) ?? levels[0];
  const open = useStringOpen(instrument);
  const isQuick = useMemo(quickDrill, []);
  const rounds = isQuick ? 1 : TAP_ROUNDS;
  const repeats = isQuick ? 1 : TAP_REPEATS[instrument];

  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const patterns = useMemo(() => tapPatterns(instrument, level, seededRng(seed), rounds), [instrument, level, seed, rounds]);
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<Phase>('ready');
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]['id']>('');
  const [beat, setBeat] = useState<number | null>(null);
  const [results, setResults] = useState<ReadonlyMap<number, RhythmStepResult>>(new Map());
  const [extra, setExtra] = useState(0);
  const [stats, setStats] = useState<RhythmStats[]>([]);
  const [done, setDone] = useState<{ summary: TapSummary; best: BestInfo; latency: boolean } | null>(null);

  const pattern = patterns[round];
  const rate = SPEEDS.find((s) => s.id === speed)!.rate;
  const bpm = isQuick ? 120 : Math.round(level.bpm * rate);
  const run = useRef<TapRun | null>(null);
  const stopDemo = useRef<(() => void) | null>(null);
  const deltas = useRef<number[]>([]);
  /** 這一題什麼時候結束的：剛結束時多拍的空白鍵不要當成「下一題」 */
  const endedAt = useRef(-Infinity);
  const pad = useRef<HTMLButtonElement>(null);
  /** 元件卸載、或等音訊解除暫停時又按了別的，就不要開始 */
  const token = useRef(0);

  function halt() {
    token.current++;
    run.current?.stop();
    run.current = null;
    stopDemo.current?.();
    stopDemo.current = null;
  }
  const haltRef = useRef(halt);
  haltRef.current = halt;
  useEffect(() => () => haltRef.current(), []);
  useWakeLock(phase === 'run');

  // 切到別的分頁時畫面的計時會停：這一題不算，回來再開始
  useEffect(() => {
    const on = () => {
      if (!document.hidden || (!run.current && !stopDemo.current)) return;
      haltRef.current();
      setBeat(null);
      setResults(new Map());
      setExtra(0);
      setPhase('ready');
    };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  async function begin(index = round) {
    halt();
    const mine = token.current;
    const ctx = getAudioContext();
    if (ctx.state !== 'running') await ctx.resume();
    if (mine !== token.current) return;
    setRound(index);
    setResults(new Map());
    setExtra(0);
    setBeat(null);
    setPhase('run');
    run.current = new TapRun(ctx, {
      instrument,
      pattern: patterns[index],
      bpm,
      repeats,
      open,
      onBeat: setBeat,
      onResult: (r) => {
        if (r.deltaMs !== null) deltas.current.push(r.deltaMs);
        setResults((m) => new Map(m).set(r.index, r));
      },
      onDone: (s) => {
        run.current = null;
        endedAt.current = performance.now();
        setBeat(null);
        setStats((list) => [...list, s]);
        setPhase('review');
      },
    });
    scrollTo(0, 0); // 手機上按「開始」時說明還在，捲下去了；開始後拍號、譜、按鈕一個畫面放得下
    pad.current?.focus({ preventScroll: true });
  }

  async function demo() {
    halt();
    const mine = token.current;
    const ctx = getAudioContext();
    if (ctx.state !== 'running') await ctx.resume();
    if (mine !== token.current) return;
    setPhase('demo');
    stopDemo.current = playDemo(ctx, { instrument, pattern, bpm, open }, () => {
      stopDemo.current = null;
      setPhase('ready');
    });
  }

  function advance() {
    if (round + 1 < patterns.length) {
      void begin(round + 1);
      return;
    }
    const summary = summarizeTaps(stats);
    const best = saveResult({ key: drillKey(instrument, 'tap', level.id, speed), score: summary.score, at: Date.now() });
    setDone({ summary, best, latency: looksLikeLatency(deltas.current) });
  }

  function again() {
    halt();
    deltas.current = [];
    setSeed((s) => s + 1);
    setStats([]);
    setRound(0);
    setResults(new Map());
    setExtra(0);
    setPhase('ready');
    setDone(null);
  }

  function tap(stamp: number) {
    if (run.current?.tap(stamp) === 'extra') setExtra((n) => n + 1);
    const el = pad.current;
    if (!el || !run.current) return;
    el.classList.remove('hit');
    void el.offsetWidth; // 重新開始動畫
    el.classList.add('hit');
  }

  const latest = useRef({ tap, phase, begin, advance, done });
  latest.current = { tap, phase, begin, advance, done };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.ctrlKey || e.metaKey || e.altKey) return;
      const now = latest.current;
      if (now.done) return;
      if (now.phase === 'run') {
        e.preventDefault(); // 不要捲動頁面，也不要按到有焦點的按鈕
        if (!e.repeat) now.tap(e.timeStamp);
        return;
      }
      // 結束後還在連著拍：不算「下一題」，停下來超過 STILL_MS 才算
      const still = performance.now() - endedAt.current < STILL_MS;
      if (still) {
        endedAt.current = performance.now();
        e.preventDefault();
        return;
      }
      // 其他時候：焦點在按鈕、連結上就照平常的行為；不然空白鍵是「開始／下一題」
      if (e.target instanceof HTMLElement && e.target.closest('button, a, input, select, textarea')) return;
      e.preventDefault();
      if (e.repeat) return;
      if (now.phase === 'ready') void now.begin();
      else if (now.phase === 'review') now.advance();
    };
    addEventListener('keydown', onKey);
    const offMidi = midiHub().onInput((e, t, source) => {
      if (e.type === 'noteon' && source === 'device' && latest.current.phase === 'run') latest.current.tap(t);
    });
    return () => {
      removeEventListener('keydown', onKey);
      offMidi();
    };
  }, []);

  if (done) {
    const { summary: s, best, latency } = done;
    return (
      <DrillFrame drill="tap" title={title} level={levelLabel}>
        <DrillDone
          score={s.score}
          best={best}
          stats={[
            { label: t.onTime, value: `${s.onTime} / ${s.total}` },
            { label: t.early, value: String(s.early) },
            { label: t.late, value: String(s.late) },
            { label: t.missed, value: String(s.missed) },
            { label: t.extra, value: String(s.extra) },
            ...(s.meanOffsetMs !== null ? [{ label: t.average, value: t.offset(s.meanOffsetMs) }] : []),
          ]}
          advice={
            latency
              ? t.latency
              : tapAdvice(s) === 'good' && instrument !== 'piano'
                ? t.steadyStrings(instrumentName(instrument))
                : t.advice[tapAdvice(s)]
          }
          onAgain={again}
          next={nav.next}
        />
      </DrillFrame>
    );
  }

  const running = phase === 'run';
  const started = stats.length > 0 || running;
  const last = round + 1 >= patterns.length;
  const barBeat = beat === null ? null : ((beat % BEATS_PER_BAR) + BEATS_PER_BAR) % BEATS_PER_BAR;
  const pass = running && beat !== null && beat >= 0 ? Math.min(repeats, Math.floor(beat / (pattern.bars * BEATS_PER_BAR)) + 1) : 0;
  const summary = phase === 'review' ? summarizeTaps(stats.slice(-1)) : null;

  return (
    <DrillFrame drill="tap" title={title} level={levelLabel} progress={c.progress(round + 1, patterns.length)}>
      {!started && (
        <div className="drill-ready">
          <p>{instrument === 'piano' ? t.readyPiano : t.readyStrings}</p>
          {instrument === 'piano' && <PianoConnect fallback={t.noPiano} />}
          <div className="tap-speed" role="radiogroup" aria-label={t.speed}>
            {SPEEDS.map((s) => (
              <label key={s.id}>
                <input type="radio" name="tap-speed" checked={speed === s.id} disabled={phase === 'demo'} onChange={() => setSpeed(s.id)} />
                <span>
                  {t.speeds[s.id || 'normal']} <small>♩ = {Math.round(level.bpm * s.rate)}</small>
                </span>
              </label>
            ))}
          </div>
        </div>
      )}

      <div className="tap-beats" data-count={beat !== null && beat < 0 ? 'in' : undefined} aria-hidden="true">
        {Array.from({ length: BEATS_PER_BAR }, (_, b) => (
          <span key={b} data-on={barBeat === b || undefined}>
            {b + 1}
          </span>
        ))}
      </div>

      <PatternView pattern={pattern} repeats={repeats} results={results} pass={pass} />

      <p className="drill-say" role="status" data-kind={phase} data-testid="drill-say">
        {phase === 'demo'
          ? t.listening
          : running
            ? pass === 0
              ? t.countIn
              : t.pass(pass, repeats)
            : summary
              ? t.counts(summary.onTime, summary.early, summary.late, summary.missed, extra)
              : t.readyWhenYouAre}
      </p>

      {running ? (
        <button
          type="button"
          ref={pad}
          className="tap-pad"
          data-testid="tap-pad"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            tap(e.timeStamp);
          }}
        >
          {instrument === 'piano' ? t.pad.tap : t.pad.strum}
          <small>{t.padSpace}</small>
        </button>
      ) : (
        <div className="drill-actions">
          {phase === 'review' ? (
            <button type="button" className="btn primary lg" onClick={advance} data-testid="tap-next">
              {last ? t.results : t.next}
            </button>
          ) : (
            <>
              <button type="button" className="btn primary lg" onClick={() => void begin()} data-testid="drill-start">
                <Icon name="play" /> {c.start}
              </button>
              <button
                type="button"
                className="btn lg"
                onClick={() => {
                  if (phase !== 'demo') return void demo();
                  halt();
                  setPhase('ready');
                }}
              >
                <Icon name={phase === 'demo' ? 'stop' : 'headphones'} /> {phase === 'demo' ? t.stop : t.listen}
              </button>
            </>
          )}
        </div>
      )}
    </DrillFrame>
  );
}

/** 節奏型與下面的判定：每一遍一排，字對齊它的音符或箭頭 */
function PatternView({ pattern, repeats, results, pass }: { pattern: TapPattern; repeats: number; results: ReadonlyMap<number, RhythmStepResult>; pass: number }) {
  const t = useMessages(tapDrillMessages);
  const bars = useMemo(
    () =>
      Array.from({ length: pattern.bars }, (_, b) => {
        const inBar = (q: number) => Math.floor(q / Q_PER_BAR) === b;
        return {
          figures: pattern.figures.filter((f) => inBar(f.q)),
          /** 這一小節的每一下是整個節奏型的第幾下 */
          hits: pattern.hits.flatMap((h, i) => (inBar(h.q) ? [i] : [])),
        };
      }),
    [pattern],
  );
  const strings = pattern.strokes.length > 0;
  const label = strings
    ? t.strumPattern(pattern.strokes)
    : t.notePattern(pattern.figures.map((f) => ({ beats: f.dur / 4, rest: f.rest })));
  return (
    <div className={`tap-pattern${strings ? ' strum' : ''}`} role="img" aria-label={label} data-testid="tap-pattern">
      {bars.map((bar, b) => (
        <PatternBar
          key={b}
          first={b === 0}
          figures={bar.figures}
          hits={bar.hits}
          pattern={pattern}
          rows={Array.from({ length: repeats }, (_, r) => ({ on: pass === r + 1, results: bar.hits.map((i) => results.get(r * pattern.hits.length + i)) }))}
        />
      ))}
    </div>
  );
}

function PatternBar({
  first,
  figures,
  hits,
  pattern,
  rows,
}: {
  first: boolean;
  figures: TapFigure[];
  hits: number[];
  pattern: TapPattern;
  rows: { on: boolean; results: (RhythmStepResult | undefined)[] }[];
}) {
  const t = useMessages(tapDrillMessages);
  const strings = pattern.strokes.length > 0;
  const [placed, setPlaced] = useState<number[]>([]);
  const xs = strings ? hits.map((i) => (pattern.hits[i].q + 2 / pattern.perBeat) / Q_PER_BAR) : placed;
  return (
    <div className="tap-bar">
      {strings ? (
        <StrumRow pattern={pattern} />
      ) : (
        <Suspense fallback={<div className="bar-staff" />}>
          <BarStaff figures={figures} first={first} onPlaced={setPlaced} />
        </Suspense>
      )}
      {rows.map((row, r) => (
        <div key={r} className="tap-marks" data-on={row.on || undefined}>
          {row.results.map((res, k) =>
            res && xs[k] !== undefined ? (
              <span key={k} data-v={res.verdict} style={{ left: `${xs[k] * 100}%` }}>
                {t.marks[res.verdict]}
              </span>
            ) : null,
          )}
        </div>
      ))}
    </div>
  );
}

const COUNT: Record<number, readonly string[]> = { 1: [''], 2: ['', '&'], 4: ['', 'e', '&', 'a'] };

/** 刷法：每一格一個箭頭，手擺過去但不碰弦的是淡的（跟和弦跟彈的刷法同一種箭頭） */
function StrumRow({ pattern }: { pattern: TapPattern }) {
  const { strokes, perBeat } = pattern;
  return (
    <div className="strum-row" style={{ gridTemplateColumns: `repeat(${strokes.length}, minmax(0, 1fr))` }} aria-hidden="true">
      {strokes.map((s, i) => {
        const up = perBeat > 1 && i % 2 === 1;
        return (
          <span key={i} data-stroke={s} data-beat={i % perBeat === 0 || undefined}>
            <svg viewBox="0 0 24 40">
              {s === 'X' ? <path d="M5 12L19 28M19 12L5 28" /> : <path d={strokePath(up, 38)} transform="translate(0.6 1)" />}
            </svg>
            <small>{i % perBeat === 0 ? i / perBeat + 1 : COUNT[perBeat][i % perBeat]}</small>
          </span>
        );
      })}
    </div>
  );
}
