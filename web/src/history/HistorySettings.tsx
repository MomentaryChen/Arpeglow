import { useEffect, useState } from 'react';
import { useMessages } from '../i18n';
import { historyStore, isHistoryEnabled, onHistoryChange } from './historyStore';
import { historyMessages } from './messages';
import './history.css';

/**
 * 瀏覽紀錄的設定（隱私權政策頁，沒登入也找得到）：開關與「清除瀏覽紀錄」。關閉 = 清除全部並停止記錄（§8）。
 */
export function HistorySettings() {
  const t = useMessages(historyMessages);
  const [on, setOn] = useState(isHistoryEnabled);
  const [count, setCount] = useState<number | null>(null);
  const [note, setNote] = useState<'on' | 'off' | 'cleared' | null>(null);

  // 從「最近看過」的「設定」連過來（/privacy#history）：捲到這一段
  useEffect(() => {
    if (location.hash === '#history') document.getElementById('history')?.scrollIntoView();
  }, []);

  useEffect(() => {
    let alive = true;
    const load = () =>
      void historyStore()
        .then((s) => s.list())
        .then((l) => alive && setCount(l.length))
        .catch(() => alive && setCount(0));
    load();
    const off = onHistoryChange(() => {
      setOn(isHistoryEnabled());
      load();
    });
    return () => {
      alive = false;
      off();
    };
  }, []);

  async function toggle(next: boolean) {
    if (!next && count && !confirm(t.offConfirm)) return;
    await (await historyStore()).setEnabled(next);
    setOn(next);
    setNote(next ? 'on' : 'off');
  }

  async function clear() {
    if (!confirm(t.clearConfirm)) return;
    await (await historyStore()).clear();
    setNote('cleared');
  }

  return (
    <div className="history-settings" data-testid="history-settings">
      <label>
        <input type="checkbox" checked={on} onChange={(e) => void toggle(e.target.checked)} /> {t.keep}
      </label>
      <button type="button" onClick={() => void clear()} disabled={!count}>
        {t.clearCount(count ?? 0)}
      </button>
      {note && (
        <span className="muted small" role="status">
          {t.notes[note]}
        </span>
      )}
    </div>
  );
}
