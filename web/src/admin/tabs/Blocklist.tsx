import { useState, type FormEvent } from 'react';
import { adminApi } from '../api';
import type { BlockEntry, BlockKind } from '../types';
import { ErrorBox, errorText, fmtTime, useConfirm, useLoad } from '../ui';

const KINDS: [BlockKind, string, string][] = [
  ['video', '影片', 'YouTube 網址或 11 碼影片 ID'],
  ['channel', '頻道', '頻道網址或 UC 開頭的頻道 ID'],
  ['url', '連結', '完整網址 https://…'],
  ['host', '網站', '網域，例如 example.com'],
];
const KIND_TEXT = Object.fromEntries(KINDS.map(([k, t]) => [k, t])) as Record<BlockKind, string>;

function blockHref(b: BlockEntry): string | null {
  switch (b.kind) {
    case 'video':
      return `https://www.youtube.com/watch?v=${b.value}`;
    case 'channel':
      return `https://www.youtube.com/channel/${b.value}`;
    case 'url':
      return `https://${b.value}`;
    default:
      return null;
  }
}

export function Blocklist() {
  const list = useLoad(() => adminApi.blocklist(), []);
  const confirm = useConfirm();
  const [kind, setKind] = useState<BlockKind>('video');
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await adminApi.addBlock(kind, value.trim(), reason.trim());
      setValue('');
      setReason('');
      void list.reload();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(b: BlockEntry) {
    const ok = await confirm({
      title: '解除封鎖',
      message: (
        <>
          確定要解除封鎖 {KIND_TEXT[b.kind]}「<code>{b.value}</code>」嗎？解除後會立即重新出現在搜尋結果中。
        </>
      ),
      confirmLabel: '解除封鎖',
      danger: true,
    });
    if (!ok) return;
    try {
      await adminApi.removeBlock(b.id);
      void list.reload();
    } catch (err) {
      setError(errorText(err));
    }
  }

  const f = filter.trim().toLowerCase();
  const items = (list.data?.items ?? []).filter(
    (b) => !f || b.value.toLowerCase().includes(f) || (b.reason ?? '').toLowerCase().includes(f),
  );

  return (
    <div className="adm-stack">
      <div className="adm-toolbar">
        <h2>封鎖清單</h2>
        <button className="adm-btn" onClick={() => void list.reload()}>
          重新整理
        </button>
      </div>
      <form className="adm-panel adm-inline-form" onSubmit={add}>
        <label className="adm-field">
          <span>種類</span>
          <select className="adm-input" value={kind} onChange={(e) => setKind(e.target.value as BlockKind)}>
            {KINDS.map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="adm-field grow">
          <span>值</span>
          <input
            className="adm-input"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={KINDS.find(([k]) => k === kind)?.[2]}
          />
        </label>
        <label className="adm-field grow">
          <span>原因（選填）</span>
          <input className="adm-input" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="例如：權利人 Email 下架通知" />
        </label>
        <button className="adm-btn danger" disabled={busy || !value.trim()}>
          {busy ? '新增中…' : '封鎖'}
        </button>
      </form>
      <ErrorBox>{error}</ErrorBox>
      <ErrorBox>{list.error}</ErrorBox>

      <div className="adm-row">
        <input className="adm-input" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="篩選值或原因" aria-label="篩選" />
        {list.data && <span className="adm-muted adm-small">共 {list.data.items.length} 筆</span>}
      </div>

      {list.loading && !list.data && <div className="adm-muted">載入中…</div>}
      {list.data && items.length === 0 && <div className="adm-empty">沒有封鎖項目</div>}
      {items.length > 0 && (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>種類</th>
                <th>值</th>
                <th>原因</th>
                <th>建立時間</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((b) => {
                const href = blockHref(b);
                return (
                  <tr key={String(b.id)}>
                    <td>
                      <span className="adm-tag">{KIND_TEXT[b.kind] ?? b.kind}</span>
                    </td>
                    <td className="adm-break">
                      {href ? (
                        <a href={href} target="_blank" rel="noreferrer noopener">
                          {b.value}
                        </a>
                      ) : (
                        b.value
                      )}
                    </td>
                    <td className="adm-break">
                      {b.reason}
                      {b.report_id != null && <span className="adm-muted"> （檢舉 #{String(b.report_id)}）</span>}
                    </td>
                    <td className="adm-nowrap">{fmtTime(b.created_at)}</td>
                    <td>
                      <button className="adm-btn small" onClick={() => remove(b)}>
                        刪除
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
