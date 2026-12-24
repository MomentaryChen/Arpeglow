import { useState } from 'react';
import { useMessages } from '../../i18n';
import { adminMessages } from '../messages';
import { adminApi } from '../api';
import { rich } from '../../i18n';
import type { BlockKind, Report } from '../types';
import { ErrorBox, Modal, PageHeader, decodeHtml, fmtTime, textOf, useLoad, ytThumb } from '../ui';

const STATUSES = ['open', 'blocked', 'dismissed', 'all'] as const;
type Status = (typeof STATUSES)[number];

/** 處理完的結果；blocked 是新增的封鎖（例如 host: example.com），沒有新增時是 null */
type Resolved = { action: 'block' | 'dismiss'; blocked: string | null; closed: number };

export function Reports() {
  const t = useMessages(adminMessages);
  const [status, setStatus] = useState<Status>('open');
  const list = useLoad(() => adminApi.reports(status), [status]);
  const [resolving, setResolving] = useState<{ report: Report; action: 'block' | 'dismiss' } | null>(null);
  const [resolved, setResolved] = useState<Resolved | null>(null);

  return (
    <div className="adm-stack">
      <PageHeader tab="reports">
        <button className="adm-btn" onClick={() => void list.reload()}>
          {t.refresh}
        </button>
      </PageHeader>
      <div className="adm-pills" role="group" aria-label={t.status}>
        {STATUSES.map((k) => (
          <button key={k} className={status === k ? 'active' : ''} aria-pressed={status === k} onClick={() => setStatus(k)}>
            {t.reportStatus[k]}
            {status === k && list.data && !list.loading && <span className="adm-pill-count">{list.data.items.length}</span>}
          </button>
        ))}
      </div>
      {resolved && (
        <div className="adm-info">
          {resolved.action === 'block' ? t.reportBlocked(resolved.blocked, resolved.closed) : t.reportDismissed(resolved.closed)}
        </div>
      )}
      <ErrorBox error={list.error} />
      {list.loading && !list.data && <div className="adm-muted">{t.loading}</div>}
      {list.data && list.data.items.length === 0 && (
        <div className="adm-empty adm-panel">{status === 'open' ? t.reportsEmptyOpen : t.reportsEmpty}</div>
      )}
      <ul className="adm-list">
        {list.data?.items.map((r) => (
          <li key={String(r.id)} className={`adm-panel adm-report adm-report-${r.status}`}>
            <a className="adm-report-thumb" href={`https://www.youtube.com/watch?v=${r.video_id}`} target="_blank" rel="noreferrer" tabIndex={-1}>
              <img src={ytThumb(r.video_id)} alt="" loading="lazy" />
            </a>
            <div className="adm-report-body">
            <div className="adm-report-head">
              <span className={`adm-tag ${r.status}`}>{textOf(t.reportStatus, r.status)}</span>
              <span className="adm-tag">{textOf(t.reportReasons, r.reason)}</span>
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
                {rich(
                  t.reportLink(
                    <a href={r.url} target="_blank" rel="noreferrer noopener">
                      {r.url}
                    </a>,
                  ),
                )}
              </div>
            )}
            {r.message && <p className="adm-pre">{r.message}</p>}
            {r.contact && <div className="adm-small adm-muted">{t.reportContact(r.contact)}</div>}
            {r.resolution_note && (
              <div className="adm-small adm-muted">{t.reportNote(r.resolution_note, fmtTime(r.resolved_at))}</div>
            )}
            {r.status === 'open' && (
              <div className="adm-row">
                <button className="adm-btn danger" onClick={() => setResolving({ report: r, action: 'block' })}>
                  {t.reportBlock}
                </button>
                <button className="adm-btn" onClick={() => setResolving({ report: r, action: 'dismiss' })}>
                  {t.reportDismiss}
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
          onDone={(result) => {
            setResolving(null);
            setResolved(result);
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
  onDone: (result: Resolved) => void;
}) {
  const t = useMessages(adminMessages);
  const [kind, setKind] = useState<'auto' | BlockKind>('auto');
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const block =
        action === 'block' && kind !== 'auto'
          ? { kind, value: value.trim() || (kind === 'video' ? report.video_id : kind === 'channel' ? report.channel_id ?? '' : report.url ?? '') }
          : undefined;
      const r = await adminApi.resolveReport(report.id, action, note.trim() || undefined, block);
      onDone({ action, blocked: r.blocked && `${r.blocked.kind}: ${r.blocked.value}`, closed: r.closedReports?.length ?? 1 });
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  }

  return (
    <Modal
      title={action === 'block' ? t.reportBlockTitle(String(report.id)) : t.reportDismissTitle(String(report.id))}
      onClose={busy ? undefined : onClose}
      actions={
        <>
          <button className="adm-btn" onClick={onClose} disabled={busy}>
            {t.cancel}
          </button>
          <button className={action === 'block' ? 'adm-btn danger' : 'adm-btn primary'} onClick={submit} disabled={busy}>
            {busy ? t.reportWorking : action === 'block' ? t.reportBlockConfirm : t.reportDismissConfirm}
          </button>
        </>
      }
    >
      <p className="adm-small">
        {t.reportVideo(report.title ? decodeHtml(report.title) : report.video_id)}
        <br />
        {t.reportAlsoCloses}
      </p>
      {action === 'block' && (
        <>
          <label className="adm-field">
            <span>{t.blockTarget}</span>
            <select className="adm-input" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
              <option value="auto">{report.url ? t.blockDefaultLink(report.url) : t.blockDefaultVideo(report.video_id)}</option>
              <option value="video">{t.blockWholeVideo}</option>
              <option value="channel" disabled={!report.channel_id}>
                {t.blockWholeChannel}
              </option>
              <option value="url">{t.blockThisLink}</option>
              <option value="host">{t.blockWholeSite}</option>
            </select>
          </label>
          {kind !== 'auto' && (
            <label className="adm-field">
              <span>{t.blockValueOptional(kind)}</span>
              <input
                className="adm-input"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={kind === 'host' ? t.exampleHost : kind === 'channel' ? report.channel_id ?? '' : report.url ?? report.video_id}
              />
            </label>
          )}
        </>
      )}
      <label className="adm-field">
        <span>{t.noteOptional}</span>
        <input className="adm-input" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      </label>
      <ErrorBox error={error} />
    </Modal>
  );
}
