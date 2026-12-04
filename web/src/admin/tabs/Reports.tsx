import { useState } from 'react';
import { adminApi } from '../api';
import type { BlockKind, Report } from '../types';
import { ErrorBox, Modal, PageHeader, decodeHtml, errorText, fmtTime, useLoad, ytThumb } from '../ui';

const STATUSES = [
  ['open', '待處理'],
  ['blocked', '已封鎖'],
  ['dismissed', '已駁回'],
  ['all', '全部'],
] as const;
type Status = (typeof STATUSES)[number][0];

const REASON_TEXT: Record<string, string> = {
  copyright: '侵權',
  broken: '連結失效',
  inappropriate: '不當內容',
  other: '其他',
};
const STATUS_TEXT: Record<string, string> = { open: '待處理', blocked: '已封鎖', dismissed: '已駁回' };

export function Reports() {
  const [status, setStatus] = useState<Status>('open');
  const list = useLoad(() => adminApi.reports(status), [status]);
  const [resolving, setResolving] = useState<{ report: Report; action: 'block' | 'dismiss' } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <div className="adm-stack">
      <PageHeader tab="reports">
        <button className="adm-btn" onClick={() => void list.reload()}>
          重新整理
        </button>
      </PageHeader>
      <div className="adm-pills" role="group" aria-label="狀態">
        {STATUSES.map(([k, label]) => (
          <button key={k} className={status === k ? 'active' : ''} aria-pressed={status === k} onClick={() => setStatus(k)}>
            {label}
            {status === k && list.data && !list.loading && <span className="adm-pill-count">{list.data.items.length}</span>}
          </button>
        ))}
      </div>
      {msg && <div className="adm-info">{msg}</div>}
      <ErrorBox>{list.error}</ErrorBox>
      {list.loading && !list.data && <div className="adm-muted">載入中…</div>}
      {list.data && list.data.items.length === 0 && (
        <div className="adm-empty adm-panel">{status === 'open' ? '沒有待處理的檢舉 🎉' : '沒有檢舉'}</div>
      )}
      <ul className="adm-list">
        {list.data?.items.map((r) => (
          <li key={String(r.id)} className={`adm-panel adm-report adm-report-${r.status}`}>
            <a className="adm-report-thumb" href={`https://www.youtube.com/watch?v=${r.video_id}`} target="_blank" rel="noreferrer" tabIndex={-1}>
              <img src={ytThumb(r.video_id)} alt="" loading="lazy" />
            </a>
            <div className="adm-report-body">
            <div className="adm-report-head">
              <span className={`adm-tag ${r.status}`}>{STATUS_TEXT[r.status] ?? r.status}</span>
              <span className="adm-tag">{REASON_TEXT[r.reason] ?? r.reason}</span>
              <span className="adm-muted adm-small">
                #{String(r.id)} · {fmtTime(r.created_at)}
              </span>
            </div>
            <div className="adm-report-title">
              <a href={`https://www.youtube.com/watch?v=${r.video_id}`} target="_blank" rel="noreferrer">
                {r.title ? decodeHtml(r.title) : r.video_id}
              </a>
              {r.channel_title && <span className="adm-muted"> · {r.channel_title}</span>}
            </div>
            {r.url && (
              <div className="adm-small adm-break">
                連結：
                <a href={r.url} target="_blank" rel="noreferrer noopener">
                  {r.url}
                </a>
              </div>
            )}
            {r.message && <p className="adm-pre">{r.message}</p>}
            {r.contact && <div className="adm-small adm-muted">聯絡方式：{r.contact}</div>}
            {r.resolution_note && (
              <div className="adm-small adm-muted">
                處理備註：{r.resolution_note}（{fmtTime(r.resolved_at)}）
              </div>
            )}
            {r.status === 'open' && (
              <div className="adm-row">
                <button className="adm-btn danger" onClick={() => setResolving({ report: r, action: 'block' })}>
                  封鎖…
                </button>
                <button className="adm-btn" onClick={() => setResolving({ report: r, action: 'dismiss' })}>
                  駁回…
                </button>
              </div>
            )}
            </div>
          </li>
        ))}
      </ul>
      {resolving && (
        <ResolveDialog
          {...resolving}
          onClose={() => setResolving(null)}
          onDone={(text) => {
            setResolving(null);
            setMsg(text);
            void list.reload();
          }}
        />
      )}
    </div>
  );
}

function ResolveDialog({
  report,
  action,
  onClose,
  onDone,
}: {
  report: Report;
  action: 'block' | 'dismiss';
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [kind, setKind] = useState<'auto' | BlockKind>('auto');
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const defaultTarget = report.url ? `連結 ${report.url}` : `整部影片 ${report.video_id}`;

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const block =
        action === 'block' && kind !== 'auto'
          ? { kind, value: value.trim() || (kind === 'video' ? report.video_id : kind === 'channel' ? report.channel_id ?? '' : report.url ?? '') }
          : undefined;
      const r = await adminApi.resolveReport(report.id, action, note.trim() || undefined, block);
      const n = r.closedReports?.length ?? 1;
      onDone(
        action === 'block'
          ? `已封鎖${r.blocked ? ` ${r.blocked.kind}: ${r.blocked.value}` : ''}，共結案 ${n} 筆檢舉`
          : `已駁回，共結案 ${n} 筆檢舉`,
      );
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={action === 'block' ? `封鎖檢舉 #${String(report.id)}` : `駁回檢舉 #${String(report.id)}`}
      onClose={busy ? undefined : onClose}
      actions={
        <>
          <button className="adm-btn" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button className={action === 'block' ? 'adm-btn danger' : 'adm-btn primary'} onClick={submit} disabled={busy}>
            {busy ? '處理中…' : action === 'block' ? '確定封鎖' : '確定駁回'}
          </button>
        </>
      }
    >
      <p className="adm-small">
        影片：{report.title ? decodeHtml(report.title) : report.video_id}
        <br />
        同一部影片 / 同一個連結的其他待處理檢舉也會一併結案。
      </p>
      {action === 'block' && (
        <>
          <label className="adm-field">
            <span>封鎖對象</span>
            <select className="adm-input" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
              <option value="auto">預設：{defaultTarget}</option>
              <option value="video">整部影片</option>
              <option value="channel" disabled={!report.channel_id}>
                整個頻道
              </option>
              <option value="url">指定連結</option>
              <option value="host">整個網站（網域）</option>
            </select>
          </label>
          {kind !== 'auto' && (
            <label className="adm-field">
              <span>值（留空 = 用檢舉的{kind === 'video' ? '影片' : kind === 'channel' ? '頻道' : '連結'}）</span>
              <input
                className="adm-input"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={kind === 'host' ? '例如 example.com' : kind === 'channel' ? report.channel_id ?? '' : report.url ?? report.video_id}
              />
            </label>
          )}
        </>
      )}
      <label className="adm-field">
        <span>備註（選填）</span>
        <input className="adm-input" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      </label>
      <ErrorBox>{error}</ErrorBox>
    </Modal>
  );
}
