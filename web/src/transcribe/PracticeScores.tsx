import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Link } from '../router';
import { PRACTICE_PLAYER_KEY } from '../api';
import { formatDayTime } from '../format';
import { rich, useMessages } from '../i18n';
import {
  addPlayer,
  agreeForPractice,
  currentPlayerId,
  deletePlayer,
  listPlayers,
  listSessions,
  playerName,
  practiceConsented,
  saveSessionOnce,
  savePlayer,
  setCurrentPlayerId,
  type Hand,
  type Player,
  type SessionRecord,
} from '../practiceApi';
import type { PracticeStats } from '@arpeglow/midi-core/practice';
import { Icon } from '../components/Icon';
import { practiceScoresMessages } from './practiceScores.messages';

/**
 * 跟彈練習的分數紀錄：練習人切換、練完自動存到伺服器、這首曲子的歷史與趨勢。
 * 同意隱私權政策之前不存（不產生訪客 ID），改顯示一個「同意並記錄」的按鈕。
 */

const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`);
export function fmtMs(ms: number) {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const MAX_NICKNAME = 30;

// ---------- 練習人 ----------

/** enabled = false 時不連伺服器（例如還沒開始跟彈練習） */
export function usePlayers(enabled = true) {
  /** null = 還在確認 */
  const [consented, setConsented] = useState<boolean | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const ok = await practiceConsented();
    setConsented(ok);
    if (!ok) return;
    setCurrent(currentPlayerId());
    try {
      setPlayers(await listPlayers());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (enabled) void refresh();
  }, [enabled, refresh]);

  /** 伺服器上的練習人；目前選的還沒存過分數（伺服器還沒有）時補一個沒有暱稱的 */
  const list = useMemo<Pick<Player, 'id' | 'nickname'>[]>(() => {
    if (!current || players.some((p) => p.id === current)) return players;
    return [...players, { id: current, nickname: null }];
  }, [players, current]);

  async function run(fn: () => Promise<unknown>) {
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return {
    consented,
    list,
    current,
    error,
    refresh,
    currentPlayer: list.find((p) => p.id === current) ?? null,
    async agree() {
      await agreeForPractice();
      await refresh();
    },
    select(id: string) {
      setCurrentPlayerId(id);
      setCurrent(id);
    },
    add: (nickname: string | null) => run(() => addPlayer(nickname)),
    rename: (id: string, nickname: string | null) => run(() => savePlayer(id, nickname)),
    async remove(id: string) {
      await run(async () => {
        // 還沒存過分數的練習人伺服器上沒有，404 不算錯
        await deletePlayer(id).catch((e) => {
          if (e?.code !== 'PLAYER_NOT_FOUND') throw e;
        });
        if (id === current) {
          const next = players.find((p) => p.id !== id);
          if (next) setCurrentPlayerId(next.id);
          else {
            try {
              localStorage.removeItem(PRACTICE_PLAYER_KEY);
            } catch {}
          }
        }
      });
    },
  };
}

export type PlayersState = ReturnType<typeof usePlayers>;

/** 練習人選單：切換、新增、改暱稱 */
export function PlayerPicker({ players, compact }: { players: PlayersState; compact?: boolean }) {
  const t = useMessages(practiceScoresMessages);
  const [editing, setEditing] = useState<'add' | 'rename' | null>(null);
  const [name, setName] = useState('');
  const selectId = useId();
  if (players.consented !== true || !players.current) return null;

  function submit() {
    const n = name.trim() || null;
    if (editing === 'add') void players.add(n);
    else if (editing === 'rename' && players.current) void players.rename(players.current, n);
    setEditing(null);
  }

  if (editing) {
    return (
      <form
        className="player-picker"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          autoFocus
          value={name}
          maxLength={MAX_NICKNAME}
          onChange={(e) => setName(e.target.value)}
          placeholder={t.nicknamePlaceholder}
          aria-label={t.nickname}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            e.preventDefault(); // 只取消改名，不要連練習也結束（escape.tsx）
            setEditing(null);
          }}
        />
        <button className="btn small" type="submit">
          {editing === 'add' ? t.add : t.save}
        </button>
        <button className="btn small" type="button" onClick={() => setEditing(null)}>
          {t.cancel}
        </button>
      </form>
    );
  }

  return (
    <span className="player-picker">
      {players.error && <span className="error-text small"><Icon name="warn" size={16} /> {players.error}</span>}
      <label htmlFor={selectId} className={compact ? 'sr-only' : 'muted small'}>
        {t.player}
      </label>
      <select
        id={selectId}
        value={players.current}
        onChange={(e) => {
          if (e.target.value === '__add') {
            setName('');
            setEditing('add');
          } else players.select(e.target.value);
        }}
      >
        {players.list.map((p) => (
          <option key={p.id} value={p.id}>
            {playerName(p)}
          </option>
        ))}
        <option value="__add">{t.addPlayer}</option>
      </select>
      <button
        className="btn small"
        type="button"
        title={t.renameTitle}
        onClick={() => {
          setName(players.currentPlayer?.nickname ?? '');
          setEditing('rename');
        }}
      >
        {t.rename}
      </button>
    </span>
  );
}

// ---------- 存分數 ----------

type SaveState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved' } | { kind: 'error'; message: string };

/**
 * 練完的這一次存到伺服器（每個 sessionId 只存一次）；存好後顯示這首曲子的歷史。
 * songKey 還在算（大檔案）時先等。
 */
export function PracticeRecord({
  players,
  sessionId,
  songKey,
  songTitle,
  hand,
  stats,
}: {
  players: PlayersState;
  sessionId: string;
  songKey: string | null | undefined;
  songTitle?: string;
  hand: Hand;
  stats: PracticeStats;
}) {
  const t = useMessages(practiceScoresMessages);
  const [save, setSave] = useState<SaveState>({ kind: 'idle' });
  const [retry, setRetry] = useState(0);
  /** 存的時候的練習人：存完之後切換練習人，這一次的紀錄仍屬於原本那個人 */
  const [savedFor, setSavedFor] = useState<string | null>(null);
  const playerId = players.current;
  const canSave = players.consented === true && !!playerId && !!songKey && stats.steps > 0;

  useEffect(() => {
    if (!canSave) return;
    let alive = true;
    setSave({ kind: 'saving' });
    setSavedFor(playerId);
    saveSessionOnce({
      id: sessionId,
      playerId: playerId!,
      songKey: songKey!,
      songTitle: songTitle || undefined,
      hand,
      startStep: stats.startStep,
      steps: stats.steps,
      totalSteps: stats.totalSteps,
      cleanSteps: stats.cleanSteps,
      correct: stats.correct,
      wrong: stats.wrong,
      elapsedMs: Math.round(stats.elapsedMs),
      misses: stats.misses.slice(0, 400),
    })
      .then(() => {
        if (!alive) return;
        setSave({ kind: 'saved' });
        void players.refresh();
      })
      .catch((e) => alive && setSave({ kind: 'error', message: (e as Error).message }));
    return () => {
      alive = false;
    };
    // stats 在練完之後不會再變；同一個 sessionId 只存一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, canSave, retry]);

  if (players.consented === false) {
    return (
      <div className="practice-record">
        <span className="muted small">{rich(t.consentAsk((text) => <Link to="/privacy">{text}</Link>))}</span>
        <button className="btn small" onClick={() => void players.agree()}>
          {t.consentAgree}
        </button>
      </div>
    );
  }
  if (players.consented === null) return null;

  return (
    <div className="practice-record">
      <div className="practice-record-status small">
        {stats.steps === 0 ? (
          <span className="muted">{t.nothingPlayed}</span>
        ) : !songKey ? (
          <span className="muted">{t.preparing}</span>
        ) : save.kind === 'saving' ? (
          <span className="muted">{t.saving}</span>
        ) : save.kind === 'saved' ? (
          <span>
            <Icon name="check" size={16} />{' '}
            {rich(
              t.saved(
                playerName(players.list.find((p) => p.id === savedFor)),
                stats.startStep > 0 || stats.startStep + stats.steps < stats.totalSteps,
                (text) => <span className="muted">{text}</span>,
              ),
            )}
          </span>
        ) : save.kind === 'error' ? (
          <span className="error-text">
            {t.saveFailed(save.message)}{' '}
            <button className="btn small" onClick={() => setRetry((x) => x + 1)}>
              {t.retry}
            </button>
          </span>
        ) : null}
        <Link to="/practice" className="practice-record-all">
          {t.allHistory}
        </Link>
      </div>
      {songKey && savedFor && save.kind === 'saved' && (
        <SongHistory playerId={savedFor} songKey={songKey} initialHand={hand} highlight={sessionId} />
      )}
    </div>
  );
}

// ---------- 一首曲子的歷史 ----------

const HANDS: Hand[] = ['both', 'right', 'left'];
const RECENT = 10;
const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
/** 跟 PracticePanel 的音名相同：60 → C4 */
export const practiceNoteName = (p: number) => `${NOTE_NAMES[p % 12]}${Math.floor(p / 12) - 1}`;

/** 這首曲子已載入的練習裡，按錯次數最多的音（同分較低的音在前） */
export function topMissedNotes(
  sessions: { misses?: number[] | null }[],
  limit = 5,
): { pitch: number; name: string; count: number }[] {
  const counts = new Map<number, number>();
  for (const s of sessions) {
    if (!Array.isArray(s.misses)) continue;
    for (const p of s.misses) {
      if (typeof p !== 'number' || !Number.isInteger(p)) continue;
      counts.set(p, (counts.get(p) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, limit)
    .map(([pitch, count]) => ({ pitch, name: practiceNoteName(pitch), count }));
}

/** 一個練習人一首曲子的紀錄：最佳成績、正確率趨勢（只算從頭彈到尾的）、最近幾次 */
export function SongHistory({
  playerId,
  songKey,
  initialHand,
  highlight,
}: {
  playerId: string;
  songKey: string;
  initialHand?: Hand;
  highlight?: string;
}) {
  const t = useMessages(practiceScoresMessages);
  const [rows, setRows] = useState<SessionRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hand, setHand] = useState<Hand | null>(initialHand ?? null);

  useEffect(() => {
    let alive = true;
    setRows(null);
    listSessions(playerId, songKey)
      .then((r) => {
        if (!alive) return;
        setRows(r);
        setError(null);
      })
      .catch((e) => alive && setError((e as Error).message));
    return () => {
      alive = false;
    };
  }, [playerId, songKey, highlight]);

  if (error) return <div className="error-text small">{t.loadFailed(error)}</div>;
  if (!rows) return <div className="muted small">{t.loading}</div>;
  if (!rows.length) return <div className="muted small">{t.empty}</div>;

  const missed = topMissedNotes(rows);

  // 沒指定手：用練最多次的那一手
  const counts = HANDS.map((h) => rows.filter((r) => r.hand === h).length);
  const h = hand ?? HANDS[counts.indexOf(Math.max(...counts))];
  const mine = rows.filter((r) => r.hand === h);
  const full = mine.filter((r) => r.full);
  const best = full.reduce<SessionRecord | null>(
    (b, r) => (!b || (r.accuracy ?? 0) > (b.accuracy ?? 0) || (r.accuracy === b.accuracy && r.elapsedMs < b.elapsedMs) ? r : b),
    null,
  );
  const fastest = full.reduce<SessionRecord | null>((b, r) => (!b || r.elapsedMs < b.elapsedMs ? r : b), null);
  const recent = mine.slice(-RECENT).reverse();

  return (
    <div className="song-history">
      <div className="song-history-head">
        <span className="toggle-group" role="radiogroup" aria-label={t.handGroup}>
          {HANDS.map((x, i) => (
            <label key={x}>
              <input type="radio" checked={h === x} onChange={() => setHand(x)} disabled={!counts[i]} /> {t.hands[x]}
              <span className="muted small">{t.handCount(counts[i])}</span>
            </label>
          ))}
        </span>
      </div>
      {mine.length === 0 ? (
        <div className="muted small">{t.handEmpty[h]}</div>
      ) : (
        <>
          <dl className="song-history-best">
            <div>
              <dt>{t.bestAccuracy}</dt>
              <dd>{best ? pct(best.accuracy) : '—'}</dd>
            </div>
            <div>
              <dt>{t.fastest}</dt>
              <dd>{fastest ? fmtMs(fastest.elapsedMs) : '—'}</dd>
            </div>
            <div>
              <dt>{t.fullRuns}</dt>
              <dd>{t.times(full.length)}</dd>
            </div>
            <div>
              <dt>{t.runs}</dt>
              <dd>{t.times(mine.length)}</dd>
            </div>
          </dl>
          {full.length >= 2 ? (
            <div className="trend-pair">
              <TrendChart
                runs={full}
                highlight={highlight}
                title={t.accuracy}
                value={(r) => r.accuracy ?? 0}
                format={(v) => pct(v)}
                domain={[0, 1]}
                ticks={[0, 0.5, 1]}
              />
              <TrendChart
                runs={full}
                highlight={highlight}
                title={t.timeTrend}
                value={(r) => r.elapsedMs / 1000}
                format={(v) => fmtMs(v * 1000)}
              />
            </div>
          ) : (
            <p className="muted small">{t.trendHint}</p>
          )}
          <table className="song-history-table">
            <caption className="sr-only">{t.recentCaption(recent.length)}</caption>
            <thead>
              <tr>
                <th scope="col">{t.date}</th>
                <th scope="col">{t.accuracy}</th>
                <th scope="col">{t.clean}</th>
                <th scope="col">{t.wrong}</th>
                <th scope="col">{t.elapsed}</th>
                <th scope="col">{t.range}</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((r) => (
                <tr key={r.id} className={r.id === highlight ? 'now' : undefined}>
                  <td>{formatDayTime(r.createdAt)}</td>
                  <td>
                    {pct(r.accuracy)}
                    {best && r.id === best.id && ' '}
                    {best && r.id === best.id && <span role="img" aria-label={t.best} title={t.best}><Icon name="trophy" size={16} /></span>}
                  </td>
                  <td>
                    {r.cleanSteps} / {r.steps}
                  </td>
                  <td>{r.wrong}</td>
                  <td>{fmtMs(r.elapsedMs)}</td>
                  <td className="muted">{r.full ? t.wholeSong : t.steps(r.startStep + 1, r.startStep + r.steps)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {missed.length > 0 && (
        <div className="song-history-misses">
          <span className="muted small">{t.missedNotes}</span>
          <ol>
            {missed.map((m) => (
              <li key={m.pitch}>
                {m.name}
                <span className="muted"> × {m.count}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

// ---------- 趨勢圖 ----------

const W = 360;
const H = 160;
const PAD = { l: 42, r: 46, t: 12, b: 24 };

/** 用時的刻度：取整到好讀的秒數 */
function niceMax(v: number) {
  const steps = [10, 15, 30, 60, 90, 120, 180, 300, 600, 900, 1200, 1800, 3600];
  return steps.find((s) => s >= v) ?? Math.ceil(v / 3600) * 3600;
}

/**
 * 完整彈完的每一次：x = 第幾次，y = 一個量（正確率或用時，各畫一張，不用雙軸）。
 * 一條線，不需要圖例；最後一次直接標數字，每個點滑過去有提示。
 */
export function TrendChart({
  runs,
  highlight,
  title,
  value,
  format,
  domain,
  ticks,
}: {
  runs: SessionRecord[];
  highlight?: string;
  title: string;
  value: (r: SessionRecord) => number;
  format: (v: number) => string;
  domain?: [number, number];
  ticks?: number[];
}) {
  const t = useMessages(practiceScoresMessages);
  const [hover, setHover] = useState<number | null>(null);
  const vals = runs.map(value);
  const [lo, hi] = domain ?? [0, niceMax(Math.max(...vals, 1))];
  const tk = ticks ?? [lo, (lo + hi) / 2, hi];
  const yOf = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo || 1)) * (H - PAD.t - PAD.b);
  const pts = runs.map((r, i) => ({
    r,
    v: vals[i],
    x: PAD.l + (runs.length === 1 ? 0 : (i / (runs.length - 1)) * (W - PAD.l - PAD.r)),
    y: yOf(vals[i]),
  }));
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('');
  const last = pts[pts.length - 1];
  const step = pts.length > 1 ? pts[1].x - pts[0].x : W;
  const hp = hover === null ? null : pts[hover];

  return (
    <figure className="trend">
      <figcaption className="small muted">{title}</figcaption>
      <div className="trend-plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t.trendLabel(title, format(vals[0]), format(last.v), runs.length)}>
          {tk.map((v) => (
            <g key={v}>
              <line x1={PAD.l} x2={W - PAD.r} y1={yOf(v)} y2={yOf(v)} className="trend-grid" />
              <text x={PAD.l - 6} y={yOf(v) + 4} textAnchor="end" className="trend-axis">
                {format(v)}
              </text>
            </g>
          ))}
          <text x={PAD.l} y={H - 6} className="trend-axis">
            {t.runNumber(1)}
          </text>
          <text x={W - PAD.r} y={H - 6} textAnchor="end" className="trend-axis">
            {t.runNumber(runs.length)}
          </text>
          {hp && <line x1={hp.x} x2={hp.x} y1={PAD.t} y2={H - PAD.b} className="trend-cross" />}
          <path d={path} className="trend-line" />
          {pts.map((p, i) => (
            <circle
              key={p.r.id}
              cx={p.x}
              cy={p.y}
              r={hover === i || p.r.id === highlight ? 5.5 : 4}
              className={`trend-dot${p.r.id === highlight ? ' now' : ''}`}
            />
          ))}
          <text x={last.x + 8} y={last.y + 4} className="trend-label">
            {format(last.v)}
          </text>
          {/* 比點大的感應區 */}
          {pts.map((p, i) => (
            <rect
              key={`hit-${p.r.id}`}
              x={Math.max(0, p.x - Math.max(step, 16) / 2)}
              y={0}
              width={Math.min(W, p.x + Math.max(step, 16) / 2) - Math.max(0, p.x - Math.max(step, 16) / 2)}
              height={H}
              fill="transparent"
              onPointerEnter={() => setHover(i)}
              onPointerLeave={() => setHover((x) => (x === i ? null : x))}
            />
          ))}
        </svg>
        {hp && (
          <div
            className={`trend-tip small${hp.x > W / 2 ? ' left' : ''}`}
            style={{ left: `${(hp.x / W) * 100}%`, top: `${(hp.y / H) * 100}%` }}
            role="status"
          >
            <strong>{format(hp.v)}</strong> · {t.runNumber(hover! + 1)}
            <br />
            {t.runDetail(formatDayTime(hp.r.createdAt), pct(hp.r.accuracy), fmtMs(hp.r.elapsedMs))}
          </div>
        )}
      </div>
    </figure>
  );
}
