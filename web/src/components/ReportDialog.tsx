import { useState, type FormEvent } from 'react';
import { ApiError, submitReport } from '../api';
import { Link } from '../router';
import type { ReportReason } from '../types';
import { Icon } from './Icon';

const REASONS: [ReportReason, string][] = [
  ['copyright', '侵害著作權 / 我是權利人，要求下架'],
  ['broken', '連結失效或內容不符'],
  ['inappropriate', '不當或惡意內容（例如詐騙、惡意程式）'],
  ['other', '其他'],
];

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
  const [reason, setReason] = useState<ReportReason>('copyright');
  const [message, setMessage] = useState('');
  const [contact, setContact] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setState('sending');
    setError(null);
    try {
      await submitReport({ videoId, url, reason, message: message || undefined, contact: contact || undefined });
      setState('done');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '送出失敗，請稍後再試');
      setState('idle');
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        {state === 'done' ? (
          <>
            <h2>已收到檢舉</h2>
            <p>我們會盡快審核。確認屬實後，相關條目會從本站移除。</p>
            <button className="primary" onClick={onClose}>
              關閉
            </button>
          </>
        ) : (
          <form onSubmit={onSubmit}>
            <h2>檢舉{url ? '這個連結' : '這部影片'}</h2>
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
              {REASONS.map(([key, label]) => (
                <label key={key} className="radio">
                  <input type="radio" name="reason" checked={reason === key} onChange={() => setReason(key)} />
                  {label}
                </label>
              ))}
            </fieldset>
            <label className="field">
              說明（選填）
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={2000}
                rows={3}
                placeholder={reason === 'copyright' ? '請說明您的權利（例如作品名稱、您與作品的關係）' : ''}
              />
            </label>
            <label className="field">
              聯絡方式（選填，方便我們回覆）
              <input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={200} placeholder="Email" />
            </label>
            <p className="muted small">
              聯絡方式只用於處理這次檢舉，處理方式見 <Link to="/privacy">隱私權政策</Link>。
            </p>
            {error && <div className="error"><Icon name="warn" /> {error}</div>}
            <div className="actions">
              <button type="button" onClick={onClose}>
                取消
              </button>
              <button type="submit" className="primary" disabled={state === 'sending'}>
                {state === 'sending' ? '送出中…' : '送出檢舉'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
