import { Fragment, useState } from 'react';
import type { Catalog } from '@arpeglow/midi-core/i18n';
import { scoreTitle } from '@arpeglow/midi-core/songTitles';
import { useMessages } from '../i18n';
import { handLabel } from '../practiceApi';
import { formatDay, formatDayTime } from '../format';
import { onTimeRate, type RhythmGroup, type RhythmScore, type ScoreInstrument } from '../transcribe/rhythmScores';
import { Icon } from './Icon';
import { practiceLogPageMessages } from './practiceLogPage.messages';
import type zh from './practiceLogPage.messages.zh-TW';

/** /practice 的節奏模式成績表：一列一首曲子 × 一種練法（鋼琴是哪隻手），展開看最近幾輪。三種樂器共用 */

export const RECENT_RUNS = 10;
/** 這一頁的文字（useMessages 的結果） */
export type LogText = Catalog<typeof zh>;

export const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`);

/** TAB 的練法；不認得的是空的 */
export const methodLabel = (t: LogText, method: string | null | undefined): string => (t.methods as Record<string, string>)[method ?? ''] ?? '';

export function RhythmLogTable({ groups, instrument }: { groups: RhythmGroup[]; instrument: ScoreInstrument }) {
  const t = useMessages(practiceLogPageMessages);
  const [open, setOpen] = useState<string | null>(null);
  const rateText = (r: RhythmScore) => t.rateWithLevel(pct(onTimeRate(r)), t.levels[r.level]);
  return (
    <table className="practice-log-table string-log-table">
      <thead>
        <tr>
          <th scope="col">{t.colSong}</th>
          <th scope="col">{instrument === 'piano' ? t.colHand : t.colMethod}</th>
          <th scope="col">{t.colRuns}</th>
          <th scope="col">{t.colBestOnTime}</th>
          <th scope="col">{t.colLatest}</th>
          <th scope="col">{t.colLastPractised}</th>
        </tr>
      </thead>
      <tbody>
        {groups.map((g) => {
          const key = `${g.songKey}|${g.method ?? g.hand}`;
          const isOpen = open === key;
          return (
            <Fragment key={key}>
              <tr className={isOpen ? 'open' : undefined} data-testid="string-log-row">
                <td>
                  <button className="song-toggle" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}>
                    <Icon name={isOpen ? 'down' : 'right'} size={16} /> {scoreTitle(g.songKey, g.title) ?? t.noTitle}
                  </button>
                </td>
                <td>{instrument === 'piano' ? handLabel(g.hand) : methodLabel(t, g.method) || '—'}</td>
                <td>{g.count}</td>
                <td>{rateText(g.best)}</td>
                <td>{rateText(g.latest)}</td>
                <td>{formatDay(g.latest.at)}</td>
              </tr>
              {isOpen && (
                <tr className="practice-log-detail">
                  <td colSpan={6}>
                    <table className="song-history-table">
                      <thead>
                        <tr>
                          <th scope="col">{t.colDate}</th>
                          <th scope="col">{t.metrics.onTime}</th>
                          <th scope="col">{t.colSpeed}</th>
                          <th scope="col">{t.colTimings}</th>
                          <th scope="col">{t.colMissed}</th>
                          <th scope="col">{t.colWrong}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.runs.slice(0, RECENT_RUNS).map((r) => (
                          <tr key={r.id}>
                            <td>{formatDayTime(r.at)}</td>
                            <td>{rateText(r)}</td>
                            <td>{Math.round(r.rate * 100)}%</td>
                            <td>{t.counts([r.onTime, r.early, r.late])}</td>
                            <td>{r.missed}</td>
                            <td>{r.wrong}</td>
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
  );
}
