import { useEffect, useMemo, useState } from 'react';
import { scoreTitle } from '@arpeglow/midi-core/songTitles';
import { rich, useMessages } from '../i18n';
import { usePageTitle } from '../pageTitle';
import { getSummary, playerName, type Player, type SongSummary } from '../practiceApi';
import { Link } from '../router';
import { formatDay } from '../format';
import { MAX_NICKNAME, SongHistory, usePlayers } from '../transcribe/PracticeScores';
import { practiceScoresMessages } from '../transcribe/practiceScores.messages';
import { useInstrument } from '../instrumentMode';
import { useCloudSynced, useSyncRevision } from '../sync/status';
import { groupRhythmScores, loadRhythmScores, scoresFor } from '../transcribe/rhythmScores';
import { RhythmLogTable } from './RhythmLogTable';
import { StringPracticeLog } from './StringPracticeLog';
import { PracticeToday } from './PracticeToday';
import { pianoWaitSeries, ProgressCurve, rhythmSeries } from './ProgressCurve';
import { Icon } from './Icon';
import { practiceLogPageMessages } from './practiceLogPage.messages';

const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`);

/**
 * /practice：兩種模式都有這一頁，只顯示目前選的樂器自己的紀錄。
 * 吉他、烏克麗麗看這把琴在這台裝置上的紀錄（StringPracticeLog）；鋼琴的等待模式在伺服器，節奏模式在這台裝置上。
 * 登入時別台的紀錄也會同步進來。
 */
export function PracticeLogPage() {
  const { profile } = useInstrument();
  usePageTitle(useMessages(practiceLogPageMessages).pageTitle);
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
  const t = useMessages(practiceLogPageMessages);
  const synced = useCloudSynced();
  const groups = usePianoRhythmGroups();
  return (
    <div className="practice-log piano-rhythm-log" data-testid="piano-rhythm-log">
      <h2 className="string-log-title">{t.curveGroups.pianoRhythm}</h2>
      {groups.length === 0 ? (
        <p className="muted string-log-text">{rich(t.rhythmEmpty((text) => <Link to="/midi">{text}</Link>))}</p>
      ) : (
        <RhythmLogTable groups={groups} instrument="piano" />
      )}
      <p className="muted small">{t.rhythmNote(synced)}</p>
    </div>
  );
}

/** 鋼琴：所有練習人、所有曲子的跟彈練習紀錄（等待模式，存在伺服器；登入時看的是帳號的） */
function PianoPracticeLog() {
  const t = useMessages(practiceLogPageMessages);
  /** 練習人的欄位跟練習頁的選單（PlayerPicker）同樣的字 */
  const ts = useMessages(practiceScoresMessages);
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

  const current = players.current;
  const songs = useMemo(() => (data?.songs ?? []).filter((s) => s.playerId === current), [data, current]);

  if (players.consented === null) return <div className="empty">{t.loadingPage}</div>;
  if (players.consented === false) {
    return (
      <section className="practice-log">
        <h1>{t.title}</h1>
        <PracticeToday instrument="piano" />
        <PianoCurve />
        <p>{rich(t.consentLead((text) => <Link to="/midi">{text}</Link>))}</p>
        <p className="muted">{rich(t.consentNote(synced, (text) => <Link to="/privacy">{text}</Link>))}</p>
        <button className="btn primary" onClick={() => void players.agree()}>
          {t.consentAgree}
        </button>
        <PianoRhythmLog />
      </section>
    );
  }


  return (
    <section className="practice-log">
      <h1>{t.title}</h1>
      <PracticeToday instrument="piano" />
      <PianoCurve songs={songs} />
      <p className="muted small">
        {synced ? t.keptInAccount : rich(t.keptAnonymous((text) => <Link to="/privacy">{text}</Link>))}
      </p>

      <div className="practice-log-players" role="tablist" aria-label={ts.player}>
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
          {t.addPlayer}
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
            placeholder={ts.nicknamePlaceholder}
            aria-label={ts.nickname}
            onChange={(e) => setRenaming({ ...renaming, name: e.target.value })}
          />
          <button className="btn small" type="submit">
            {renaming.id ? ts.save : ts.add}
          </button>
          <button className="btn small" type="button" onClick={() => setRenaming(null)}>
            {ts.cancel}
          </button>
        </form>
      ) : (
        current && (
          <div className="practice-log-actions">
            <button className="btn small" onClick={() => setRenaming({ id: current, name: players.currentPlayer?.nickname ?? '' })}>
              {ts.rename}
            </button>
            <button
              className="btn small danger"
              onClick={() => {
                if (confirm(t.deleteAsk(playerName(players.currentPlayer)))) void players.remove(current);
              }}
            >
              {t.deletePlayer}
            </button>
          </div>
        )
      )}

      {(error || players.error) && <div className="error"><Icon name="warn" /> {error ?? players.error}</div>}

      {!data ? (
        <div className="muted">{t.loading}</div>
      ) : songs.length === 0 ? (
        <p className="muted">{rich(t.playerEmpty(playerName(players.currentPlayer), (text) => <Link to="/midi">{text}</Link>))}</p>
      ) : (
        <table className="practice-log-table">
          <thead>
            <tr>
              <th scope="col">{t.colSong}</th>
              <th scope="col">{t.colRuns}</th>
              <th scope="col">{t.colFullRuns}</th>
              <th scope="col">{t.colBestAccuracy}</th>
              <th scope="col">{t.colLastPractised}</th>
            </tr>
          </thead>
          <tbody>
            {songs.map((s) => {
              const isOpen = open === s.songKey;
              return [
                <tr key={s.songKey} className={isOpen ? 'open' : undefined}>
                  <td>
                    <button className="song-toggle" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.songKey)}>
                      <Icon name={isOpen ? 'down' : 'right'} size={16} /> {scoreTitle(s.songKey, s.songTitle) ?? t.noTitle}
                    </button>
                  </td>
                  <td>{s.sessions}</td>
                  <td>{s.fullRuns}</td>
                  <td>{pct(s.bestAccuracy)}</td>
                  <td>{formatDay(s.lastAt)}</td>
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
      <p className="muted small">{t.sameSong}</p>
      <PianoRhythmLog />
    </section>
  );
}
