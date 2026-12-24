/**
 * 小練習「打拍子」。鋼琴看音符與休止符（兩小節，拍兩遍）；吉他、烏克麗麗看上下刷的箭頭（一小節，重複四遍，像伴奏）。
 * 用空白鍵、畫面上的按鈕或接上的 MIDI 琴拍，不用麥克風。
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { seededRng } from '@arpeglow/midi-core/drillQuiz';
import { drillKey } from '@arpeglow/midi-core/drillRecords';
import type { RhythmStats, RhythmStepResult, TimingVerdict } from '@arpeglow/midi-core/rhythm';
import {
  BEATS_PER_BAR,
  Q_PER_BAR,
  summarizeTaps,
  TAP_LEVELS,
  TAP_REPEATS,
  TAP_ROUNDS,
  tapAdvice,
  tapPatterns,
  type TapAdvice,
  type TapFigure,
  type TapInstrument,
  type TapPattern,
  type TapSummary,
} from '@arpeglow/midi-core/tapDrill';
import { strokePath } from '../chords/marks';
import { Icon } from '../components/Icon';
import { getAudioContext } from '../transcribe/audio';
import { midiHub } from '../transcribe/midiAccess';
import { useWakeLock } from '../transcribe/useWakeLock';
import { useStringOpen } from '../ukuleleStrings';
import { DrillDone, DrillFrame, quickDrill, type BestInfo, type DrillNav } from './drillFrame';
import { saveResult } from './drillStore';
import { PianoConnect } from './PianoConnect';
import { looksLikeLatency, playDemo, TapRun } from './tapRun';

const BarStaff = lazy(() => import('./BarStaff'));

const SPEEDS = [
  { id: 'slow', label: '慢', rate: 0.75 },
  { id: '', label: '標準', rate: 1 },
  { id: 'fast', label: '快', rate: 1.25 },
] as const;

/** 判定用字：一個字，十六分音符擠在一起時也放得下 */
const WORD: Record<TimingVerdict, string> = { onTime: '準', early: '早', late: '晚', missed: '漏' };

const ADVICE: Record<TapAdvice, string> = {
  good: '很穩！',
  missed: '有幾下沒拍到。先按「先聽一次」，或選慢速，跟著數「1 2 3 4」。',
  extra: '多拍了幾下。空的地方手也要照樣數拍子，只是不拍下去。',
  early: '大多拍早了。等聽到嘀嗒再拍，不要搶。',
  late: '大多拍晚了。心裡先數出下一拍，手跟著嘀嗒一起落下。',
  uneven: '有時早、有時晚。選慢速再練一次，先求穩再加快。',
};

/** 一題結束後，空白鍵要停這麼久才會變成「下一題」 */
const STILL_MS = 1200;

type Phase = 'ready' | 'demo' | 'run' | 'review';

export default function TapDrill({ instrument, levelId, title, nav }: { instrument: TapInstrument; levelId: string; title: string; nav: DrillNav }) {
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
      <DrillFrame drill="tap" title={title} level={level.label}>
        <DrillDone
          score={s.score}
          best={best}
          stats={[
            { label: '準', value: `${s.onTime} / ${s.total}` },
            { label: '早', value: String(s.early) },
            { label: '晚', value: String(s.late) },
            { label: '漏掉', value: String(s.missed) },
            { label: '多拍', value: String(s.extra) },
            ...(s.meanOffsetMs !== null ? [{ label: '平均', value: s.meanOffsetMs === 0 ? '剛好' : `${s.meanOffsetMs > 0 ? '晚' : '早'} ${Math.abs(s.meanOffsetMs)} 毫秒` }] : []),
          ]}
          advice={
            latency
              ? '你每一下都晚差不多的時間，可能是藍牙耳機或喇叭的延遲。改用有線耳機或電腦喇叭再試一次。'
              : tapAdvice(s) === 'good' && instrument !== 'piano'
                ? `很穩！拿起${instrument === 'guitar' ? '吉他' : '烏克麗麗'}，按一個和弦，用同樣的刷法刷刷看。`
                : ADVICE[tapAdvice(s)]
          }
          onAgain={again}
          next={nav.next}
        />
      </DrillFrame>
    );
  }

  const running = phase === 'run';
  const verb = instrument === 'piano' ? '拍' : '刷';
  const started = stats.length > 0 || running;
  const last = round + 1 >= patterns.length;
  const barBeat = beat === null ? null : ((beat % BEATS_PER_BAR) + BEATS_PER_BAR) % BEATS_PER_BAR;
  const pass = running && beat !== null && beat >= 0 ? Math.min(repeats, Math.floor(beat / (pattern.bars * BEATS_PER_BAR)) + 1) : 0;
  const summary = phase === 'review' ? summarizeTaps(stats.slice(-1)) : null;

  return (
    <DrillFrame drill="tap" title={title} level={level.label} progress={`第 ${round + 1} / ${patterns.length} 題`}>
      {!started && (
        <div className="drill-ready">
          <p>
            {instrument === 'piano'
              ? '先聽四下預備拍，再照著譜拍，每一題拍兩遍。'
              : '手像刷弦一樣一直上下擺，看到深色的箭頭才「刷」下去。先聽四下預備拍，每一題刷四遍。'}
            用空白鍵或下面的按鈕{instrument === 'piano' && '，接上的琴按任何一個鍵也可以'}。
          </p>
          {instrument === 'piano' && <PianoConnect fallback="沒有琴就用空白鍵。" />}
          <div className="tap-speed" role="radiogroup" aria-label="速度">
            {SPEEDS.map((s) => (
              <label key={s.id}>
                <input type="radio" name="tap-speed" checked={speed === s.id} disabled={phase === 'demo'} onChange={() => setSpeed(s.id)} />
                <span>
                  {s.label} <small>♩ = {Math.round(level.bpm * s.rate)}</small>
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
        {phase === 'demo' ? (
          '先聽一次…'
        ) : running ? (
          pass === 0 ? (
            '預備…'
          ) : (
            `第 ${pass} / ${repeats} 遍`
          )
        ) : summary ? (
          <>
            準 {summary.onTime}、早 {summary.early}、晚 {summary.late}、漏掉 {summary.missed}
            {extra > 0 && `、多拍 ${extra}`}
          </>
        ) : (
          '準備好就按開始'
        )}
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
          {verb}
          <small>空白鍵也可以</small>
        </button>
      ) : (
        <div className="drill-actions">
          {phase === 'review' ? (
            <button type="button" className="btn primary lg" onClick={advance} data-testid="tap-next">
              {last ? '看結果' : '下一題'}
            </button>
          ) : (
            <>
              <button type="button" className="btn primary lg" onClick={() => void begin()} data-testid="drill-start">
                <Icon name="play" /> 開始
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
                <Icon name={phase === 'demo' ? 'stop' : 'headphones'} /> {phase === 'demo' ? '停止' : '先聽一次'}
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
    ? `一小節的刷法：${pattern.strokes.map((s) => (s === 'D' ? '下' : s === 'U' ? '上' : s === 'X' ? '切音' : '空')).join('、')}`
    : `兩小節的節奏：${pattern.figures.map((f) => `${f.dur / 4} 拍${f.rest ? '休止' : ''}`).join('、')}`;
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
                {WORD[res.verdict]}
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
