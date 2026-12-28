import { useMemo } from 'react';
import { GOAL_CHOICES, parseGoals, parsePracticeDays, summarizePractice, type DayStatus, type PracticeInstrument } from '@arpeglow/midi-core/practiceDays';
import { rich, useMessages } from '../i18n';
import type { PracticeSession } from '../chords/practiceRecords';
import { PRACTICE_DAYS_KEY, PRACTICE_GOAL_KEY, saveGoal, useStored } from '../practiceDays';
import { handLabel } from '../practiceApi';
import { Link } from '../router';
import { formatWeekday } from '../format';
import { useFocusList, type FocusItem, type FocusList } from './focusItems';
import { Icon } from './Icon';
import { practiceLogPageMessages } from './practiceLogPage.messages';
import { methodLabel, type LogText } from './RhythmLogTable';
import './practiceToday.css';

/**
 * /practice 最上面：今天練了多久（每日目標、連續天數、最近 7 天）和今天練什麼。每一把琴各自一份。
 * 練習時間與弱點只在這台裝置（practiceDays.ts）
 */

const minutes = (sec: number) => Math.floor(sec / 60);
const weekday = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return formatWeekday(new Date(y, m - 1, d));
};

function DayBar({ d, max, today }: { d: DayStatus; max: number; today: boolean }) {
  const t = useMessages(practiceLogPageMessages);
  const [, month, date] = d.day.split('-').map(Number);
  const text = t.daySummary(today ? t.today : t.monthDay(month, date), d.sec, d.runs, d.met);
  return (
    <li className={`pt-day${d.met ? ' met' : ''}${today ? ' today' : ''}`} title={text}>
      <span className="sr-only">{text}</span>
      <span className="pt-day-min" aria-hidden="true">
        {d.met ? <Icon name="check" size={14} /> : null}
        {d.sec > 0 ? (d.sec < 60 ? '<1' : minutes(d.sec)) : ''}
      </span>
      <span className="pt-day-track" aria-hidden="true">
        <i style={{ height: d.sec > 0 ? `max(3px, ${(d.sec / max) * 100}%)` : 0 }} />
      </span>
      <span className="pt-day-name" aria-hidden="true">
        {today ? t.today : weekday(d.day)}
      </span>
    </li>
  );
}

