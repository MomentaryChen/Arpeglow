import { useState, type FormEvent } from 'react';
import { adminApi } from '../api';
import { ErrorBox, errorText, useConfirm, useLoad } from '../ui';
import { QuotaCard } from './Overview';

export function CacheTab() {
  const data = useLoad(() => adminApi.cache(), []);
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function purge(query?: string) {
    const ok = await confirm(
      query
        ? {
            title: '清除關鍵字快取',
            message: `確定要清除「${query}」的搜尋快取（含所有分頁）嗎？下次搜尋會重新呼叫 YouTube API。`,
            confirmLabel: '清除',
            danger: true,
          }
        : {
            title: '清除全部快取',
            message: '這會清除所有搜尋快取，之後每個關鍵字都要重新呼叫 YouTube API，可能很快用完今天的配額。',
            confirmLabel: '全部清除',
            danger: true,
            typeToConfirm: '全部清除',
          },
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const r = await adminApi.purgeCache(query);
      setMsg(`已清除：記憶體 ${r.memory} 筆、資料庫 ${r.database ?? '（無法連線）'} 筆`);
      if (query) setQ('');
      void data.reload();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (q.trim()) void purge(q.trim());
  }

  const c = data.data?.cache;
  return (
    <div className="adm-stack">
      <div className="adm-toolbar">
        <h2>快取</h2>
        <button className="adm-btn" onClick={() => void data.reload()}>
          重新整理
        </button>
      </div>
      <ErrorBox>{data.error}</ErrorBox>
      {data.data && (
        <div className="adm-cards">
          <QuotaCard quota={data.data.quota} />
          {c ? (
            <>
              <div className="adm-stat">
                <div className="adm-stat-label">有效快取</div>
                <div className="adm-stat-value">
                  {c.live_entries}
                  <small> / {c.entries}</small>
                </div>
              </div>
              <div className="adm-stat">
                <div className="adm-stat-label">累計命中</div>
                <div className="adm-stat-value">{c.hits.toLocaleString()}</div>
              </div>
              <div className="adm-stat">
                <div className="adm-stat-label">資料表大小</div>
                <div className="adm-stat-value">{c.table_size}</div>
              </div>
            </>
          ) : (
            <div className="adm-stat">
              <div className="adm-stat-label">資料庫快取</div>
              <div className="adm-stat-value adm-muted">無法取得</div>
              <div className="adm-small adm-muted">資料庫未設定或無法連線（只剩記憶體快取）</div>
            </div>
          )}
        </div>
      )}

      <section className="adm-panel">
        <h3>清除快取</h3>
        <form className="adm-inline-form" onSubmit={onSubmit}>
          <label className="adm-field grow">
            <span>關鍵字</span>
            <input className="adm-input" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder="例如 canon in d" />
          </label>
          <button className="adm-btn" disabled={busy || !q.trim()}>
            清除這個關鍵字
          </button>
        </form>
        <div className="adm-row adm-gap-top">
          <button className="adm-btn danger" disabled={busy} onClick={() => void purge()}>
            清除全部快取…
          </button>
        </div>
        {msg && <div className="adm-info adm-gap-top">{msg}</div>}
        <ErrorBox>{error}</ErrorBox>
      </section>
    </div>
  );
}
