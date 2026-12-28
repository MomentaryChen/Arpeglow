/** 小練習「認音」（鋼琴）：譜上一次一個音，用接上的琴、螢幕鍵盤或電腦鍵盤按出來 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { QuizSession, type QuizSummary } from '@arpeglow/midi-core/drillQuiz';
import { drillKey } from '@arpeglow/midi-core/drillRecords';
import { noteItemName, noteItems, NOTE_LEVELS, octaveToReach, type NoteItem } from '@arpeglow/midi-core/noteDrill';
import { noteLabel } from '@arpeglow/midi-core/noteNames'; // pragma: allowlist secret
import { rich, useMessages } from '../i18n';
import { getAudioContext } from '../transcribe/audio';
import { shiftOctave, useComputerKeys } from '../transcribe/computerKeys';
import { midiHub } from '../transcribe/midiAccess';
import { keyRect, PianoKeyboard } from '../transcribe/PianoKeyboard';
import { loadNoteNames } from '../transcribe/transportPrefs';
import { DrillDone, DrillFrame, quickDrill, type BestInfo, type DrillNav } from './drillFrame';
import { currentRecords, saveResult } from './drillStore';
import { drillsMessages } from './messages';
import { noteDrillMessages } from './noteDrill.messages';
import NoteStaff from './NoteStaff';
import { PianoConnect, useDeviceSound, useSounding } from './PianoConnect';

/** 答對之後停多久再出下一題；答錯改對之後多停一下，看清楚是哪個音 */
const NEXT_MS = 450;
const FIXED_MS = 900;

interface Feedback {
  kind: 'right' | 'wrong' | 'fixed';
  /** 按錯時按到的音 */
  pressed?: number;
}

