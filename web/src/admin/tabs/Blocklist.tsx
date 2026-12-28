import { useState, type FormEvent } from 'react';
import { rich, useMessages } from '../../i18n';
import { adminMessages } from '../messages';
import { adminApi, AdminApiError } from '../api';
import type { BlockEntry, BlockKind } from '../types';
import { PageHeader, ErrorBox, fmtTime, useConfirm, useLoad } from '../ui';

const KINDS: BlockKind[] = ['video', 'channel', 'url', 'host'];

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
  const t = useMessages(adminMessages);
  const list = useLoad(() => adminApi.blocklist(), []);
  const confirm = useConfirm();
  const [kind, setKind] = useState<BlockKind>('video');
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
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
      // 伺服器的 INVALID_VALUE 只在中文說明裡寫是哪一種：這裡知道送了什麼，補上去才翻得出來
      if (err instanceof AdminApiError && err.code === 'INVALID_VALUE') err.extra = { detail: 'BLOCK_VALUE_INVALID', params: { kind } };
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function remove(b: BlockEntry) {
    const ok = await confirm({
      title: t.unblock,
      message: rich(t.unblockConfirm(t.blockKinds[b.kind].label, <code>{b.value}</code>)),
      confirmLabel: t.unblock,
      danger: true,
    });
    if (!ok) return;
    try {
      await adminApi.removeBlock(b.id);
      void list.reload();
    } catch (err) {
      setError(err);
    }
  }

  const f = filter.trim().toLowerCase();
  const items = (list.data?.items ?? []).filter(
    (b) => !f || b.value.toLowerCase().includes(f) || (b.reason ?? '').toLowerCase().includes(f),
  );

  return (
    <div className="adm-stack">
      <PageHeader tab="blocklist">
        <button className="adm-btn" onClick={() => void list.reload()}>
          {t.refresh}
        </button>
      </PageHeader>
      <form className="adm-panel adm-inline-form" onSubmit={add}>
        <label className="adm-field">
          <span>{t.kind}</span>
          <select className="adm-input" value={kind} onChange={(e) => setKind(e.target.value as BlockKind)}>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {t.blockKinds[k].label}
              </option>
            ))}
          </select>
        </label>
        <label className="adm-field grow">
          <span>{t.value}</span>
          <input
            className="adm-input"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={t.blockKinds[kind].placeholder}
          />
        </label>
        <label className="adm-field grow">
          <span>{t.reasonOptional}</span>
          <input className="adm-input" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder={t.reasonExample} />
        </label>
        <button className="adm-btn danger" disabled={busy || !value.trim()}>
          {busy ? t.adding : t.block}
        </button>
      </form>
      <ErrorBox error={error} />
      <ErrorBox error={list.error} />

      <div className="adm-row">
        <input className="adm-input" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t.blockFilter} aria-label={t.filter} />
        {list.data && <span className="adm-muted adm-small">{t.entries(list.data.items.length)}</span>}
      </div>

      {list.loading && !list.data && <div className="adm-muted">{t.loading}</div>}
      {list.data && items.length === 0 && <div className="adm-empty">{t.blocklistEmpty}</div>}
      {items.length > 0 && (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>{t.kind}</th>
                <th>{t.value}</th>
                <th>{t.reason}</th>
                <th>{t.createdAt}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((b) => {
                const href = blockHref(b);
                return (
                  <tr key={String(b.id)}>
                    <td>
                      <span className="adm-tag">{t.blockKinds[b.kind]?.label ?? b.kind}</span>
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
                      {b.report_id != null && <span className="adm-muted"> {t.fromReport(String(b.report_id))}</span>}
                    </td>
                    <td className="adm-nowrap">{fmtTime(b.created_at)}</td>
                    <td>
                      <button className="adm-btn small" onClick={() => remove(b)}>
                        {t.delete}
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
