import { useEffect, useState } from 'react';
import { historyStore, isHistoryEnabled, onHistoryChange } from './historyStore';
import './history.css';

/**
 * 瀏覽紀錄的設定（隱私權政策頁，沒登入也找得到）：開關與「清除瀏覽紀錄」。關閉 = 清除全部並停止記錄（§8）。
 */
export function HistorySettings() {
  const [on, setOn] = useState(isHistoryEnabled);
  const [count, setCount] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);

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
    if (!next && count && !confirm('關閉瀏覽紀錄會清除目前全部的紀錄（登入時，你其他裝置上的也會一起清除），之後也不再記錄。確定關閉？')) return;
    await (await historyStore()).setEnabled(next);
    setOn(next);
    setNote(next ? '已開啟瀏覽紀錄。' : '已關閉並清除瀏覽紀錄。');
  }

  async function clear() {
    if (!confirm('清除全部的瀏覽紀錄（最近看過）？\n登入時，你其他裝置上的瀏覽紀錄也會一起清除。')) return;
    await (await historyStore()).clear();
    setNote('已清除瀏覽紀錄。');
  }

  return (
    <div className="history-settings" data-testid="history-settings">
      <label>
        <input type="checkbox" checked={on} onChange={(e) => void toggle(e.target.checked)} /> 記錄「最近看過」
      </label>
      <button type="button" onClick={() => void clear()} disabled={!count}>
        清除瀏覽紀錄{count ? `（${count} 筆）` : ''}
      </button>
      {note && (
        <span className="muted small" role="status">
          {note}
        </span>
      )}
    </div>
  );
}
