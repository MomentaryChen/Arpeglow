/**
 * 練習紀錄的畫面：跟彈頁下面的「最近練習」、和弦練習首頁（/chords）每首的「上次練習・最佳」與「清除全部」。
 * 紀錄存在這台裝置的 IndexedDB（practiceRecords.ts）；登入時也私人同步到帳號。
 */
import { useCallback, useEffect, useState } from 'react';
import { useCloudSynced } from '../sync/status';
import { formatEdited } from '@arpeglow/midi-core/sheetText';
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

function duration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m ? `${m} 分 ${s} 秒` : `${s} 秒`;
}

/** 跟彈頁：這首最近幾次練習，可以逐筆刪除 */
export function PracticeHistory({ source }: { source: { sheetId?: string; demoId?: string } }) {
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
        最近練習
        {best !== undefined && <small>最佳：換和弦 {best}% 準</small>}
      </h2>
      <ul>
        {mine.slice(0, HISTORY_LIMIT).map((s) => (
          <li key={s.id} data-testid="cp-history-item">
            <span className="cp-history-when">{formatEdited(s.startedAt)}</span>
            <span className="cp-history-info">
              {duration(s.durationSec)}・{s.tempo} BPM
              {s.onTimePct !== undefined
                ? `・準 ${s.onTimePct}%（準 ${s.onTime}、早 ${s.early}、晚 ${s.late}）`
                : s.mic
                  ? '・判斷到的換和弦太少（或還沒校準），沒有算準確率'
                  : '・沒開麥克風'}
            </span>
            <button type="button" className="btn" onClick={() => void remove(s.id)} aria-label={`刪除 ${formatEdited(s.startedAt)} 的練習紀錄`}>
              刪除
            </button>
          </li>
        ))}
      </ul>
      {!store.persistent && <p className="cp-listen-note">這個瀏覽器不能把紀錄存在裝置上（可能是隱私模式），重新整理後就會不見。</p>}
    </section>
  );
}

/** 和弦練習首頁：每首的摘要 */
export function usePracticeSummaries(): Map<string, SourceSummary> | null {
  const { sessions } = useSessions();
  return sessions ? summarize(sessions) : null;
}

export function PracticeLine({ summary }: { summary: SourceSummary | undefined }) {
  if (!summary) return null;
  return (
    <span className="practice-line" data-testid="practice-line">
      上次練習 {formatEdited(summary.lastAt)}
      {summary.bestOnTimePct !== undefined ? `・換和弦最佳 ${summary.bestOnTimePct}% 準` : ''}
    </span>
  );
}

/** 和弦練習首頁最下面：紀錄筆數與「清除全部」 */
export function PracticeRecordsFooter() {
  const { store, sessions } = useSessions();
  const synced = useCloudSynced();
  if (!store || !sessions || !sessions.length) return null;
  const clear = async () => {
    const ask = synced
      ? `要清除全部 ${sessions.length} 筆和弦練習紀錄嗎？帳號裡同步的紀錄也會一起刪除，清除後不能復原。`
      : `要清除這台裝置上全部 ${sessions.length} 筆和弦練習紀錄嗎？清除後不能復原。`;
    if (!confirm(ask)) return;
    await store.clear();
    notifyPracticeChange();
  };
  return (
    <section className="practice-records" aria-label="練習紀錄" data-testid="practice-records">
      <p>
        這台裝置上有 {sessions.length} 筆和弦練習紀錄{synced ? '（私人同步到你的帳號，只有你看得到）' : '（只存在這個瀏覽器，不會上傳）'}。
        <button type="button" className="btn danger" onClick={() => void clear()} data-testid="practice-clear">
          清除全部
        </button>
      </p>
    </section>
  );
}
