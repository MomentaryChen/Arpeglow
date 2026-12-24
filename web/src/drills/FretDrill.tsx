/**
 * 小練習「指板找音」（吉他、烏克麗麗）：題目說哪根弦、哪個音，在指板上按那一格。
 *
 * 指板是這裡自己畫的，不是 transcribe/Fretboard.tsx：那一個照音高標記（同一個音在別根弦的位置會一起亮）、
 * 每一格都發鋼琴聲，而且固定畫整條指板；這裡要知道按的是哪一格、只畫這一級的幾格（手機不用左右滑），發這把琴的聲音。
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { QuizSession, type QuizSummary } from '@arpeglow/midi-core/drillQuiz';
import { drillKey } from '@arpeglow/midi-core/drillRecords';
import { cellName, defaultOpen, FRET_LEVELS, fretItemName, fretItems, stringNumberOf, type FretInstrument, type FretItem } from '@arpeglow/midi-core/fretDrill';
import { playString, stopAllStringVoices } from '@arpeglow/midi-core/stringVoice';
import { getAudioContext } from '../transcribe/audio';
import { loadNoteNames } from '../transcribe/transportPrefs';
import { useStringOpen } from '../ukuleleStrings';
import { DrillDone, DrillFrame, secText, type BestInfo, type DrillNav } from './drillFrame';
import { currentRecords, saveResult } from './drillStore';

const NEXT_MS = 550;
const FIXED_MS = 1000;

interface Feedback {
  kind: 'right' | 'wrong' | 'fixed';
  string: number;
  fret: number;
}

export default function FretDrill({ instrument, levelId, title, nav }: { instrument: FretInstrument; levelId: string; title: string; nav: DrillNav }) {
  const levels = FRET_LEVELS[instrument];
  const level = levels.find((l) => l.id === levelId) ?? levels[0];
  const open = useStringOpen(instrument) ?? defaultOpen(instrument);
  const style = loadNoteNames() === 'solfege' ? 'solfege' : 'letter';
  const items = useMemo(() => fretItems(level, open), [level, open]);
  const key = drillKey(instrument, 'frets', level.id);

  const [session, setSession] = useState<QuizSession<FretItem> | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [done, setDone] = useState<{ summary: QuizSummary; best: BestInfo } | null>(null);
  const [, redraw] = useState(0);
  const shownAt = useRef(0);
  const timer = useRef<number | undefined>(undefined);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      stopAllStringVoices(getAudioContext());
    },
    [],
  );

  function start() {
    void getAudioContext().resume();
    setFeedback(null);
    setDone(null);
    setSession(new QuizSession(items, Math.random, undefined, currentRecords().misses[key]));
  }

  function press(string: number, fret: number, stamp: number) {
    const s = session;
    if (!s || s.finished) return;
    playString(getAudioContext(), getAudioContext().destination, { instrument, pitch: open[string] + fret, string });
    const right = s.current.string === string && s.current.fret === fret;
    const result = s.attempt(right, (stamp > 0 ? stamp : performance.now()) - shownAt.current);
    if (!result) return;
    if (result === 'wrong' || result === 'again') {
      setFeedback({ kind: 'wrong', string, fret });
      return;
    }
    setFeedback({ kind: result, string, fret });
    timer.current = window.setTimeout(
      () => {
        setFeedback(null);
        if (s.advance()) {
          redraw((n) => n + 1);
          return;
        }
        const summary = s.summary();
        setDone({ summary, best: saveResult({ key, score: summary.score, avgMs: summary.avgMs ?? undefined, at: Date.now() }, { key, map: s.missMap() }) });
      },
      result === 'right' ? NEXT_MS : FIXED_MS,
    );
  }

  const running = session !== null && !done;
  const item = running ? session.current : null;
  const number = session?.number ?? 0;
  useLayoutEffect(() => {
    if (item) shownAt.current = performance.now();
  }, [item, number]);

  const count = open.length;
  const stringText = (i: number) => `第 ${stringNumberOf(i, count)} 弦`;
  const fretText = (f: number) => (f === 0 ? '空弦' : `第 ${f} 格`);

  if (done) {
    const { summary, best } = done;
    const byId = new Map(items.map((i) => [i.id, i]));
    const missed = summary.missed.map((m) => byId.get(m.id)!);
    return (
      <DrillFrame drill="frets" title={title} level={level.label}>
        <DrillDone
          score={summary.score}
          best={best}
          stats={[
            { label: '答對', value: `${summary.correct} / ${summary.total}` },
            { label: '平均', value: summary.avgMs === null ? '—' : secText(summary.avgMs) },
          ]}
          advice={
            missed.length
              ? '拿起琴，把下面這幾格各彈一次，邊彈邊說音名。下次它們會多出現幾次。'
              : instrument === 'guitar'
                ? '全對！拿起吉他，不看指板再找一次。'
                : '全對！拿起烏克麗麗，試著把一首歌的旋律找出來。'
          }
          onAgain={start}
          next={nav.next}
        >
          {missed.length > 0 && (
            <div className="drill-missed">
              <h2>找錯的音</h2>
              <ul>
                {missed.map((i) => (
                  <li key={i.id}>
                    <strong>{fretItemName(i, style)}</strong>
                    <span>
                      {stringText(i.string)}，{fretText(i.fret)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </DrillDone>
      </DrillFrame>
    );
  }

  if (!item)
    return (
      <DrillFrame drill="frets" title={title} level={level.label}>
        <div className="drill-ready">
          <p>題目會說哪根弦、哪個音，在指板上點那一格，共 20 題。指板最上面是最細的 1 弦，跟六線譜的方向一樣。</p>
          {instrument === 'ukulele' && <p className="drill-note">4 弦目前是{open[0] < open[1] ? '低音 G' : '高音 G'}，要換可以到調音器選。</p>}
          <button type="button" className="btn primary lg" onClick={start} data-testid="drill-start">
            開始
          </button>
        </div>
      </DrillFrame>
    );

  const name = fretItemName(item, style);
  const frets = Array.from({ length: level.to - level.from + 1 }, (_, i) => level.from + i);
  const strings = open.map((pitch, i) => ({ pitch, i })).reverse();
  const reveal = feedback !== null;
  return (
    <DrillFrame drill="frets" title={title} level={level.label} progress={`第 ${number} / ${session!.length} 題`}>
      <p className="fret-ask" data-testid="fret-question" data-string={item.string} data-fret={item.fret}>
        <span>
          {stringText(item.string)}（{cellName(open[item.string], style)} 弦）的
        </span>
        <strong>{name}</strong>
      </p>
      <div className="fret-board" role="group" aria-label={instrument === 'guitar' ? '吉他指板' : '烏克麗麗指板'} style={{ gridTemplateColumns: `auto repeat(${frets.length}, minmax(0, 1fr))` }}>
        <span />
        {frets.map((f) => (
          <span key={f} className="fret-num">
            {f === 0 ? '空' : f}
          </span>
        ))}
        {strings.map(({ pitch, i }) => (
          <div key={i} className="fret-row" data-asked={i === item.string || undefined}>
            <span className="fret-string">
              {stringNumberOf(i, count)}
              <small>{cellName(pitch, style)}</small>
            </span>
            {frets.map((f) => {
              const target = reveal && item.string === i && item.fret === f;
              const wrong = feedback?.kind === 'wrong' && feedback.string === i && feedback.fret === f;
              return (
                <button
                  key={f}
                  type="button"
                  className={`fret-cell${f === 0 ? ' open' : ''}${target ? (feedback!.kind === 'wrong' ? ' target' : ' ok') : ''}${wrong ? ' wrong' : ''}`}
                  aria-label={`${stringText(i)}，${fretText(f)}`}
                  // 粗弦畫粗一點
                  style={{ ['--string-w' as string]: `${1 + (count - 1 - i) * (instrument === 'guitar' ? 0.5 : 0.25)}px` }}
                  onClick={(e) => press(i, f, e.timeStamp)}
                >
                  {(target || wrong) && <span>{target ? name : cellName(open[i] + f, style)}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p className="drill-say" role="status" data-kind={feedback?.kind ?? 'ask'} data-testid="drill-say">
        {!feedback ? (
          '點出這一格'
        ) : feedback.kind === 'wrong' ? (
          <>
            你點的是 {stringText(feedback.string)}的 {cellName(open[feedback.string] + feedback.fret, style)}。<strong>{name}</strong> 在{fretText(item.fret)}，點一次繼續
          </>
        ) : (
          <>
            對，<strong>{name}</strong> 在{stringText(item.string)}
            {fretText(item.fret)}
          </>
        )}
      </p>
    </DrillFrame>
  );
}
