import { Fragment, useMemo, useState } from 'react';
import { Link } from '../router';
import { instrumentInfo } from '@arpeglow/midi-core/instrument';
import { formatEdited } from '@arpeglow/midi-core/sheetText';
import { groupRhythmScores, loadRhythmScores, onTimeRate, scoresFor, type RhythmGroup, type RhythmScore } from '../transcribe/rhythmScores';
import { groupWaitScores, isFullRun, loadWaitScores, type WaitGroup, type WaitScore } from '../transcribe/waitScores';
import { useSessions } from '../chords/PracticeHistory';
import { instrumentSummary } from '../chords/practiceRecords';
import { Icon } from './Icon';

/**
 * /practice 在吉他、烏克麗麗模式：只看這把琴自己的紀錄，不跟鋼琴（或另一把琴）的數字混在一起。
 * - TAB 跟彈的節奏成績（localStorage yt2midi.pianoRhythmScores 裡標成這把琴的那些）
 * - TAB 跟彈的等待模式成績（localStorage yt2midi.stringWaitScores，見 waitScores.ts）
 * - 和弦跟彈的紀錄摘要（IndexedDB arpeglow-chord-practice），細節在練習頁（/chords）
 * 都只在這台裝置上；這一頁不連伺服器（伺服器上的「跟彈練習分數」只有鋼琴的等待模式）。
 */

const RECENT_RUNS = 10;
/** 跟 PracticePanel 的 LEVEL_TEXT 相同（不 import 那個大模組） */
const LEVEL_TEXT: Record<RhythmScore['level'], string> = { loose: '寬鬆', standard: '標準', strict: '嚴格' };

