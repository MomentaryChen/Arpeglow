/**
 * 練習紀錄的畫面：跟彈頁下面的「最近練習」、和弦練習首頁（/chords）每首的「上次練習・最佳」與「清除全部」。
 * 紀錄存在這台裝置的 IndexedDB（practiceRecords.ts）；登入時也私人同步到帳號。
 */
import { useCallback, useEffect, useState } from 'react';
import { useCloudSynced } from '../sync/status';
import { useMessages } from '../i18n';
import { agoText, practiceHistoryMessages } from './practiceHistory.messages';
import {
  notifyPracticeChange,
  onPracticeChange,
  practiceStore,
  sourceKey,
  summarize,
  type PracticeSession,
  type PracticeStore,
  type SourceSummary,
} from './practiceRecords';

const HISTORY_LIMIT = 5;

/** 和弦跟彈的紀錄（/practice 的吉他、烏克麗麗頁面也用來顯示摘要） */
export function useSessions(): { store: PracticeStore | null; sessions: PracticeSession[] | null } {
  const [store, setStore] = useState<PracticeStore | null>(null);
  const [sessions, setSessions] = useState<PracticeSession[] | null>(null);
  const reload = useCallback(async (s: PracticeStore) => {
    try {
      setSessions(await s.list());
    } catch (e) {
      console.warn('[chord-practice] list failed', e);
      setSessions([]);
    }
  }, []);
  useEffect(() => {
    let alive = true;
    let off = () => {};
    practiceStore().then((s) => {
      if (!alive) return;
      setStore(s);
      void reload(s);
      off = onPracticeChange(() => alive && void reload(s));
    });
    return () => {
      alive = false;
      off();
    };
  }, [reload]);
  return { store, sessions };
}

/** 跟彈頁：這首最近幾次練習，可以逐筆刪除 */
export function PracticeHistory({ source }: { source: { sheetId?: string; demoId?: string } }) {
  const t = useMessages(practiceHistoryMessages);
  const { store, sessions } = useSessions();
  const key = sourceKey(source);
  const mine = (sessions ?? []).filter((s) => sourceKey(s) === key);
  if (!store || !sessions || !mine.length) return null;
  const best = summarize(mine).get(key)?.bestOnTimePct;
  const remove = async (id: string) => {
    await store.delete(id);
    notifyPracticeChange();
  };
  return (
    <section className="cp-history" aria-labelledby="cp-history-title" data-testid="cp-history">
      <h2 id="cp-history-title">
        {t.recent}
        {best !== undefined && <small>{t.best(best)}</small>}
      </h2>
      <ul>
        {mine.slice(0, HISTORY_LIMIT).map((s) => (
          <li key={s.id} data-testid="cp-history-item">
            <span className="cp-history-when">{agoText(s.startedAt)}</span>
            <span className="cp-history-info">
              {t.session({
                min: Math.floor(s.durationSec / 60),
                sec: Math.round(s.durationSec % 60),
                tempo: s.tempo,
                mic: s.mic,
                judged: s.onTimePct === undefined ? null : { pct: s.onTimePct, onTime: s.onTime, early: s.early, late: s.late },
              })}
            </span>
            <button type="button" className="btn" onClick={() => void remove(s.id)} aria-label={t.removeLabel(agoText(s.startedAt))}>
              {t.remove}
            </button>
          </li>
        ))}
      </ul>
      {!store.persistent && <p className="cp-listen-note">{t.notPersistent}</p>}
    </section>
  );
}

/** 和弦練習首頁：每首的摘要 */
export function usePracticeSummaries(): Map<string, SourceSummary> | null {
  const { sessions } = useSessions();
  return sessions ? summarize(sessions) : null;
}

export function PracticeLine({ summary }: { summary: SourceSummary | undefined }) {
  const t = useMessages(practiceHistoryMessages);
  if (!summary) return null;
  return (
    <span className="practice-line" data-testid="practice-line">
      {t.lastPractice(agoText(summary.lastAt), summary.bestOnTimePct)}
    </span>
  );
}

/** 和弦練習首頁最下面：紀錄筆數與「清除全部」 */
export function PracticeRecordsFooter() {
  const t = useMessages(practiceHistoryMessages);
  const { store, sessions } = useSessions();
  const synced = useCloudSynced();
  if (!store || !sessions || !sessions.length) return null;
  const clear = async () => {
    if (!confirm(t.clearAsk(sessions.length, synced))) return;
    await store.clear();
    notifyPracticeChange();
  };
  return (
    <section className="practice-records" aria-label={t.records} data-testid="practice-records">
      <p>
        {t.recordCount(sessions.length, synced)}
        <button type="button" className="btn danger" onClick={() => void clear()} data-testid="practice-clear">
          {t.clearAll}
        </button>
      </p>
    </section>
  );
}
