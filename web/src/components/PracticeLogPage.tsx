import { useEffect, useMemo, useState } from 'react';
import { getSummary, playerName, type Player, type SongSummary } from '../practiceApi';
import { Link } from '../router';
import { MAX_NICKNAME, SongHistory, usePlayers } from '../transcribe/PracticeScores';
import { useInstrument } from '../instrumentMode';
import { useCloudSynced, useSyncRevision } from '../sync/status';
import { groupRhythmScores, loadRhythmScores, scoresFor } from '../transcribe/rhythmScores';
import { RhythmLogTable } from './RhythmLogTable';
import { StringPracticeLog } from './StringPracticeLog';
import { PracticeToday } from './PracticeToday';
import { pianoWaitSeries, ProgressCurve, rhythmSeries } from './ProgressCurve';
import { Icon } from './Icon';

const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`);
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('zh-TW', { year: 'numeric', month: 'numeric', day: 'numeric' });

/**
 * /practice：兩種模式都有這一頁，只顯示目前選的樂器自己的紀錄。
 * 吉他、烏克麗麗看這把琴在這台裝置上的紀錄（StringPracticeLog）；鋼琴的等待模式在伺服器，節奏模式在這台裝置上。
 * 登入時別台的紀錄也會同步進來。
 */
export function PracticeLogPage() {
  const { profile } = useInstrument();
  useEffect(() => {
    document.title = '練習紀錄 — Arpeglow';
  }, []);
  if (profile.id === 'guitar' || profile.id === 'ukulele') return <StringPracticeLog key={profile.id} instrument={profile.id} />;
  return <PianoPracticeLog />;
}

const SYNCED = ['rhythmScore'] as const;

function usePianoRhythmGroups() {
  const rev = useSyncRevision(SYNCED);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => groupRhythmScores(scoresFor(loadRhythmScores(), 'piano')), [rev]);
}

const NO_SONGS: SongSummary[] = [];
/** 鋼琴的進步曲線：節奏模式在這台裝置，等待模式（songs）在伺服器 */
function PianoCurve({ songs = NO_SONGS }: { songs?: SongSummary[] }) {
  const groups = usePianoRhythmGroups();
  const series = useMemo(() => [...pianoWaitSeries(songs), ...rhythmSeries(groups, 'piano')], [songs, groups]);
  return <ProgressCurve series={series} />;
}

/** 鋼琴節奏模式的成績：讀瀏覽器裡的，不分練習人，也不需要先同意隱私權政策 */
function PianoRhythmLog() {
  const synced = useCloudSynced();
  const groups = usePianoRhythmGroups();
  return (
    <div className="practice-log piano-rhythm-log" data-testid="piano-rhythm-log">
      <h2 className="string-log-title">「考」（節奏模式）</h2>
      {groups.length === 0 ? (
        <p className="muted string-log-text">
          還沒有節奏模式的成績。到 <Link to="/midi">練習</Link> 開一首曲子，按「考（節奏）」，練完會記在這裡。
        </p>
      ) : (
        <RhythmLogTable groups={groups} instrument="piano" />
      )}
      <p className="muted small">
        {synced ? '私人同步到你的帳號，在你登入的其他裝置上也看得到；每台裝置各留最近 100 筆。' : '只存在這台裝置的瀏覽器，不會上傳；留最近 100 筆。'}
        不分練習人。準時率是準的組數 ÷ 判到的組數，跟「學」的正確率是不同的數字；括號裡是當時的判定寬嚴。
      </p>
    </div>
  );
}

/** 鋼琴：所有練習人、所有曲子的跟彈練習紀錄（等待模式，存在伺服器；登入時看的是帳號的） */
function PianoPracticeLog() {
  const players = usePlayers();
  const synced = useCloudSynced();
  const [data, setData] = useState<{ players: Player[]; songs: SongSummary[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    if (players.consented !== true) return;
    let alive = true;
    getSummary()
      .then((d) => alive && (setData(d), setError(null)))
      .catch((e) => alive && setError((e as Error).message));
    return () => {
      alive = false;
    };
    // players.list 變了（新增、改名、刪除）就重新讀
  }, [players.consented, players.list]);

  const songs = useMemo(() => (data?.songs ?? []).filter((s) => s.playerId === players.current), [data, players.current]);

  if (players.consented === null) return <div className="empty">載入中…</div>;
  if (players.consented === false) {
    return (
      <section className="practice-log">
        <h1>練習紀錄</h1>
        <PracticeToday instrument="piano" />
        <PianoCurve />
        <p>
          到 <Link to="/midi">練習</Link> 開一首曲子，按「學（等待）」，練完會記下分數，這裡可以看每首曲子的進步。
        </p>
        <p className="muted">{synced ? '分數存在伺服器上，歸到你的帳號，在你登入的其他裝置上也看得到。' : '分數存在伺服器上，不需要登入，只用這個瀏覽器的匿名 ID 區分。'}要記錄分數請先同意<Link to="/privacy">隱私權政策</Link>。</p>
        <button className="btn primary" onClick={() => void players.agree()}>
          同意並開始記錄
        </button>
        <PianoRhythmLog />
      </section>
    );
  }

  const current = players.current;

  return (
    <section className="practice-log">
      <h1>練習紀錄</h1>
      <PracticeToday instrument="piano" />
      <PianoCurve songs={songs} />
      <p className="muted small">
        {synced ? (
          <>紀錄存在你的帳號，只有你看得到，在你登入的其他裝置上也看得到；會一直保留，直到你刪除練習人或帳號。</>
        ) : (
          <>
            紀錄存在伺服器上，以這個瀏覽器的匿名 ID 區分，換瀏覽器或清除瀏覽器資料就看不到；最後一次練習後保留 365 天。
            可以在<Link to="/privacy">隱私權政策</Link>頁面刪除。
          </>
        )}
      </p>

      <div className="practice-log-players" role="tablist" aria-label="練習人">
        {players.list.map((p) => (
          <button
            key={p.id}
            role="tab"
            aria-selected={p.id === current}
            className={`chip${p.id === current ? ' active' : ''}`}
            onClick={() => {
              players.select(p.id);
              setOpen(null);
            }}
          >
            {playerName(p)}
          </button>
        ))}
        <button className="chip" onClick={() => setRenaming({ id: '', name: '' })}>
          ＋ 新增練習人
        </button>
      </div>

      {renaming ? (
        <form
          className="player-picker"
          onSubmit={(e) => {
            e.preventDefault();
            const n = renaming.name.trim() || null;
            void (renaming.id ? players.rename(renaming.id, n) : players.add(n));
            setRenaming(null);
          }}
        >
          <input
            autoFocus
            value={renaming.name}
            maxLength={MAX_NICKNAME}
            placeholder="暱稱（可留空，勿填真實姓名）"
            aria-label="練習人暱稱"
            onChange={(e) => setRenaming({ ...renaming, name: e.target.value })}
          />
          <button className="btn small" type="submit">
            {renaming.id ? '儲存' : '新增'}
          </button>
          <button className="btn small" type="button" onClick={() => setRenaming(null)}>
            取消
          </button>
        </form>
      ) : (
        current && (
          <div className="practice-log-actions">
            <button className="btn small" onClick={() => setRenaming({ id: current, name: players.currentPlayer?.nickname ?? '' })}>
              改暱稱
            </button>
            <button
              className="btn small danger"
              onClick={() => {
                if (confirm(`刪除「${playerName(players.currentPlayer)}」和他的所有練習紀錄？刪除後無法復原。`)) void players.remove(current);
              }}
            >
              刪除這個練習人
            </button>
          </div>
        )
      )}

      {(error || players.error) && <div className="error"><Icon name="warn" /> {error ?? players.error}</div>}

      {!data ? (
        <div className="muted">讀取中…</div>
      ) : songs.length === 0 ? (
        <p className="muted">
          「{playerName(players.currentPlayer)}」還沒有「學」的紀錄。到 <Link to="/midi">練習</Link> 開一首曲子，按「學（等待）」，練完會記在這裡。
        </p>
      ) : (
        <table className="practice-log-table">
          <thead>
            <tr>
              <th scope="col">曲子</th>
              <th scope="col">練習次數</th>
              <th scope="col">完整彈完</th>
              <th scope="col">最佳正確率</th>
              <th scope="col">最後練習</th>
            </tr>
          </thead>
          <tbody>
            {songs.map((s) => {
              const isOpen = open === s.songKey;
              return [
                <tr key={s.songKey} className={isOpen ? 'open' : undefined}>
                  <td>
                    <button className="song-toggle" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.songKey)}>
                      <Icon name={isOpen ? 'down' : 'right'} size={16} /> {s.songTitle ?? '（沒有曲名）'}
                    </button>
                  </td>
                  <td>{s.sessions}</td>
                  <td>{s.fullRuns}</td>
                  <td>{pct(s.bestAccuracy)}</td>
                  <td>{fmtDay(s.lastAt)}</td>
                </tr>,
                isOpen && current && (
                  <tr key={`${s.songKey}-detail`} className="practice-log-detail">
                    <td colSpan={5}>
                      <SongHistory playerId={current} songKey={s.songKey} />
                    </td>
                  </tr>
                ),
              ];
            })}
          </tbody>
        </table>
      )}
      <p className="muted small">同一首曲子以檔案內容辨認：同一個 MIDI 檔或音檔，改了檔名也算同一首；檔案內容不同就算另一首。</p>
      <PianoRhythmLog />
    </section>
  );
}
