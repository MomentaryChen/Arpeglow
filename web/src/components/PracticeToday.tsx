import { useMemo } from 'react';
import { GOAL_CHOICES, parseGoals, parsePracticeDays, summarizePractice, type DayStatus, type PracticeInstrument } from '@arpeglow/midi-core/practiceDays';
import { instrumentInfo } from '@arpeglow/midi-core/instrument';
import type { PracticeSession } from '../chords/practiceRecords';
import { PRACTICE_DAYS_KEY, PRACTICE_GOAL_KEY, saveGoal, useStored } from '../practiceDays';
import { HAND_LABEL } from '../practiceApi';
import { Link } from '../router';
import { formatWeekday } from '../format';
import { useFocusList, type FocusItem, type FocusList } from './focusItems';
import { Icon } from './Icon';
import './practiceToday.css';

/**
 * /practice 最上面：今天練了多久（每日目標、連續天數、最近 7 天）和今天練什麼。每一把琴各自一份。
 * 練習時間與弱點只在這台裝置（practiceDays.ts）
 */

const minutes = (sec: number) => Math.floor(sec / 60);
const minText = (sec: number) => (sec > 0 && sec < 60 ? '不到 1 分鐘' : `${minutes(sec)} 分鐘`);
const weekday = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return formatWeekday(new Date(y, m - 1, d));
};
const dateText = (day: string) => day.split('-').slice(1).map(Number).join('/');

function DayBar({ d, max, today }: { d: DayStatus; max: number; today: boolean }) {
  const text = `${today ? '今天' : dateText(d.day)}：${d.sec > 0 ? minText(d.sec) : '沒有練'}${d.runs ? `，練完 ${d.runs} 輪` : ''}${d.met ? '，達標' : ''}`;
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
        {today ? '今天' : weekday(d.day)}
      </span>
    </li>
  );
}