function Goal({ instrument }: { instrument: PracticeInstrument }) {
  const t = useMessages(practiceLogPageMessages);
  const rawDays = useStored(PRACTICE_DAYS_KEY);
  const rawGoal = useStored(PRACTICE_GOAL_KEY);
  const goal = parseGoals(rawGoal)[instrument];
  const s = useMemo(() => summarizePractice(parsePracticeDays(rawDays), instrument, goal, Date.now()), [rawDays, instrument, goal]);
  const target = goal * 60;
  const max = Math.max(target, 60, ...s.week.map((d) => d.sec));
  return (
    <section className="pt-card" aria-labelledby="pt-goal-title" data-testid="practice-goal">
      <div className="pt-head">
        <h2 id="pt-goal-title">{t.goalTitle}</h2>
        <label className="pt-goal-pick">
          {t.dailyGoal}
          <select value={goal} onChange={(e) => saveGoal(instrument, Number(e.target.value))}>
            {GOAL_CHOICES.map((m) => (
              <option key={m} value={m}>
                {t.goalOption(m)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="pt-now" data-testid="practice-today">
        <strong>{t.time(s.today.sec)}</strong>
        {goal > 0 && <span>{s.today.met ? t.goalMet : t.goalLeft(goal, Math.ceil((target - s.today.sec) / 60))}</span>}
      </p>
      {goal > 0 && (
        <>
          <div className="pt-meter" role="progressbar" aria-label={t.goalProgress} aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(goal, minutes(s.today.sec))}>
            <i style={{ width: `${Math.min(100, (s.today.sec / target) * 100)}%` }} />
          </div>
          <p className="pt-streak" data-testid="practice-streak">
            {s.streak > 0 ? rich(t.streak(s.streak, s.today.met, (text) => <b>{text}</b>)) : t.streakNone}
          </p>
        </>
      )}
      <ol className="pt-week" aria-label={t.week}>
        {s.week.map((d, i) => (
          <DayBar key={d.day} d={d} max={max} today={i === 6} />
        ))}
      </ol>
      <p className="muted small" data-testid="practice-week">
        {t.weekSummary(s.weekDays, s.weekSec, s.weekRuns, goal > 0 ? s.weekMet : null)}
      </p>
      <details className="pt-how small">
        <summary>{t.timeHow}</summary>
        <p>{instrument === 'piano' ? t.timeHowPiano : t.timeHowString}</p>
      </details>
    </section>
  );
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

function focusText(t: LogText, i: FocusItem, instrument: PracticeInstrument): { what: string; why: string } {
  if (i.kind === 'chord') {
    if (!i.change) return { what: t.chordChanges, why: t.lastRate(i.rhythm, pct(i.rate)) };
    const { from, to, bad, total } = i.change;
    return { what: t.chordChange(from, to), why: t.chordChangeWhy(total, bad, instrument === 'ukulele') };
  }
  const piano = instrument === 'piano';
  const part = i.part === 'both' || i.part === 'right' || i.part === 'left' ? handLabel(i.part) : piano ? '' : methodLabel(t, i.part);
  return { what: i.section === null ? t.wholeTab : t.section(i.section + 1, !piano), why: t.sectionWhy(part, piano, i.rhythm, pct(i.rate)) };
}

function FocusEmpty({ instrument, why }: { instrument: PracticeInstrument; why: FocusList['empty'] }) {
  const t = useMessages(practiceLogPageMessages);
  const to = (path: string) => (text: string) => <Link to={path}>{text}</Link>;
  const practice = to(instrument === 'piano' ? '/midi' : '/chords');
  if (why === 'missing') return <p>{rich(t.focusMissing(practice))}</p>;
  if (why === 'steady') return <p>{rich(t.focusSteady(practice))}</p>;
  if (instrument === 'piano') return <p>{rich(t.focusNonePiano(practice))}</p>;
  return <p>{rich((instrument === 'guitar' ? t.focusNoneGuitar : t.focusNoneUkulele)(practice, to('/tab')))}</p>;
}

function Focus({ instrument, sessions }: { instrument: PracticeInstrument; sessions: readonly PracticeSession[] | null }) {
  const t = useMessages(practiceLogPageMessages);
  const list = useFocusList(instrument, sessions);
  return (
    <section className="pt-card" aria-labelledby="pt-focus-title" data-testid="practice-focus">
      <div className="pt-head">
        <h2 id="pt-focus-title">{t.focusTitle}</h2>
      </div>
      {!list ? (
        <p className="muted">{t.loading}</p>
      ) : list.items.length === 0 ? (
        <FocusEmpty instrument={instrument} why={list.empty} />
      ) : (
        <ul className="pt-focus">
          {list.items.map((i) => {
            const { what, why } = focusText(t, i, instrument);
            return (
              <li key={i.id}>
                <Link to={i.href} data-testid="focus-item">
                  <span className="pt-focus-what">
                    <strong>{what}</strong>
                    <span className="pt-focus-song">{i.title ?? t.untitledSheet}</span>
                    <span className="muted small">{why}</span>
                  </span>
                  <span className="pt-focus-go">
                    {i.loops ? t.focusLoop : t.focusGo}
                    <Icon name="right" size={16} />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const NO_SESSIONS: readonly PracticeSession[] = [];

export function PracticeToday({ instrument, sessions = NO_SESSIONS }: { instrument: PracticeInstrument; sessions?: readonly PracticeSession[] | null }) {
  return (
    <div className="practice-today">
      <Focus instrument={instrument} sessions={sessions} />
      <Goal instrument={instrument} />
    </div>
  );
}
