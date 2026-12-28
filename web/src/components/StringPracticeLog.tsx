import { Fragment, useMemo, useState } from 'react';
import { Link } from '../router';
import { instrumentName } from '@arpeglow/midi-core/music/messages';
import { scoreTitle } from '@arpeglow/midi-core/songTitles';
import { rich, useMessages } from '../i18n';
import { groupRhythmScores, loadRhythmScores, scoresFor } from '../transcribe/rhythmScores';
import { groupWaitScores, isFullRun, loadWaitScores, type WaitScore } from '../transcribe/waitScores';
import { useSessions } from '../chords/PracticeHistory';
import { agoText } from '../chords/practiceHistory.messages';
import { instrumentSummary } from '../chords/practiceRecords';
import { useCloudSynced, useSyncRevision } from '../sync/status';
import { Icon } from './Icon';
import { PracticeToday } from './PracticeToday';
import { chordSeries, ProgressCurve, rhythmSeries, waitSeries } from './ProgressCurve';
import { formatDay, formatDayTime } from '../format';
import { practiceLogPageMessages } from './practiceLogPage.messages';
import { methodLabel, pct, RECENT_RUNS, RhythmLogTable } from './RhythmLogTable';

/**
 * /practice 在吉他、烏克麗麗模式：只看這把琴自己的紀錄，不跟鋼琴（或另一把琴）的數字混在一起。
 * - TAB 跟彈的節奏成績（localStorage yt2midi.pianoRhythmScores 裡標成這把琴的那些）
 * - TAB 跟彈的等待模式成績（localStorage yt2midi.stringWaitScores，見 waitScores.ts）
 * - 和弦跟彈的紀錄摘要（IndexedDB arpeglow-chord-practice），細節在練習頁（/chords）
 * 都讀這台裝置上的；登入時由雲端同步把別台的紀錄放進來（sync/），這一頁自己不連伺服器
 * （伺服器上的「跟彈練習分數」只有鋼琴的等待模式）。
 */

const SYNCED = ['rhythmScore', 'waitScore'] as const;
const fmtDuration = (ms: number) => {
  const sec = Math.round(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};

export function StringPracticeLog({ instrument }: { instrument: 'guitar' | 'ukulele' }) {
  const t = useMessages(practiceLogPageMessages);
  const label = instrumentName(instrument);
  /** 等待模式：正確率；從中間開始或沒練完整首的標「片段」，跟整首的分數不好直接比 */
  const accText = (r: WaitScore) => (isFullRun(r) ? pct(r.accuracy) : t.partialRate(pct(r.accuracy)));
  const synced = useCloudSynced();
  // 進頁面讀一次，別台的成績同步過來時再讀：練習在別的頁面，回到這頁時會重新掛載
  const rev = useSyncRevision(SYNCED);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const groups = useMemo(() => groupRhythmScores(scoresFor(loadRhythmScores(), instrument)), [instrument, rev]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const waitGroups = useMemo(() => groupWaitScores(loadWaitScores(), instrument), [instrument, rev]);
  const [open, setOpen] = useState<string | null>(null);
  const { sessions } = useSessions();
  const chords = sessions ? instrumentSummary(sessions, instrument) : null;
  const series = useMemo(
    () => [...chordSeries(sessions ?? [], instrument), ...rhythmSeries(groups, instrument), ...waitSeries(waitGroups, instrument)],
    [sessions, groups, waitGroups, instrument],
  );

  return (
    <section className="practice-log string-log" data-instrument={instrument}>
      <h1>{t.title}</h1>
      <p className="muted small">{rich(t.stringLead(label, synced, (text) => <strong>{text}</strong>))}</p>

      <PracticeToday instrument={instrument} sessions={sessions} />
      <ProgressCurve series={series} />

      <h2 className="string-log-title">{t.tabRhythmTitle}</h2>
      {groups.length === 0 ? (
        <p className="muted string-log-text" data-testid="string-log-empty">
          {rich(t.tabRhythmEmpty(label, (text) => <Link to="/tab">{text}</Link>))}
        </p>
      ) : (
        <RhythmLogTable groups={groups} instrument={instrument} />
      )}
      <p className="muted small">{t.tabRhythmNote(label, synced)}</p>

      <h2 className="string-log-title">{t.tabWaitTitle}</h2>
      {waitGroups.length === 0 ? (
        <p className="muted string-log-text" data-testid="string-wait-empty">
          {rich(t.tabWaitEmpty(label, (text) => <Link to="/tab">{text}</Link>))}
        </p>
      ) : (
        <table className="practice-log-table string-log-table">
          <thead>
            <tr>
              <th scope="col">{t.colSong}</th>
              <th scope="col">{t.colMethod}</th>
              <th scope="col">{t.colRuns}</th>
              <th scope="col">{t.colBestAccuracy}</th>
              <th scope="col">{t.colLatest}</th>
              <th scope="col">{t.colLastPractised}</th>
            </tr>
          </thead>
          <tbody>
            {waitGroups.map((g) => {
              const key = `wait|${g.songKey}|${g.method}`;
              const isOpen = open === key;
              return (
                <Fragment key={key}>
                  <tr className={isOpen ? 'open' : undefined} data-testid="string-wait-row">
                    <td>
                      <button className="song-toggle" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}>
                        <Icon name={isOpen ? 'down' : 'right'} size={16} /> {scoreTitle(g.songKey, g.title) ?? t.noTitle}
                      </button>
                    </td>
                    <td>{methodLabel(t, g.method) || '—'}</td>
                    <td>{g.count}</td>
                    <td>{accText(g.best)}</td>
                    <td>{accText(g.latest)}</td>
                    <td>{formatDay(g.latest.at)}</td>
                  </tr>
                  {isOpen && (
                    <tr className="practice-log-detail">
                      <td colSpan={6}>
                        <table className="song-history-table">
                          <thead>
                            <tr>
                              <th scope="col">{t.colDate}</th>
                              <th scope="col">{t.metrics.accuracy}</th>
                              <th scope="col">{t.colClean}</th>
                              <th scope="col">{t.colCorrectWrong}</th>
                              <th scope="col">{t.colElapsed}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {g.runs.slice(0, RECENT_RUNS).map((r) => (
                              <tr key={r.id}>
                                <td>{formatDayTime(r.at)}</td>
                                <td>{accText(r)}</td>
                                <td>{t.cleanSteps(r.cleanSteps, r.steps)}</td>
                                <td>{t.counts([r.correct, r.wrong])}</td>
                                <td>{fmtDuration(r.elapsedMs)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {g.runs.length > RECENT_RUNS && <p className="muted small">{t.onlyRecent(RECENT_RUNS)}</p>}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="muted small">{t.tabWaitNote(synced)}</p>

      <h2 className="string-log-title">{t.chordTitle}</h2>
      {chords ? (
        <p className="string-log-text" data-testid="string-log-chords">
          {rich(t.chordSummary(chords.songs, chords.sessions, agoText(chords.lastAt), chords.bestOnTimePct, (text) => <Link to="/chords">{text}</Link>))}
        </p>
      ) : (
        <p className="muted string-log-text" data-testid="string-log-chords">
          {rich(t.chordEmpty(label, !sessions, (text) => <Link to="/chords">{text}</Link>))}
        </p>
      )}
    </section>
  );
}
