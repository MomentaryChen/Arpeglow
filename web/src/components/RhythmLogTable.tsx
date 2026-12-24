import { Fragment, useState } from 'react';
import { instrumentInfo } from '@arpeglow/midi-core/instrument';
import { HAND_LABEL } from '../practiceApi';
import { onTimeRate, type RhythmGroup, type RhythmScore, type ScoreInstrument } from '../transcribe/rhythmScores';
import { Icon } from './Icon';

/** /practice 的節奏模式成績表：一列一首曲子 × 一種練法（鋼琴是哪隻手），展開看最近幾輪。三種樂器共用 */

export const RECENT_RUNS = 10;
/** 跟 PracticePanel 的 LEVEL_TEXT 相同（不 import 那個大模組） */
export const LEVEL_TEXT: Record<RhythmScore['level'], string> = { loose: '寬鬆', standard: '標準', strict: '嚴格' };

export const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`);
export const fmtDay = (ms: number) => new Date(ms).toLocaleDateString('zh-TW', { year: 'numeric', month: 'numeric', day: 'numeric' });
export const fmtTime = (ms: number) =>
  new Date(ms).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

export function methodLabel(inst: 'guitar' | 'ukulele', method: RhythmGroup['method']) {
  return instrumentInfo(inst).methods.find((m) => m.id === method)?.label ?? '—';
}

const rateText = (r: RhythmScore) => `${pct(onTimeRate(r))}（${LEVEL_TEXT[r.level]}）`;

export function RhythmLogTable({ groups, instrument }: { groups: RhythmGroup[]; instrument: ScoreInstrument }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <table className="practice-log-table string-log-table">
      <thead>
        <tr>
          <th scope="col">曲子</th>
          <th scope="col">{instrument === 'piano' ? '哪隻手' : '練法'}</th>
          <th scope="col">練習次數</th>
          <th scope="col">最佳準時率</th>
          <th scope="col">最近一次</th>
          <th scope="col">最後練習</th>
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
                    <Icon name={isOpen ? 'down' : 'right'} size={16} /> {g.title ?? '（沒有曲名）'}
                  </button>
                </td>
                <td>{instrument === 'piano' ? HAND_LABEL[g.hand] : methodLabel(instrument, g.method)}</td>
                <td>{g.count}</td>
                <td>{rateText(g.best)}</td>
                <td>{rateText(g.latest)}</td>
                <td>{fmtDay(g.latest.at)}</td>
              </tr>
              {isOpen && (
                <tr className="practice-log-detail">
                  <td colSpan={6}>
                    <table className="song-history-table">
                      <thead>
                        <tr>
                          <th scope="col">時間</th>
                          <th scope="col">準時率</th>
                          <th scope="col">速度</th>
                          <th scope="col">準／早／晚</th>
                          <th scope="col">漏彈</th>
                          <th scope="col">錯音</th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.runs.slice(0, RECENT_RUNS).map((r) => (
                          <tr key={r.id}>
                            <td>{fmtTime(r.at)}</td>
                            <td>{rateText(r)}</td>
                            <td>{Math.round(r.rate * 100)}%</td>
                            <td>
                              {r.onTime}／{r.early}／{r.late}
                            </td>
                            <td>{r.missed}</td>
                            <td>{r.wrong}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {g.runs.length > RECENT_RUNS && <p className="muted small">只列最近 {RECENT_RUNS} 次。</p>}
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