const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`);
const fmtDay = (ms: number) => new Date(ms).toLocaleDateString('zh-TW', { year: 'numeric', month: 'numeric', day: 'numeric' });
const fmtTime = (ms: number) =>
  new Date(ms).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

function methodLabel(inst: 'guitar' | 'ukulele', method: RhythmGroup['method'] | WaitGroup['method']) {
  return instrumentInfo(inst).methods.find((m) => m.id === method)?.label ?? '—';
}

const rateText = (r: RhythmScore) => `${pct(onTimeRate(r))}（${LEVEL_TEXT[r.level]}）`;
/** 等待模式：正確率；從中間開始或沒練完整首的標「片段」，跟整首的分數不好直接比 */
const accText = (r: WaitScore) => `${pct(r.accuracy)}${isFullRun(r) ? '' : '（片段）'}`;
const fmtDuration = (ms: number) => {
  const sec = Math.round(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};

export function StringPracticeLog({ instrument }: { instrument: 'guitar' | 'ukulele' }) {
  const label = instrumentInfo(instrument).label;
  // 進頁面讀一次就好：練習在別的頁面，回到這頁時會重新掛載
  const groups = useMemo(() => groupRhythmScores(scoresFor(loadRhythmScores(), instrument)), [instrument]);
  const waitGroups = useMemo(() => groupWaitScores(loadWaitScores(), instrument), [instrument]);
  const [open, setOpen] = useState<string | null>(null);
  const { sessions } = useSessions();
  const chords = sessions ? instrumentSummary(sessions, instrument) : null;

  return (
    <section className="practice-log string-log" data-instrument={instrument}>
      <h1>練習紀錄</h1>
      <p className="muted small">
        這裡是<strong>{label}</strong>的紀錄，只存在這台裝置的瀏覽器，不會上傳；清除瀏覽器資料就沒了。鋼琴的紀錄分開放，切換成鋼琴才看得到。
      </p>

      <h2 className="string-log-title">TAB 跟彈（節奏模式）</h2>
      {groups.length === 0 ? (
        <p className="muted string-log-text" data-testid="string-log-empty">
          還沒有{label}的節奏成績。到 <Link to="/tab">TAB 指彈</Link> 開一首曲子，跟彈選「節奏」模式，練完會記在這裡。
        </p>
      ) : (
        <table className="practice-log-table string-log-table">
          <thead>
            <tr>
              <th scope="col">曲子</th>
              <th scope="col">練法</th>
              <th scope="col">練習次數</th>
              <th scope="col">最佳準時率</th>
              <th scope="col">最近一次</th>
              <th scope="col">最後練習</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => {
              const key = `${g.songKey}|${g.method ?? ''}`;
              const isOpen = open === key;
              return (
                <Fragment key={key}>
                  <tr className={isOpen ? 'open' : undefined} data-testid="string-log-row">
                    <td>
                      <button className="song-toggle" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}>
                        <Icon name={isOpen ? 'down' : 'right'} size={16} /> {g.title ?? '（沒有曲名）'}
                      </button>
                    </td>
                    <td>{methodLabel(instrument, g.method)}</td>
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
      )}
      <p className="muted small">
        準時率是準的組數 ÷ 判到的組數；最佳成績括號裡是當時的判定寬嚴，寬嚴不同的成績不好直接比。
        節奏成績每一把琴各留最近 100 筆（鋼琴練得多也不會擠掉{label}的），超過時這把琴最舊的先刪。
      </p>

      <h2 className="string-log-title">TAB 跟彈（等待模式）</h2>
      {waitGroups.length === 0 ? (
        <p className="muted string-log-text" data-testid="string-wait-empty">
          還沒有{label}的等待模式成績。到 <Link to="/tab">TAB 指彈</Link> 開一首曲子，跟彈選「等待」模式，練完會記在這裡。
        </p>
      ) : (
        <table className="practice-log-table string-log-table">
          <thead>
            <tr>
              <th scope="col">曲子</th>
              <th scope="col">練法</th>
              <th scope="col">練習次數</th>
              <th scope="col">最佳正確率</th>
              <th scope="col">最近一次</th>
              <th scope="col">最後練習</th>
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
                        <Icon name={isOpen ? 'down' : 'right'} size={16} /> {g.title ?? '（沒有曲名）'}
                      </button>
                    </td>
                    <td>{methodLabel(instrument, g.method)}</td>
                    <td>{g.count}</td>
                    <td>{accText(g.best)}</td>
                    <td>{accText(g.latest)}</td>
                    <td>{fmtDay(g.latest.at)}</td>
                  </tr>
                  {isOpen && (
                    <tr className="practice-log-detail">
                      <td colSpan={6}>
                        <table className="song-history-table">
                          <thead>
                            <tr>
                              <th scope="col">時間</th>
                              <th scope="col">正確率</th>
                              <th scope="col">一次就彈對</th>
                              <th scope="col">彈對／錯音</th>
                              <th scope="col">用時</th>
                            </tr>
                          </thead>
                          <tbody>
                            {g.runs.slice(0, RECENT_RUNS).map((r) => (
                              <tr key={r.id}>
                                <td>{fmtTime(r.at)}</td>
                                <td>{accText(r)}</td>
                                <td>
                                  {r.cleanSteps} / {r.steps} 組
                                </td>
                                <td>
                                  {r.correct}／{r.wrong}
                                </td>
                                <td>{fmtDuration(r.elapsedMs)}</td>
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
      )}
      <p className="muted small">
        正確率是彈對的音 ÷ 彈的所有音；標「片段」的是從中間開始或沒練完整首的一輪。等待模式的成績每一把琴各留最近 100 筆，段落熟練度目前只有鋼琴有。
      </p>

      <h2 className="string-log-title">和弦跟彈</h2>
      {chords ? (
        <p className="string-log-text" data-testid="string-log-chords">
          {chords.songs} 首、{chords.sessions} 次練習，上次 {formatEdited(chords.lastAt)}
          {chords.bestOnTimePct !== undefined ? `，換和弦最佳 ${chords.bestOnTimePct}% 準` : ''}。每首的紀錄在 <Link to="/chords">練習</Link>。
        </p>
      ) : (
        <p className="muted string-log-text" data-testid="string-log-chords">
          {sessions ? `還沒有${label}的和弦跟彈紀錄。` : '讀取中…'}到 <Link to="/chords">練習</Link> 挑一首跟著刷，練完會記在那裡。
        </p>
      )}
    </section>
  );
}