export default function NoteDrill({ levelId, title, levelLabel, nav }: { levelId: string; title: string; levelLabel: string; nav: DrillNav }) {
  const t = useMessages(noteDrillMessages);
  const c = useMessages(drillsMessages);
  const level = NOTE_LEVELS.find((l) => l.id === levelId) ?? NOTE_LEVELS[0];
  const style = loadNoteNames() === 'solfege' ? 'solfege' : 'letter';
  const items = useMemo(() => noteItems(level.id), [level.id]);
  const missKey = drillKey('piano', 'notes', level.id);

  const [session, setSession] = useState<QuizSession<NoteItem> | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [done, setDone] = useState<{ summary: QuizSummary; best: BestInfo; screen: boolean } | null>(null);
  const [, redraw] = useState(0);
  /** 這一輪用過螢幕鍵盤或電腦鍵盤 */
  const usedScreen = useRef(false);
  const shownAt = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const sounding = useSounding();
  useDeviceSound();

  useEffect(() => () => clearTimeout(timer.current), []);

  function start() {
    void getAudioContext().resume();
    clearTimeout(timer.current);
    usedScreen.current = false;
    setFeedback(null);
    setDone(null);
    setSession(new QuizSession(items, Math.random, quickDrill() ? 5 : undefined, currentRecords().misses[missKey]));
  }

  function finish(s: QuizSession<NoteItem>) {
    const summary = s.summary();
    const screen = usedScreen.current;
    const best = saveResult(
      { key: drillKey('piano', 'notes', level.id, screen ? 'screen' : 'device'), score: summary.score, avgMs: summary.avgMs ?? undefined, at: Date.now() },
      { key: missKey, map: s.missMap() },
    );
    setDone({ summary, best, screen });
  }

  function press(pitch: number, stamp: number, screen: boolean) {
    const s = session;
    if (!s || s.finished) return;
    // 事件的時間不合理（0 或別的時鐘）就用現在
    const now = performance.now();
    const at = stamp > 0 && Math.abs(now - stamp) < 2000 ? stamp : now;
    const result = s.attempt(pitch === s.current.pitch, at - shownAt.current);
    if (!result) return;
    if (screen) usedScreen.current = true;
    if (result === 'wrong' || result === 'again') {
      setFeedback({ kind: 'wrong', pressed: pitch });
      return;
    }
    setFeedback({ kind: result });
    timer.current = window.setTimeout(
      () => {
        setFeedback(null);
        if (s.advance()) redraw((n) => n + 1);
        else finish(s);
      },
      result === 'right' ? NEXT_MS : FIXED_MS,
    );
  }

  const latest = useRef(press);
  latest.current = press;
  useEffect(
    () =>
      midiHub().onInput((e, t, source) => {
        if (e.type === 'noteon' && source !== 'mic') latest.current(e.pitch, t, source === 'screen');
      }),
    [],
  );

  const running = session !== null && !done;
  const item = running ? session.current : null;
  const number = session?.number ?? 0;
  useLayoutEffect(() => {
    if (item) shownAt.current = performance.now();
  }, [item, number]);

  // 電腦鍵盤彈不到這一題時，自動移到彈得到的八度
  const { octave } = useComputerKeys();
  const octaveRef = useRef(octave);
  octaveRef.current = octave;
  useEffect(() => {
    if (item) shiftOctave(octaveToReach(item.pitch, octaveRef.current) - octaveRef.current);
  }, [item]);

  const progress = running ? c.progress(number, session.length) : undefined;

  if (done) {
    const { summary, best, screen } = done;
    const byId = new Map(items.map((i) => [i.id, i]));
    const missed = summary.missed.map((m) => byId.get(m.id)!);
    return (
      <DrillFrame drill="notes" title={title} level={levelLabel}>
        <DrillDone
          score={summary.score}
          best={best}
          stats={[
            { label: c.correct, value: `${summary.correct} / ${summary.total}` },
            { label: c.average, value: summary.avgMs === null ? '—' : c.seconds(summary.avgMs) },
          ]}
          advice={
            missed.length
              ? t.adviceMissed
              : (summary.avgMs ?? 0) > 3000
                ? t.adviceSlow
                : t.adviceFast
          }
          note={screen ? t.screenNote : undefined}
          onAgain={start}
          next={nav.next}
        >
          {missed.length > 0 && (
            <div className="drill-missed">
              <h2>{t.missed}</h2>
              <ul>
                {missed.map((i) => (
                  <li key={i.id}>
                    <span>{t.staff[i.staff]}</span>
                    <strong>{noteItemName(i, style)}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </DrillDone>
      </DrillFrame>
    );
  }

  const name = item ? noteItemName(item, style) : '';
  return (
    <DrillFrame drill="notes" title={title} level={levelLabel} progress={progress}>
      {!item ? (
        <div className="drill-ready">
          <p>{t.intro}</p>
          <PianoConnect fallback={t.noPiano} />
          <button type="button" className="btn primary lg" onClick={start} data-testid="drill-start">
            {c.start}
          </button>
        </div>
      ) : (
        <>
          <NoteStaff item={item} staves={level.staves} state={!feedback ? 'ask' : feedback.kind === 'wrong' ? 'wrong' : 'ok'} />
          <p className="drill-say" role="status" data-kind={feedback?.kind ?? 'ask'} data-testid="drill-say">
            {!feedback
              ? t.ask
              : rich(
                  feedback.kind === 'wrong'
                    ? t.wrong(noteLabel(feedback.pressed!, { style, spelling: 'common' }), name, (text) => <strong>{text}</strong>)
                    : t.right(name, (text) => <strong>{text}</strong>),
                )}
          </p>
          <DrillKeys item={item} items={items} live={sounding} feedback={feedback} />
        </>
      )}
    </DrillFrame>
  );
}

/**
 * 作答的鍵盤。手機放不下 88 鍵：每一題把鍵盤捲到這一行譜會用到的範圍（範圍太寬就捲到音所在的那一半），不用自己滑。
 * 跟 PianoKeyboard 一起掛上：它出現時會自己置中在中央 C，這裡的 effect 要排在它後面。
 */
function DrillKeys({ item, items, live, feedback }: { item: NoteItem; items: readonly NoteItem[]; live: Set<number>; feedback: Feedback | null }) {
  const kbd = useRef<HTMLDivElement>(null);
  const scrollToRange = () => {
    const el = kbd.current?.querySelector<HTMLElement>('.kbd-scroll');
    if (!el || el.scrollWidth <= el.clientWidth) return;
    const xs = items.filter((i) => i.staff === item.staff).map((i) => keyRect(i.pitch, el.scrollWidth));
    const lo = Math.min(...xs.map((r) => r.x));
    const hi = Math.max(...xs.map((r) => r.x + r.w));
    const here = keyRect(item.pitch, el.scrollWidth).x;
    const view = el.clientWidth;
    el.scrollLeft = hi - lo <= view ? (lo + hi - view) / 2 : here < (lo + hi) / 2 ? lo - 4 : hi - view + 4;
  };
  const latest = useRef(scrollToRange);
  latest.current = scrollToRange;
  useEffect(() => latest.current(), []);
  // 換題時在畫出來之前就捲好，琴鍵不會跳一下
  useLayoutEffect(() => latest.current(), [item]);
  return (
    <div className="drill-kbd" ref={kbd}>
      <PianoKeyboard
        notes={[]}
        position={0}
        live={live}
        wrong={feedback?.kind === 'wrong' ? new Set([feedback.pressed!]) : undefined}
        practiceKeys={{
          target: new Set(feedback?.kind === 'wrong' ? [item.pitch] : []),
          hit: new Set(feedback && feedback.kind !== 'wrong' ? [item.pitch] : []),
        }}
      />
    </div>
  );
}
