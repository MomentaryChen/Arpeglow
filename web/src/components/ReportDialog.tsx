import { useState, type FormEvent } from 'react';
import { ApiError, submitReport } from '../api';
import { rich, useMessages } from '../i18n';
import { Link } from '../router';
import type { ReportReason } from '../types';
import { Icon } from './Icon';
import { reportDialogMessages } from './reportDialog.messages';

const REASONS: readonly ReportReason[] = ['copyright', 'broken', 'inappropriate', 'other'];

export function ReportDialog({
  videoId,
  url,
  title,
  onClose,
}: {
  videoId: string;
  url?: string;
  title: string;
  onClose: () => void;
}) {
  const t = useMessages(reportDialogMessages);
  const [reason, setReason] = useState<ReportReason>('copyright');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState<unknown>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setState('sending');
    setError(null);
    try {
      await submitReport({ videoId, url, reason, message: message || undefined, contact: contact || undefined });
      setState('done');
    } catch (err) {
      setError(err);
      setState('idle');
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        {state === 'done' ? (
          <>
            <h2>{t.doneTitle}</h2>
            <p>{t.doneText}</p>
            <button className="primary" onClick={onClose}>
              {t.close}
            </button>
          </>
        ) : (
          <form onSubmit={onSubmit}>
            <h2>{t.title(!!url)}</h2>
            <p className="muted small">
              {title}
              {url && (
                <>
                  <br />
                  <code>{url}</code>
                </>
              )}
            </p>
            <fieldset>
              {REASONS.map((key) => (
                <label key={key} className="radio">
                  <input type="radio" name="reason" checked={reason === key} onChange={() => setReason(key)} />
                  {t.reasons[key]}
                </label>
              ))}
            </fieldset>
            <label className="field">
              {t.message}
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={2000}
                rows={3}
                placeholder={reason === 'copyright' ? t.messageHint : ''}
              />
            </label>
            <label className="field">
              {t.contact}
              <input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={200} placeholder={t.contactHint} />
            </label>
            <p className="muted small">{rich(t.privacy((text) => <Link to="/privacy">{text}</Link>))}</p>
            {!!error && <div className="error"><Icon name="warn" /> {error instanceof ApiError ? error.message : t.failed}</div>}
            <div className="actions">
              <button type="button" onClick={onClose}>
                {t.cancel}
              </button>
              <button type="submit" className="primary" disabled={state === 'sending'}>
                {state === 'sending' ? t.sending : t.send}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