function Goal({ instrument }: { instrument: PracticeInstrument }) {
  const rawDays = useStored(PRACTICE_DAYS_KEY);
  const rawGoal = useStored(PRACTICE_GOAL_KEY);
  const goal = parseGoals(rawGoal)[instrument];
  const s = useMemo(() => summarizePractice(parsePracticeDays(rawDays), instrument, goal, Date.now()), [rawDays, instrument, goal]);
  const target = goal * 60;
  const max = Math.max(target, 60, ...s.week.map((d) => d.sec));
  return (
    <section className="pt-card" aria-labelledby="pt-goal-title" data-testid="practice-goal">
      <div className="pt-head">
        <h2 id="pt-goal-title">今天練了多久</h2>
        <label className="pt-goal-pick">
          每天目標
          <select value={goal} onChange={(e) => saveGoal(instrument, Number(e.target.value))}>
            {GOAL_CHOICES.map((m) => (
              <option key={m} value={m}>
                {m ? `${m} 分鐘` : '關閉'}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="pt-now" data-testid="practice-today">
        <strong>{minText(s.today.sec)}</strong>
        {goal > 0 && <span>{s.today.met ? '今天達標了' : `目標 ${goal} 分鐘，還差 ${Math.ceil((target - s.today.sec) / 60)} 分鐘`}</span>}
      </p>
      {goal > 0 && (
        <>
          <div className="pt-meter" role="progressbar" aria-label="今天的進度" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(goal, minutes(s.today.sec))}>
            <i style={{ width: `${Math.min(100, (s.today.sec / target) * 100)}%` }} />
          </div>
          <p className="pt-streak" data-testid="practice-streak">
            {s.streak > 0 ? (
              <>
                連續 <b>{s.streak}</b> 天達標{s.today.met ? '' : '，今天練完就再加一天'}
              </>
            ) : (
              '達標的第一天會從這裡開始算連續天數'
            )}
          </p>
        </>
      )}
      <ol className="pt-week" aria-label="最近 7 天">
        {s.week.map((d, i) => (
          <DayBar key={d.day} d={d} max={max} today={i === 6} />
        ))}
      </ol>
      <p className="muted small" data-testid="practice-week">
        最近 7 天練了 {s.weekDays} 天，共 {minText(s.weekSec)}
        {s.weekRuns > 0 && `，練完 ${s.weekRuns} 輪`}
        {goal > 0 && `，達標 ${s.weekMet} 天`}。
      </p>
      <details className="pt-how small">
        <summary>時間怎麼算</summary>
        <p>
          {instrument === 'piano'
            ? '跟彈中、沒有暫停的時間；超過 30 秒沒彈的部分和試聽不算。用螢幕鍵盤試玩不計分，但時間照算。'
            : '和弦跟彈：「練習」播放的時間，沒開麥克風也算，「試聽」不算。TAB：跟彈中、沒有暫停的時間；超過 30 秒沒彈的部分和「只看不判定」不算。'}
          小練習的時間不算。只存在這台裝置的瀏覽器，登入也不會同步。
        </p>
      </details>
    </section>
  );
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

function focusText(i: FocusItem, instrument: PracticeInstrument): { what: string; why: string } {
  const rate = `${i.rhythm ? '準時率' : '正確率'} ${pct(i.rate)}`;
  if (i.kind === 'chord') {
    if (!i.change) return { what: '換和弦', why: `上次${rate}` };
    const { from, to, bad, total } = i.change;
    return { what: `${from} 換 ${to}`, why: `${total} 次裡有 ${bad} 次沒對上${instrument === 'ukulele' ? '，慢慢唱這一句' : ''}` };
  }
  const part = i.part === 'both' || i.part === 'right' || i.part === 'left' ? HAND_LABEL[i.part] : instrument === 'piano' ? '' : (instrumentInfo(instrument).methods.find((m) => m.id === i.part)?.label ?? '');
  const mode = instrument === 'piano' ? (i.rhythm ? '考' : '學') : i.rhythm ? '節奏' : '等待';
  return { what: i.section === null ? 'TAB 整首' : `${instrument === 'piano' ? '' : 'TAB '}第 ${i.section + 1} 段`, why: `${[part, mode].filter(Boolean).join('・')}，${rate}` };
}

function FocusEmpty({ instrument, why }: { instrument: PracticeInstrument; why: FocusList['empty'] }) {
  if (why === 'missing')
    return (
      <p>
        之前練得比較不熟的曲子已經不在這台裝置上了。<Link to={instrument === 'piano' ? '/midi' : '/chords'}>去練習</Link>，挑一首現在有的。
      </p>
    );
  if (why === 'steady')
    return (
      <p>
        最近練的都很穩，沒有特別弱的地方。挑一首新的，或把速度加快一級：<Link to={instrument === 'piano' ? '/midi' : '/chords'}>去練習</Link>。
      </p>
    );
  if (instrument === 'piano')
    return (
      <p>
        接上鋼琴（或用麥克風）<Link to="/midi">練一首曲子</Link>，這裡就會列出你最不熟的段落，點一下直接循環那一段。螢幕鍵盤的試玩不計分，不會列在這裡。
      </p>
    );
  return (
    <p>
      <Link to="/chords">和弦跟彈</Link>時打開麥克風，這裡就會列出你最常換不過去的和弦，點一下直接重複那幾小節。
      {instrument === 'guitar' ? '練 ' : '也可以練 '}
      <Link to="/tab">TAB 指彈</Link>
      {instrument === 'guitar' ? ' 也會列出分數低的段落。' : '。'}
    </p>
  );
}

function Focus({ instrument, sessions }: { instrument: PracticeInstrument; sessions: readonly PracticeSession[] | null }) {
  const list = useFocusList(instrument, sessions);
  return (
    <section className="pt-card" aria-labelledby="pt-focus-title" data-testid="practice-focus">
      <div className="pt-head">
        <h2 id="pt-focus-title">今天練什麼</h2>
      </div>
      {!list ? (
        <p className="muted">讀取中…</p>
      ) : list.items.length === 0 ? (
        <FocusEmpty instrument={instrument} why={list.empty} />
      ) : (
        <ul className="pt-focus">
          {list.items.map((i) => {
            const t = focusText(i, instrument);
            return (
              <li key={i.id}>
                <Link to={i.href} data-testid="focus-item">
                  <span className="pt-focus-what">
                    <strong>{t.what}</strong>
                    <span className="pt-focus-song">{i.title}</span>
                    <span className="muted small">{t.why}</span>
                  </span>
                  <span className="pt-focus-go">
                    {i.loops ? '循環練' : '去練'}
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
